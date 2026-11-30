package com.econz.crm.activity;

import com.econz.crm.access.RecordAccessService;
import com.econz.crm.activity.dto.ActivityCreateRequest;
import com.econz.crm.activity.dto.ActivityResponse;
import com.econz.crm.activity.dto.ActivityUpdateRequest;
import com.econz.crm.association.Association;
import com.econz.crm.association.AssociationRepository;
import com.econz.crm.association.AssociationService;
import com.econz.crm.association.ObjectType;
import com.econz.crm.association.dto.AssociationRef;
import com.econz.crm.association.dto.AssociationResponse;
import com.econz.crm.audit.AuditLogService;
import com.econz.crm.common.exception.ForbiddenException;
import com.econz.crm.common.exception.ResourceNotFoundException;
import com.econz.crm.company.CompanyRepository;
import com.econz.crm.contact.ContactRepository;
import com.econz.crm.deal.DealRepository;
import com.econz.crm.email.EmailThreadAssociation;
import com.econz.crm.email.EmailThreadAssociationRepository;
import com.econz.crm.email.EmailThreadRepository;
import com.econz.crm.event.CrmEventType;
import com.econz.crm.meeting.Meeting;
import com.econz.crm.meeting.MeetingOutcome;
import com.econz.crm.meeting.MeetingStatus;
import com.econz.crm.outbox.OutboxService;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.*;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
@Slf4j
public class ActivityService {

    private final ActivityRepository activityRepository;
    private final AssociationRepository associationRepository;
    private final AssociationService associationService;
    private final OutboxService outboxService;
    private final EmailThreadRepository emailThreadRepository;
    private final EmailThreadAssociationRepository emailThreadAssociationRepository;
    private final RecordAccessService recordAccessService;
    private final RbacService rbacService;
    private final CompanyRepository companyRepository;
    private final ContactRepository contactRepository;
    private final DealRepository dealRepository;
    private final AuditLogService auditLogService;
    private final com.econz.crm.meeting.MeetingRepository meetingRepository;
    private final com.econz.crm.meeting.MeetingService meetingService;
    private final com.econz.crm.email.EmailMessageRepository emailMessageRepository;
    private final com.econz.crm.campaign.CampaignRepository campaignRepository;

    @Transactional
    public ActivityResponse create(ActivityCreateRequest req, User currentUser) {
        if (req.getActivityType() == null) {
            throw new IllegalArgumentException("activityType is required");
        }
        if (req.getAssociations() == null || req.getAssociations().isEmpty()) {
            throw new IllegalArgumentException("Activity must have at least one associated record");
        }

        // Validate all target entities exist
        for (AssociationRef ref : req.getAssociations()) {
            associationService.validateEntityExists(ref.getObjectType(), ref.getRecordId());
        }

        // Validate target record activity permissions
        if (currentUser != null && !rbacService.isAdmin(currentUser)) {
            boolean hasPermission = false;
            for (AssociationRef ref : req.getAssociations()) {
                boolean allowed = switch (ref.getObjectType()) {
                    case COMPANY -> companyRepository.findById(ref.getRecordId())
                            .map(c -> recordAccessService.canActivityOnCompany(currentUser, c))
                            .orElse(false);
                    case CONTACT -> contactRepository.findById(ref.getRecordId())
                            .map(c -> recordAccessService.canActivityOnContact(currentUser, c))
                            .orElse(false);
                    case DEAL -> dealRepository.findById(ref.getRecordId())
                            .map(d -> recordAccessService.canActivityOnDeal(currentUser, d))
                            .orElse(false);
                    default -> false;
                };
                if (allowed) {
                    hasPermission = true;
                    break;
                }
            }
            if (!hasPermission) {
                throw new ForbiddenException("You do not have permission to log activities on the associated record(s).");
            }
        }

        LocalDateTime activityDate = req.getActivityDate() != null
                ? req.getActivityDate()
                : LocalDateTime.now(ZoneOffset.UTC);

        Activity activity = Activity.builder()
                .activityType(req.getActivityType())
                .subject(req.getSubject())
                .body(req.getBody())
                .activityDate(activityDate)
                .createdBy(currentUser)
                .updatedBy(currentUser)
                .status(req.getStatus())
                .priority(req.getPriority())
                .durationSeconds(req.getDurationSeconds())
                .outcome(req.getOutcome())
                .direction(req.getDirection())
                .emailFrom(req.getEmailFrom())
                .emailTo(req.getEmailTo())
                .emailCc(req.getEmailCc())
                .emailBcc(req.getEmailBcc())
                .gmailMessageId(req.getGmailMessageId())
                .gmailThreadId(req.getGmailThreadId())
                .emailDirection(req.getEmailDirection())
                .metadata(req.getMetadata())
                .build();

        Activity savedActivity = activityRepository.saveAndFlush(activity);

        List<AssociationResponse> associations = new ArrayList<>();
        for (AssociationRef ref : req.getAssociations()) {
            String assocType = ref.getAssociationType();
            if (assocType == null || assocType.trim().isEmpty()) {
                assocType = "ACTIVITY_TO_" + ref.getObjectType().name();
            }

            Association association = Association.builder()
                    .fromObjectType(ObjectType.ACTIVITY)
                    .fromRecordId(savedActivity.getId())
                    .toObjectType(ref.getObjectType())
                    .toRecordId(ref.getRecordId())
                    .associationType(assocType)
                    .build();

            Association savedAssoc = associationRepository.save(association);
            associations.add(associationService.mapToResponse(savedAssoc));
        }

        // If this activity belongs to an email thread, sync associations across all thread activities and the thread entity
        if (savedActivity.getGmailThreadId() != null && !savedActivity.getGmailThreadId().isBlank() && req.getAssociations() != null) {
            syncThreadAssociations(savedActivity.getGmailThreadId(), req.getAssociations());
        }

        ActivityResponse response = ActivityResponse.from(savedActivity, associations);
        if (req.getBodyHtml() != null) {
            response.setBodyHtml(req.getBodyHtml());
        }
        if (req.getAttachmentMetadata() != null) {
            response.setAttachmentMetadata(req.getAttachmentMetadata());
        }
        outboxService.appendEvent(
                CrmEventType.ACTIVITY_CREATED, "ACTIVITY", savedActivity.getId(),
                currentUser != null ? currentUser.getId() : null,
                Map.of("activityType", savedActivity.getActivityType().name(),
                        "subject", savedActivity.getSubject() != null ? savedActivity.getSubject() : ""));
        auditLogService.log(currentUser, "ACTIVITY_CREATED", "ACTIVITY", savedActivity.getId(),
                "Activity created: [" + savedActivity.getActivityType().name() + "] " + auditSubject(savedActivity),
                null,
                Map.of("type", savedActivity.getActivityType().name(), "subject", auditSubject(savedActivity)),
                null);
        return response;
    }

    private ActivityResponse toResponse(Activity activity, List<AssociationResponse> associations, User actor) {
        ActivityResponse response = ActivityResponse.from(activity, associations);
        if (activity.getActivityType() == ActivityType.MEETING) {
            try {
                meetingRepository.findByActivityId(activity.getId())
                        .ifPresent(m -> {
                            com.econz.crm.meeting.dto.MeetingResponse mr = meetingService.getById(m.getId(), actor);
                            response.setMeeting(mr);
                            if (mr != null && mr.getTitle() != null && !mr.getTitle().isBlank()) {
                                response.setSubject(mr.getTitle());
                            }
                        });
            } catch (Exception e) {
                log.debug("[ActivityService] Could not load meeting for activity {}: {}", activity.getId(), e.getMessage());
            }
        } else if (activity.getActivityType() == ActivityType.EMAIL) {
            try {
                emailMessageRepository.findByActivityId(activity.getId())
                        .ifPresent(em -> {
                            response.setBodyHtml(em.getBodyHtml());
                            response.setAttachmentMetadata(em.getAttachmentMetadata());
                            response.setDeletedInGmail(em.getMessageState() == com.econz.crm.email.MessageState.DELETED);
                        });
                if ((response.getBodyHtml() == null || response.getBodyHtml().isBlank()) && activity.getGmailMessageId() != null) {
                    emailMessageRepository.findByGmailMessageId(activity.getGmailMessageId())
                            .ifPresent(em -> {
                                response.setBodyHtml(em.getBodyHtml());
                                response.setAttachmentMetadata(em.getAttachmentMetadata());
                            });
                }
            } catch (Exception e) {
                log.debug("[ActivityService] Could not load email message for activity {}: {}", activity.getId(), e.getMessage());
            }
        }
        return response;
    }

    @Transactional(readOnly = true)
    public ActivityResponse getById(UUID id, User actor) {
        Activity activity = activityRepository.findById(id)
                .orElseThrow(() -> ResourceNotFoundException.of("Activity", "id", id));
        if (actor != null && !recordAccessService.canAccessActivity(actor, activity)) {
            throw new ForbiddenException("You do not have access to this activity.");
        }
        List<AssociationResponse> associations = associationRepository
                .findByFromObjectTypeAndFromRecordId(ObjectType.ACTIVITY, activity.getId())
                .stream()
                .map(associationService::mapToResponse)
                .collect(Collectors.toList());
        return toResponse(activity, associations, actor);
    }

    @Transactional(readOnly = true)
    public ActivityResponse getById(UUID id) {
        return getById(id, null);
    }

    @Transactional
    public ActivityResponse update(UUID id, ActivityUpdateRequest req, User currentUser) {
        Activity activity = activityRepository.findById(id)
                .orElseThrow(() -> ResourceNotFoundException.of("Activity", "id", id));

        if (currentUser != null && !recordAccessService.canAccessActivity(currentUser, activity)) {
            throw new ForbiddenException("You do not have permission to update this activity.");
        }

        if (activity.getActivityType() == ActivityType.MEETING && currentUser != null) {
            Meeting meeting = meetingRepository.findByActivityId(activity.getId()).orElse(null);
            if (meeting != null) {
                if (meeting.getStatus() == MeetingStatus.CANCELLED || meeting.getOutcome() == MeetingOutcome.CANCELLED) {
                    throw new IllegalArgumentException("Cancelled meetings cannot be edited.");
                }
                if (!meetingService.isMeetingHost(meeting, currentUser)) {
                    throw new ForbiddenException("Only the meeting organizer (" + meeting.getOrganizerEmail() + ") can edit this meeting.");
                }
            }
        }

        if (req.getSubject() != null) activity.setSubject(req.getSubject());
        if (req.getActivityDate() != null) activity.setActivityDate(req.getActivityDate());
        if (req.getBody() != null) activity.setBody(req.getBody());
        if (req.getStatus() != null) activity.setStatus(req.getStatus());
        if (req.getPriority() != null) activity.setPriority(req.getPriority());
        if (req.getDurationSeconds() != null) activity.setDurationSeconds(req.getDurationSeconds());
        if (req.getOutcome() != null) activity.setOutcome(req.getOutcome());
        if (req.getDirection() != null) activity.setDirection(req.getDirection());
        if (req.getEmailFrom() != null) activity.setEmailFrom(req.getEmailFrom());
        if (req.getEmailTo() != null) activity.setEmailTo(req.getEmailTo());
        if (req.getEmailCc() != null) activity.setEmailCc(req.getEmailCc());
        if (req.getEmailBcc() != null) activity.setEmailBcc(req.getEmailBcc());
        if (req.getMetadata() != null) activity.setMetadata(req.getMetadata());

        activity.setUpdatedBy(currentUser);

        Activity saved = activityRepository.save(activity);

        if (req.getAssociations() != null) {
            if (req.getAssociations().isEmpty()) {
                throw new IllegalArgumentException("Activity must have at least one associated record");
            }
            for (AssociationRef ref : req.getAssociations()) {
                associationService.validateEntityExists(ref.getObjectType(), ref.getRecordId());
            }

            // Existing associations for this activity
            List<Association> existingAssocs = associationRepository
                    .findByFromObjectTypeAndFromRecordId(ObjectType.ACTIVITY, id);
            Set<String> existingKeys = existingAssocs.stream()
                    .map(a -> a.getToObjectType().name() + ":" + a.getToRecordId())
                    .collect(Collectors.toSet());

            // Add newly provided associations (preserving existing ones - cannot delete associations)
            for (AssociationRef ref : req.getAssociations()) {
                String key = ref.getObjectType().name() + ":" + ref.getRecordId();
                if (!existingKeys.contains(key)) {
                    String assocType = ref.getAssociationType();
                    if (assocType == null || assocType.trim().isEmpty()) {
                        assocType = "ACTIVITY_TO_" + ref.getObjectType().name();
                    }

                    Association association = Association.builder()
                            .fromObjectType(ObjectType.ACTIVITY)
                            .fromRecordId(saved.getId())
                            .toObjectType(ref.getObjectType())
                            .toRecordId(ref.getRecordId())
                            .associationType(assocType)
                            .build();

                    associationRepository.save(association);
                    existingKeys.add(key);
                }
            }

            // If this activity belongs to an email thread, sync associations across all thread activities and the thread entity
            if (saved.getGmailThreadId() != null && !saved.getGmailThreadId().isBlank()) {
                syncThreadAssociations(saved.getGmailThreadId(), req.getAssociations());
            }
        }

        List<AssociationResponse> associations = associationRepository
                .findByFromObjectTypeAndFromRecordId(ObjectType.ACTIVITY, saved.getId())
                .stream()
                .map(associationService::mapToResponse)
                .collect(Collectors.toList());

        ActivityResponse response = ActivityResponse.from(saved, associations);
        outboxService.appendEvent(
                CrmEventType.ACTIVITY_UPDATED, "ACTIVITY", saved.getId(),
                currentUser != null ? currentUser.getId() : null,
                Map.of("activityType", saved.getActivityType().name(),
                        "subject", saved.getSubject() != null ? saved.getSubject() : ""));
        auditLogService.log(currentUser, "ACTIVITY_UPDATED", "ACTIVITY", id,
                "Activity updated: [" + saved.getActivityType().name() + "] " + auditSubject(saved),
                null, null, null);
        return response;
    }

    /**
     * Synchronizes associations across all activities belonging to an email thread,
     * as well as the root EmailThread entity, ensuring uniform associations.
     */
    private void syncThreadAssociations(String gmailThreadId, List<AssociationRef> newAssociations) {
        emailThreadRepository.findByGmailThreadId(gmailThreadId).ifPresent(thread -> {
            // 1. Sync email_thread_associations
            List<EmailThreadAssociation> threadAssocs = emailThreadAssociationRepository.findByThread(thread);
            Set<String> threadAssocKeys = threadAssocs.stream()
                    .map(a -> a.getObjectType() + ":" + a.getRecordId())
                    .collect(Collectors.toSet());

            for (AssociationRef ref : newAssociations) {
                String key = ref.getObjectType().name() + ":" + ref.getRecordId();
                if (!threadAssocKeys.contains(key)) {
                    emailThreadAssociationRepository.save(
                            EmailThreadAssociation.builder()
                                    .thread(thread)
                                    .objectType(ref.getObjectType().name())
                                    .recordId(ref.getRecordId())
                                    .build()
                    );
                    threadAssocKeys.add(key);
                }
            }

            // 2. Sync all activities belonging to this thread
            List<Activity> threadActivities = activityRepository.findByGmailThreadId(gmailThreadId);
            for (Activity act : threadActivities) {
                List<Association> actAssocs = associationRepository.findByFromObjectTypeAndFromRecordId(ObjectType.ACTIVITY, act.getId());
                Set<String> actKeys = actAssocs.stream()
                        .map(a -> a.getToObjectType().name() + ":" + a.getToRecordId())
                        .collect(Collectors.toSet());

                for (AssociationRef ref : newAssociations) {
                    String key = ref.getObjectType().name() + ":" + ref.getRecordId();
                    if (!actKeys.contains(key)) {
                        String assocType = ref.getAssociationType();
                        if (assocType == null || assocType.trim().isEmpty()) {
                            assocType = "ACTIVITY_TO_" + ref.getObjectType().name();
                        }
                        associationRepository.save(
                                Association.builder()
                                        .fromObjectType(ObjectType.ACTIVITY)
                                        .fromRecordId(act.getId())
                                        .toObjectType(ref.getObjectType())
                                        .toRecordId(ref.getRecordId())
                                        .associationType(assocType)
                                        .build()
                        );
                        actKeys.add(key);
                    }
                }
            }
            log.info("[ActivityService] Synchronized associations for gmailThreadId={} across {} activities",
                    gmailThreadId, threadActivities.size());
        });
    }

    /** The title the audit log may keep. An email's subject line is part of the message, so it is never recorded. */
    static String auditSubject(Activity activity) {
        return activity.getActivityType() == ActivityType.EMAIL || activity.getSubject() == null ? "" : activity.getSubject();
    }

    @Transactional
    public void delete(UUID id, User currentUser) {
        Activity activity = activityRepository.findById(id)
                .orElseThrow(() -> ResourceNotFoundException.of("Activity", "id", id));

        if (currentUser != null && !recordAccessService.canAccessActivity(currentUser, activity)) {
            throw new ForbiddenException("You do not have permission to delete this activity.");
        }

        if (activity.getActivityType() == ActivityType.MEETING && currentUser != null) {
            Meeting meeting = meetingRepository.findByActivityId(activity.getId()).orElse(null);
            if (meeting != null && !meetingService.isMeetingHost(meeting, currentUser)) {
                throw new ForbiddenException("Only the meeting organizer (" + meeting.getOrganizerEmail() + ") can delete this meeting.");
            }
        }

        // Delete associated links
        associationRepository.deleteByFromObjectTypeAndFromRecordId(ObjectType.ACTIVITY, id);
        associationRepository.deleteByToObjectTypeAndToRecordId(ObjectType.ACTIVITY, id);

        String actType = activity.getActivityType().name();
        String actSubject = auditSubject(activity);
        activityRepository.delete(activity);
        outboxService.appendEvent(
                CrmEventType.ACTIVITY_DELETED, "ACTIVITY", id, null,
                Map.of("deletedId", id.toString(),
                        "activityType", activity.getActivityType().name()));
        auditLogService.log(currentUser, "ACTIVITY_DELETED", "ACTIVITY", id,
                "Activity deleted: [" + actType + "] " + actSubject,
                Map.of("id", id.toString(), "type", actType, "subject", actSubject),
                null, null);
    }

    @Transactional
    public void delete(UUID id) {
        delete(id, null);
    }

    @Transactional(readOnly = true)
    public List<ActivityResponse> getActivitiesForEntity(ObjectType entityType, UUID entityId, ActivityType activityType, User actor) {
        associationService.validateEntityExists(entityType, entityId);

        String typeStr = activityType != null ? activityType.name() : null;
        List<Activity> activities = activityRepository.findActivitiesForEntity(entityType.name(), entityId, typeStr);

        // An activity is visible through the record whose timeline this is, and only through it: the actor needs the activity
        // right on THIS record. The activity right on another record the same activity is linked to does not show it here.
        if (actor != null && !recordAccessService.canActivityOnRecord(actor, entityType, entityId)) {
            return List.of();
        }
        List<ActivityResponse> responses = activities.stream()
                .map(a -> {
                    List<AssociationResponse> associations = associationRepository
                            .findByFromObjectTypeAndFromRecordId(ObjectType.ACTIVITY, a.getId())
                            .stream()
                            .map(associationService::mapToResponse)
                            .collect(Collectors.toList());
                    return toResponse(a, associations, actor);
                })
                .collect(Collectors.toList());
        nameCampaigns(responses);
        return responses;
    }

    /** Fills in the campaign name on campaign emails (one lookup for the whole timeline). */
    private void nameCampaigns(List<ActivityResponse> responses) {
        java.util.Set<UUID> ids = responses.stream().map(ActivityResponse::getCampaignId)
                .filter(java.util.Objects::nonNull).collect(Collectors.toSet());
        if (ids.isEmpty()) return;
        Map<UUID, String> names = new java.util.HashMap<>();
        campaignRepository.findAllById(ids).forEach(c -> names.put(c.getId(), c.getName()));
        for (ActivityResponse r : responses) {
            if (r.getCampaignId() != null) r.setCampaignName(names.get(r.getCampaignId()));
        }
    }

    @Transactional(readOnly = true)
    public List<ActivityResponse> getActivitiesForEntity(ObjectType entityType, UUID entityId, ActivityType activityType) {
        return getActivitiesForEntity(entityType, entityId, activityType, null);
    }
}

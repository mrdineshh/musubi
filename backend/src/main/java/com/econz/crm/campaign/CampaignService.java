package com.econz.crm.campaign;

import com.econz.crm.access.RecordAccessService;
import com.econz.crm.access.VisibilityScopeHelper;
import com.econz.crm.campaign.CampaignDtos.*;
import com.econz.crm.common.exception.ForbiddenException;
import com.econz.crm.common.exception.ResourceNotFoundException;
import com.econz.crm.common.service.HtmlSanitizerService;
import com.econz.crm.contact.Contact;
import com.econz.crm.contact.ContactRepository;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import com.econz.crm.user.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.*;
import java.util.stream.Collectors;

/**
 * Campaign CRUD, audience and email assets (phase 1).
 *
 * <ul>
 *   <li>Everyone with campaign.view sees every campaign.</li>
 *   <li>Changing or deleting a campaign needs campaign.edit / campaign.delete and being its owner. Everyone else who can
 *       see it, campaign managers included, only views it (user decision 2026-12-08).</li>
 *   <li>Audience members must be contacts the user can see and that have an email address.</li>
 *   <li>Audience and emails are frozen once a campaign is completed or archived.</li>
 * </ul>
 * A campaign can only be activated while sending is enabled ({@link CampaignProperties}) and when it has an audience
 * and ready emails. Scheduling for a start date arrives with the journey engine.
 */
@Service
@RequiredArgsConstructor
public class CampaignService {

    private static final int MAX_CONTACTS_PER_REQUEST = 1000;
    private static final int MAX_BODY_CHARS = 500_000;

    private final CampaignRepository campaignRepository;
    private final com.econz.crm.notification.NotificationService notificationService;
    private final CampaignContactRepository contactLinkRepository;
    private final CampaignEmailRepository emailRepository;
    private final ContactRepository contactRepository;
    private final UserRepository userRepository;
    private final RecordAccessService recordAccessService;
    private final RbacService rbacService;
    private final HtmlSanitizerService htmlSanitizer;
    private final CampaignProperties props;
    private final CampaignSendRepository sendRepository;
    private final EmailSuppressionRepository suppressionRepository;
    private final CampaignEngagementService engagement;
    private final CampaignJourneyService journeyService;
    private final MarketingHtmlSanitizer marketingSanitizer;
    private final VisibilityScopeHelper visibilityScope;
    private final CampaignEmailAttachmentRepository attachmentRepository;
    private final CampaignStepEntryRepository stepEntryRepository;

    // ─── Campaigns ─────────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public Page<CampaignView> list(String search, CampaignStatus status, UUID ownerId, Pageable pageable, User user) {
        String q = search == null || search.isBlank() ? null : search.trim();
        VisibilityScopeHelper.VisibilityFlags vf = visibilityScope.resolveFlags(user);
        Page<Campaign> page = campaignRepository.search(q, status, ownerId, vf.canSeeAll(), vf.canSeeOwned(),
                vf.canSeeCreated(), vf.canSeeShared(), vf.canSeeTeam(), vf.actorId(), pageable);

        List<UUID> ids = page.getContent().stream().map(Campaign::getId).toList();
        Map<UUID, Long> contacts = ids.isEmpty() ? Map.of() : toCountMap(contactLinkRepository.countByCampaignIds(ids));
        Map<UUID, Long> emails = ids.isEmpty() ? Map.of() : toCountMap(emailRepository.countByCampaignIds(ids));
        Map<UUID, CampaignEngagementService.Engagement> eng = engagement.forCampaigns(ids);
        Map<UUID, Long> finished = ids.isEmpty() ? Map.of() : toCountMap(contactLinkRepository.finishedByCampaignIds(ids));
        return page.map(c -> toView(c, contacts.getOrDefault(c.getId(), 0L), emails.getOrDefault(c.getId(), 0L), eng.get(c.getId()),
                finished.getOrDefault(c.getId(), 0L), user));
    }

    @Transactional(readOnly = true)
    public SummaryView summary(User user) {
        VisibilityScopeHelper.VisibilityFlags vf = visibilityScope.resolveFlags(user);
        return new SummaryView(
                campaignRepository.countVisible(null, vf.canSeeAll(), vf.canSeeOwned(), vf.canSeeCreated(), vf.canSeeShared(),
                        vf.canSeeTeam(), vf.actorId()),
                campaignRepository.countVisible(CampaignStatus.ACTIVE, vf.canSeeAll(), vf.canSeeOwned(), vf.canSeeCreated(),
                        vf.canSeeShared(), vf.canSeeTeam(), vf.actorId()),
                campaignRepository.countVisibleContacts(vf.canSeeAll(), vf.canSeeOwned(), vf.canSeeCreated(), vf.canSeeShared(),
                        vf.canSeeTeam(), vf.actorId()));
    }

    @Transactional(readOnly = true)
    public CampaignView get(UUID id, User user) {
        Campaign c = find(id);
        return toView(c, contactLinkRepository.countByCampaignId(id), emailRepository.countByCampaignId(id), user);
    }

    @Transactional
    public CampaignView create(CampaignRequest req, User user) {
        Campaign c = new Campaign();
        c.setCreatedBy(user);
        c.setStatus(CampaignStatus.DRAFT);
        apply(c, req, user);
        return toView(campaignRepository.save(c), 0, 0, user);
    }

    @Transactional
    public CampaignView update(UUID id, CampaignRequest req, User user) {
        Campaign c = find(id);
        requireCanModify(c, user);
        requireEditable(c);
        if (c.getStatus() == CampaignStatus.SCHEDULED) {
            // A scheduled campaign starts on its start date, so the date must stay and must not be in the past.
            if (req == null || req.startDate() == null) {
                throw new IllegalArgumentException("A scheduled campaign needs a start date. Move it back to Draft to remove the date.");
            }
            if (req.startDate().isBefore(LocalDate.now(CampaignScheduleService.ZONE))) {
                throw new IllegalArgumentException("The start date of a scheduled campaign must be today or later.");
            }
        }
        apply(c, req, user);
        Campaign saved = campaignRepository.save(c);
        return toView(saved, contactLinkRepository.countByCampaignId(id), emailRepository.countByCampaignId(id), user);
    }

    @Transactional
    public CampaignView changeStatus(UUID id, CampaignStatus target, User user) {
        if (target == null) throw new IllegalArgumentException("Status is required.");
        Campaign c = find(id);
        requireCanModify(c, user);
        if (c.getStatus() == target) {
            return toView(c, contactLinkRepository.countByCampaignId(id), emailRepository.countByCampaignId(id), user);
        }
        if (!c.getStatus().allowedNext().contains(target)) {
            throw new IllegalArgumentException(
                    "A " + label(c.getStatus()) + " campaign cannot move to " + label(target) + ".");
        }
        if ((target == CampaignStatus.ACTIVE || target == CampaignStatus.SCHEDULED) && endDatePassed(c)) {
            // it would be completed at once by the schedule job, possibly after the first emails had already gone out
            throw new IllegalArgumentException("The end date (" + day(c.getEndDate())
                    + ") has passed. Edit the campaign and choose new dates first.");
        }
        if (target == CampaignStatus.SCHEDULED) {
            if (c.getStartDate() == null) {
                throw new IllegalArgumentException("Set a start date first (Edit campaign), then schedule it.");
            }
            if (c.getStartDate().isBefore(LocalDate.now(CampaignScheduleService.ZONE))) {
                throw new IllegalArgumentException("The start date is in the past. Change it to today or later, or activate the campaign now.");
            }
            // Everything that would stop it from starting is found now, not on the morning it should start.
            requireReadyToActivate(c);
            journeyService.prepareActivation(c, user);
        }
        if (target == CampaignStatus.ACTIVE) {
            requireReadyToActivate(c);
            journeyService.prepareActivation(c, user);
        }
        c.setStatus(target);
        Campaign saved = campaignRepository.save(c);
        if (target == CampaignStatus.ACTIVE) journeyService.enroll(c);
        if (target == CampaignStatus.ACTIVE || target == CampaignStatus.PAUSED || target == CampaignStatus.COMPLETED
                || target == CampaignStatus.SCHEDULED) {
            boolean launched = target == CampaignStatus.ACTIVE;
            notificationService.notify(saved.getOwner(), user, com.econz.crm.notification.NotificationService.Draft.of(
                    launched ? com.econz.crm.notification.NotificationType.CAMPAIGN_LAUNCHED : com.econz.crm.notification.NotificationType.CAMPAIGN_UPDATED, "CAMPAIGN",
                    launched ? "Campaign launched" : "Campaign " + label(target).toLowerCase(),
                    user.getDisplayName() + " set campaign \"" + saved.getName() + "\" to " + label(target).toLowerCase() + ".",
                    saved.getId(), saved.getName(), com.econz.crm.notification.NotificationService.linkFor("CAMPAIGN", saved.getId())));
        }
        return toView(saved, contactLinkRepository.countByCampaignId(id), emailRepository.countByCampaignId(id), user);
    }

    /**
     * Starts a scheduled campaign on its start date (called by the schedule job, with nobody signed in). It must still be
     * able to run: if something has changed since it was scheduled (Google disconnected, the audience emptied) it is
     * paused and the owner is told why, so it never starts half-ready.
     */
    @Transactional
    public void startScheduled(UUID id) {
        Campaign c = campaignRepository.lockById(id).orElse(null);
        if (c == null || c.getStatus() != CampaignStatus.SCHEDULED) return;
        if (endDatePassed(c)) {
            // the job could not run in time: nothing is sent for a campaign that is already over
            c.setStatus(CampaignStatus.DRAFT);
            campaignRepository.save(c);
            tellOwner(c, com.econz.crm.notification.NotificationType.CAMPAIGN_UPDATED, "Campaign not started",
                    "\"" + c.getName() + "\" was not started because its end date (" + day(c.getEndDate())
                            + ") has passed. It is a draft again: choose new dates to run it.");
            return;
        }
        try {
            requireReadyToActivate(c);
            journeyService.prepareActivation(c, null);
        } catch (IllegalArgumentException | ForbiddenException e) {
            c.setStatus(CampaignStatus.PAUSED);
            campaignRepository.save(c);
            tellOwner(c, com.econz.crm.notification.NotificationType.CAMPAIGN_UPDATED, "Campaign could not start",
                    "\"" + c.getName() + "\" was due to start today but could not: " + e.getMessage()
                            + " It is paused. Fix that, then resume it.");
            return;
        }
        c.setStatus(CampaignStatus.ACTIVE);
        Campaign saved = campaignRepository.save(c);
        journeyService.enroll(saved);
        tellOwner(saved, com.econz.crm.notification.NotificationType.CAMPAIGN_LAUNCHED, "Campaign started",
                "\"" + saved.getName() + "\" started on its start date.");
    }

    /**
     * Tells the owner, in the app only, that a campaign meant to start on {@code startDate} is still a draft and so will
     * not start by itself. Once for each campaign and start date.
     */
    @Transactional
    public void remindIfUnscheduled(UUID id, LocalDate startDate) {
        Campaign c = campaignRepository.findById(id).orElse(null);
        if (c == null || c.getStatus() != CampaignStatus.DRAFT || !startDate.equals(c.getStartDate())) return;
        notificationService.notify(c.getOwner(), null, com.econz.crm.notification.NotificationService.Draft.of(
                        com.econz.crm.notification.NotificationType.CAMPAIGN_UPDATED, "CAMPAIGN", "Campaign not scheduled yet",
                        "\"" + c.getName() + "\" is set to start tomorrow (" + day(startDate) + ") but is still a draft, so it will "
                                + "not start by itself. Open it and click Schedule, or change the date.",
                        c.getId(), c.getName(), com.econz.crm.notification.NotificationService.linkFor("CAMPAIGN", c.getId()))
                .withDedupe("campaign-unscheduled-" + c.getId() + "-" + startDate));
    }

    /** Dates are read in India time, like the schedule job; the end date itself is still part of the campaign. */
    private static boolean endDatePassed(Campaign c) {
        return c.getEndDate() != null && c.getEndDate().isBefore(LocalDate.now(CampaignScheduleService.ZONE));
    }

    private static String day(LocalDate date) {
        return date.format(java.time.format.DateTimeFormatter.ofPattern("dd/MM/yyyy"));
    }

    /** Completes a running or paused campaign once its end date has passed (called by the schedule job). */
    @Transactional
    public void endIfDue(UUID id, LocalDate today) {
        Campaign c = campaignRepository.lockById(id).orElse(null);
        if (c == null || c.getEndDate() == null || !c.getEndDate().isBefore(today)) return;
        if (c.getStatus() != CampaignStatus.ACTIVE && c.getStatus() != CampaignStatus.PAUSED) return;
        c.setStatus(CampaignStatus.COMPLETED);
        campaignRepository.save(c);
        tellOwner(c, com.econz.crm.notification.NotificationType.CAMPAIGN_UPDATED, "Campaign ended",
                "\"" + c.getName() + "\" ended on its end date and is now completed. Nothing more is sent.");
    }

    private void tellOwner(Campaign c, com.econz.crm.notification.NotificationType type, String title, String message) {
        notificationService.notify(c.getOwner(), null, com.econz.crm.notification.NotificationService.Draft.of(
                type, "CAMPAIGN", title, message, c.getId(), c.getName(),
                com.econz.crm.notification.NotificationService.linkFor("CAMPAIGN", c.getId())));
    }

    @Transactional
    public void delete(UUID id, User user) {
        Campaign c = find(id);
        requireCanModify(c, user);
        if (c.getStatus().isLive()) {
            throw new IllegalArgumentException("Pause the campaign before deleting it.");
        }
        campaignRepository.delete(c);
    }

    // ─── Audience ──────────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public Page<AudienceMember> audience(UUID campaignId, Pageable pageable, User user) {
        find(campaignId);
        Page<CampaignContact> page = contactLinkRepository.findByCampaignId(campaignId, pageable);
        Set<String> addresses = page.getContent().stream()
                .map(CampaignContact::address)
                .filter(Objects::nonNull).collect(Collectors.toSet());
        Set<String> unsubscribed = addresses.isEmpty() ? Set.of() : new HashSet<>(suppressionRepository.findSuppressed(addresses));
        return page.map(link -> {
            boolean gone = link.address() != null && unsubscribed.contains(link.address());
            if (link.isImported()) {
                // A person from an uploaded list belongs to the campaign, so everyone who can see it sees them.
                return new AudienceMember(link.getId(), null, fullName(link.getFirstName(), link.getLastName(), link.getEmail()),
                        link.getEmail(), null, null, link.getAddedAt(), gone, false, true);
            }
            Contact contact = link.getContact();
            if (!recordAccessService.canViewContact(user, contact)) {
                return new AudienceMember(link.getId(), contact.getId(), null, null, null, null, link.getAddedAt(), gone, true, false);
            }
            String company = contact.getCompany() == null ? null : contact.getCompany().getCompanyName();
            return new AudienceMember(link.getId(), contact.getId(), fullName(contact), contact.getEmail(), company,
                    contact.getLifecycleStage(), link.getAddedAt(), gone, false, false);
        });
    }

    /** The people standing on one step of the journey. What the viewer sees of each follows the audience list. */
    @Transactional(readOnly = true)
    public Page<JourneyPerson> journeyPeople(UUID campaignId, int step, Pageable pageable, User user) {
        find(campaignId);
        Page<CampaignContact> page = contactLinkRepository.findStandingOn(campaignId, step, pageable);
        List<UUID> memberIds = page.getContent().stream().map(CampaignContact::getId).toList();
        Map<UUID, LocalDateTime> since = new HashMap<>();
        if (!memberIds.isEmpty()) {
            for (CampaignStepEntry e : stepEntryRepository.findByCampaignIdAndStepIndexAndMemberIdIn(campaignId, step, memberIds)) {
                since.put(e.getMemberId(), e.getEnteredAt());
            }
        }
        return page.map(link -> {
            LocalDateTime reached = since.get(link.getId());
            if (link.isImported()) {
                return new JourneyPerson(link.getId(), null, fullName(link.getFirstName(), link.getLastName(), link.getEmail()),
                        link.getEmail(), null, false, true, reached, link.getNextRunAt());
            }
            Contact contact = link.getContact();
            if (!recordAccessService.canViewContact(user, contact)) {
                return new JourneyPerson(link.getId(), contact.getId(), null, null, null, true, false, reached, link.getNextRunAt());
            }
            String company = contact.getCompany() == null ? null : contact.getCompany().getCompanyName();
            return new JourneyPerson(link.getId(), contact.getId(), fullName(contact), contact.getEmail(), company, false, false,
                    reached, link.getNextRunAt());
        });
    }

    @Transactional(readOnly = true)
    public CampaignAnalytics analytics(UUID id) {
        return engagement.analytics(find(id));
    }

    /** Everyone in the audience with what they did, so the team knows who to follow up with. */
    @Transactional(readOnly = true)
    public List<CampaignDtos.RecipientEngagement> people(UUID campaignId, User user) {
        find(campaignId);
        List<CampaignContact> members = contactLinkRepository.findAllByCampaignId(campaignId);
        Map<String, CampaignEngagementService.ContactStats> stats = engagement.perContact(campaignId);
        Set<String> addresses = members.stream()
                .map(CampaignContact::address)
                .filter(Objects::nonNull).collect(Collectors.toSet());
        Set<String> unsubscribed = addresses.isEmpty() ? Set.of() : new HashSet<>(suppressionRepository.findSuppressed(addresses));
        CampaignEngagementService.ContactStats none = new CampaignEngagementService.ContactStats(0, 0, 0, 0, false, null, null, List.of());

        List<CampaignDtos.RecipientEngagement> out = new ArrayList<>();
        for (CampaignContact m : members) {
            CampaignEngagementService.ContactStats s = stats.getOrDefault(m.address(), none);
            boolean gone = m.address() != null && unsubscribed.contains(m.address());
            String journey = m.getJourneyStatus() == null ? null : m.getJourneyStatus().name();
            if (m.isImported()) {
                out.add(new CampaignDtos.RecipientEngagement(null,
                        fullName(m.getFirstName(), m.getLastName(), m.getEmail()), m.getEmail(), null,
                        false, s.sent(), s.opened(), s.clicked(), s.replied(), gone,
                        s.failed() > 0 && s.sent() == 0, s.lastSentAt(), s.lastActivityAt(), s.links(),
                        journey, m.getExitReason()));
                continue;
            }
            Contact contact = m.getContact();
            boolean visible = recordAccessService.canViewContact(user, contact);
            out.add(new CampaignDtos.RecipientEngagement(contact.getId(),
                    visible ? fullName(contact) : null, visible ? contact.getEmail() : null,
                    visible && contact.getCompany() != null ? contact.getCompany().getCompanyName() : null,
                    !visible, s.sent(), s.opened(), s.clicked(), s.replied(), gone,
                    s.failed() > 0 && s.sent() == 0, s.lastSentAt(), s.lastActivityAt(), s.links(),
                    journey, m.getExitReason()));
        }
        // Most engaged first: replied, clicked, opened, then the rest.
        out.sort(Comparator.comparingInt((CampaignDtos.RecipientEngagement r) -> r.replied() ? 0 : r.clicked() > 0 ? 1 : r.opened() > 0 ? 2 : 3)
                .thenComparing(r -> r.lastActivityAt() == null ? java.time.LocalDateTime.MIN : r.lastActivityAt(), Comparator.reverseOrder()));
        return out;
    }

    /** One email in depth: its figures, its links, and what every recipient did with it. */
    @Transactional(readOnly = true)
    public CampaignDtos.EmailAnalysis emailAnalysis(UUID campaignId, UUID emailId, User user) {
        find(campaignId);
        CampaignEmail email = emailRepository.findById(emailId)
                .filter(e -> e.getCampaign().getId().equals(campaignId))
                .orElseThrow(() -> ResourceNotFoundException.of("Email", "id", emailId));
        List<CampaignSend> sends = sendRepository.findDetailedByCampaignEmailId(emailId);
        Map<UUID, CampaignEngagementService.SendStats> stats = engagement.perSend(emailId);
        Set<String> addresses = sends.stream().map(s -> CampaignSendService.normalize(s.getToAddress()))
                .filter(Objects::nonNull).collect(Collectors.toSet());
        Set<String> unsubscribed = addresses.isEmpty() ? Set.of() : new HashSet<>(suppressionRepository.findSuppressed(addresses));
        CampaignEngagementService.SendStats none = new CampaignEngagementService.SendStats(null, false, false, false, List.of());

        long sent = 0, queued = 0, failed = 0, skipped = 0, opened = 0, clicked = 0, replied = 0, gone = 0;
        List<CampaignDtos.EmailRecipient> recipients = new ArrayList<>();
        for (CampaignSend s : sends) {
            CampaignEngagementService.SendStats st = stats.getOrDefault(s.getId(), none);
            boolean isSent = s.getStatus() == CampaignSend.Status.SENT;
            boolean optedOut = unsubscribed.contains(CampaignSendService.normalize(s.getToAddress()));
            switch (s.getStatus()) {
                case SENT -> sent++;
                case FAILED -> failed++;
                case SKIPPED -> skipped++;
                default -> queued++;
            }
            if (isSent && st.opened()) opened++;
            if (isSent && st.clicked()) clicked++;
            if (isSent && st.replied()) replied++;
            if (optedOut) gone++;
            Contact contact = s.getContact();
            if (s.isImportedRecipient()) {
                recipients.add(new CampaignDtos.EmailRecipient(null,
                        fullName(s.getRecipientFirstName(), s.getRecipientLastName(), s.getToAddress()), s.getToAddress(), null,
                        false, s.getStatus().name(), s.getError(), s.getSentAt(), st.firstOpenedAt(),
                        st.opened(), st.clicked(), st.replied(), optedOut, st.links()));
                continue;
            }
            boolean visible = contact != null && recordAccessService.canViewContact(user, contact);
            recipients.add(new CampaignDtos.EmailRecipient(contact == null ? null : contact.getId(),
                    visible ? fullName(contact) : null, visible ? s.getToAddress() : null,
                    visible && contact.getCompany() != null ? contact.getCompany().getCompanyName() : null,
                    !visible, s.getStatus().name(), s.getError(), s.getSentAt(), st.firstOpenedAt(),
                    st.opened(), st.clicked(), st.replied(), optedOut, st.links()));
        }
        recipients.sort(Comparator.comparingInt((CampaignDtos.EmailRecipient r) -> r.replied() ? 0 : r.clicked() ? 1 : r.opened() ? 2 : 3)
                .thenComparing(r -> r.sentAt() == null ? java.time.LocalDateTime.MIN : r.sentAt(), Comparator.reverseOrder()));
        return new CampaignDtos.EmailAnalysis(email.getId(), email.getName(), email.getSubject(),
                sent, queued, failed, skipped, opened, clicked, replied, gone,
                CampaignEngagementService.rate(opened, sent), CampaignEngagementService.rate(clicked, sent),
                CampaignEngagementService.rate(replied, sent), engagement.linksOfEmail(emailId), recipients);
    }

    /** Campaigns a contact is part of; empty when the viewer cannot see the contact. */
    @Transactional(readOnly = true)
    public List<ContactCampaign> campaignsOfContact(UUID contactId, User user) {
        Contact contact = contactRepository.findById(contactId)
                .orElseThrow(() -> ResourceNotFoundException.of("Contact", "id", contactId));
        if (!recordAccessService.canViewContact(user, contact)) return List.of();
        return contactLinkRepository.findByContactIdOrderByAddedAtDesc(contactId).stream()
                .filter(l -> recordAccessService.canViewCampaign(user, l.getCampaign()))
                .map(l -> new ContactCampaign(l.getCampaign().getId(), l.getCampaign().getName(), l.getCampaign().getStatus()))
                .toList();
    }

    @Transactional
    public AddContactsResult addContacts(UUID campaignId, List<UUID> contactIds, User user) {
        Campaign c = find(campaignId);
        requireCanModify(c, user);
        requireEditable(c);
        if (contactIds == null || contactIds.isEmpty()) {
            throw new IllegalArgumentException("Select at least one contact.");
        }
        Set<UUID> requested = new LinkedHashSet<>(contactIds);
        if (requested.size() > MAX_CONTACTS_PER_REQUEST) {
            throw new IllegalArgumentException("Add at most " + MAX_CONTACTS_PER_REQUEST + " contacts at a time.");
        }

        Set<UUID> existing = new HashSet<>(contactLinkRepository.findExistingContactIds(campaignId, requested));
        int added = 0;
        int skipped = 0;
        for (Contact contact : contactRepository.findAllById(requested)) {
            if (existing.contains(contact.getId())) continue;
            boolean emailable = contact.getEmail() != null && !contact.getEmail().isBlank();
            if (!emailable || !recordAccessService.canViewContact(user, contact)) {
                skipped++;
                continue;
            }
            CampaignContact link = new CampaignContact();
            link.setCampaign(c);
            link.setContact(contact);
            link.setAddedBy(user);
            if (c.getStatus() == CampaignStatus.ACTIVE && CampaignJourneyService.hasJourney(c)) {
                link.setJourneyStatus(CampaignContact.JourneyStatus.ACTIVE);
                link.setNextRunAt(java.time.LocalDateTime.now(java.time.ZoneOffset.UTC));
            }
            contactLinkRepository.save(link);
            added++;
        }
        // Ids that matched no contact count as skipped too.
        int unknown = requested.size() - existing.size() - added - skipped;
        return new AddContactsResult(added, existing.size(), skipped + Math.max(unknown, 0));
    }

    @Transactional
    public void removeContact(UUID campaignId, UUID contactId, User user) {
        Campaign c = find(campaignId);
        requireCanModify(c, user);
        requireEditable(c);
        contactRepository.findById(contactId).ifPresent(contact -> {
            String address = CampaignSendService.normalize(contact.getEmail());
            if (address != null) sendRepository.skipQueuedForAddress(campaignId, address);
        });
        contactLinkRepository.deleteByCampaignIdAndContactId(campaignId, contactId);
    }

    /** Removes one audience member, a CRM contact or an uploaded person; what is still queued for them is cancelled. */
    @Transactional
    public void removeMember(UUID campaignId, UUID memberId, User user) {
        Campaign c = find(campaignId);
        requireCanModify(c, user);
        requireEditable(c);
        // Removing someone who is already gone (a double click, a second tab) is not an error: the result is the same.
        contactLinkRepository.findByIdAndCampaignId(memberId, campaignId).ifPresent(member -> {
            String address = member.address();
            if (address != null) sendRepository.skipQueuedForAddress(campaignId, address);
            contactLinkRepository.delete(member);
        });
    }

    // ─── Emails ────────────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public List<EmailView> emails(UUID campaignId) {
        find(campaignId);
        List<CampaignEmail> list = emailRepository.findByCampaignIdOrderByPositionAscCreatedAtAsc(campaignId);
        Map<UUID, Map<CampaignSend.Status, Long>> counts = list.isEmpty() ? Map.of()
                : sendCounts(list.stream().map(CampaignEmail::getId).toList());
        Map<UUID, List<AttachmentView>> files = filesOf(list.stream().map(CampaignEmail::getId).toList());
        return list.stream().map(e -> toEmailView(e, counts.get(e.getId()), files.get(e.getId()))).toList();
    }

    @Transactional(readOnly = true)
    public EmailView email(UUID campaignId, UUID emailId) {
        CampaignEmail e = findEmail(campaignId, emailId);
        return toEmailView(e, sendCounts(List.of(e.getId())).get(e.getId()), filesOf(List.of(e.getId())).get(e.getId()));
    }

    @Transactional
    public EmailView createEmail(UUID campaignId, EmailRequest req, User user) {
        Campaign c = find(campaignId);
        requireCanModify(c, user);
        requireEditable(c);
        CampaignEmail e = new CampaignEmail();
        e.setCampaign(c);
        e.setPosition(emailRepository.maxPosition(campaignId) + 1);
        applyEmail(e, req);
        return toEmailView(emailRepository.save(e), null, null);
    }

    @Transactional
    public EmailView updateEmail(UUID campaignId, UUID emailId, EmailRequest req, User user) {
        Campaign c = find(campaignId);
        requireCanModify(c, user);
        requireEditable(c);
        CampaignEmail e = findEmail(campaignId, emailId);
        applyEmail(e, req);
        journeyService.requireSenderStillApproved(c, e);
        return toEmailView(emailRepository.save(e), sendCounts(List.of(e.getId())).get(e.getId()),
                filesOf(List.of(e.getId())).get(e.getId()));
    }

    @Transactional
    public void deleteEmail(UUID campaignId, UUID emailId, User user) {
        Campaign c = find(campaignId);
        requireCanModify(c, user);
        requireEditable(c);
        if (CampaignJourneyService.usesEmail(c, emailId)) {
            throw new IllegalArgumentException("This email is a step of the journey. Remove it from the journey first.");
        }
        emailRepository.delete(findEmail(campaignId, emailId));
    }

    // ─── Internals ─────────────────────────────────────────────────────────────

    private void apply(Campaign c, CampaignRequest req, User user) {
        if (req == null || req.name() == null || req.name().isBlank()) {
            throw new IllegalArgumentException("Campaign name is required.");
        }
        if (req.name().trim().length() > 200) {
            throw new IllegalArgumentException("Campaign name must be 200 characters or fewer.");
        }
        if (req.goal() != null && req.goal().trim().length() > 500) {
            throw new IllegalArgumentException("Campaign goal must be 500 characters or fewer.");
        }
        if (req.startDate() != null && req.endDate() != null && req.endDate().isBefore(req.startDate())) {
            throw new IllegalArgumentException("The end date cannot be before the start date.");
        }

        c.setName(req.name().trim());
        c.setDescription(blankToNull(req.description()));
        c.setGoal(blankToNull(req.goal()));
        c.setStartDate(req.startDate());
        c.setEndDate(req.endDate());
        c.setOwner(resolveOwner(c, req.ownerId(), user));
    }

    /** The owner stays as is, defaults to the creator, and only a campaign manager may hand it to someone else. */
    private User resolveOwner(Campaign c, UUID requestedId, User user) {
        UUID current = c.getOwner() == null ? null : c.getOwner().getId();
        UUID wanted = requestedId != null ? requestedId : (current != null ? current : user.getId());
        if (wanted.equals(current)) return c.getOwner();
        if (!wanted.equals(user.getId()) && !rbacService.hasPermission(user, "campaign.manage")) {
            throw new ForbiddenException("You do not have permission to assign a campaign to another user.");
        }
        User owner = wanted.equals(user.getId()) ? user
                : userRepository.findById(wanted).orElseThrow(() -> ResourceNotFoundException.of("User", "id", wanted));
        if (!rbacService.canRunCampaigns(owner)) {
            throw new IllegalArgumentException(owner.getDisplayName() + " cannot own a campaign: only admins and Marketing can.");
        }
        return owner;
    }

    private void applyEmail(CampaignEmail e, EmailRequest req) {
        if (req == null || req.name() == null || req.name().isBlank()) {
            throw new IllegalArgumentException("Email name is required.");
        }
        if (req.name().trim().length() > 200) {
            throw new IllegalArgumentException("Email name must be 200 characters or fewer.");
        }
        if (req.subject() == null || req.subject().isBlank()) {
            throw new IllegalArgumentException("Email subject is required.");
        }
        if (req.subject().trim().length() > 500) {
            throw new IllegalArgumentException("Email subject must be 500 characters or fewer.");
        }
        String body = req.bodyHtml() == null ? "" : req.bodyHtml();
        if (body.length() > MAX_BODY_CHARS) {
            throw new IllegalArgumentException("The email content is too large.");
        }

        e.setName(req.name().trim());
        e.setSubject(req.subject().trim());
        // Every campaign email goes from the shared sender account, so an email no longer has a sender of its own.
        e.setSender(null);
        CampaignEmail.ContentType type = req.contentType() == null ? CampaignEmail.ContentType.RICH_TEXT : req.contentType();
        e.setContentType(type);
        if (type == CampaignEmail.ContentType.HTML) {
            if (!marketingSanitizer.hasVisibleContent(body)) {
                throw new IllegalArgumentException("The HTML has nothing to show: add some text or an image.");
            }
            e.setBodyHtml(marketingSanitizer.clean(body));
        } else {
            e.setBodyHtml(body.isBlank() ? "" : htmlSanitizer.sanitize(body));
        }
    }

    /** The campaign, for a change to its audience: the user must own it (or manage campaigns) and it must be editable. */
    Campaign findForEdit(UUID id, User user) {
        Campaign c = find(id);
        requireCanModify(c, user);
        requireEditable(c);
        return c;
    }

    private Campaign find(UUID id) {
        return campaignRepository.findById(id).orElseThrow(() -> ResourceNotFoundException.of("Campaign", "id", id));
    }

    private CampaignEmail findEmail(UUID campaignId, UUID emailId) {
        return emailRepository.findByIdAndCampaignId(emailId, campaignId)
                .orElseThrow(() -> ResourceNotFoundException.of("Campaign email", "id", emailId));
    }

    private boolean canModify(Campaign c, User user) {
        return c.getOwner().getId().equals(user.getId());
    }

    private void requireCanModify(Campaign c, User user) {
        if (!canModify(c, user)) {
            throw new ForbiddenException("Only the campaign owner can change this campaign.");
        }
    }

    private void requireEditable(Campaign c) {
        if (!c.getStatus().isEditable()) {
            throw new IllegalArgumentException(
                    "A " + label(c.getStatus()) + " campaign cannot be changed. Move it back to Draft first.");
        }
    }

    private CampaignView toView(Campaign c, long contactCount, long emailCount, User user) {
        long finished = toCountMap(contactLinkRepository.finishedByCampaignIds(List.of(c.getId()))).getOrDefault(c.getId(), 0L);
        return toView(c, contactCount, emailCount, engagement.forCampaigns(List.of(c.getId())).get(c.getId()), finished, user);
    }

    private CampaignView toView(Campaign c, long contactCount, long emailCount,
                                CampaignEngagementService.Engagement eng, long journeyFinished, User user) {
        boolean modifiable = canModify(c, user);
        boolean sentAny = eng != null && eng.sent() > 0;
        return new CampaignView(
                c.getId(), c.getName(), c.getDescription(), c.getGoal(), c.getStatus(),
                c.getOwner().getId(), c.getOwner().getDisplayName(), c.getOwner().getProfilePicture(), c.getStartDate(), c.getEndDate(),
                contactCount, emailCount,
                sentAny ? CampaignEngagementService.rate(eng.opened(), eng.sent()) : null,
                sentAny ? CampaignEngagementService.rate(eng.clicked(), eng.sent()) : null,
                sentAny ? eng.replied() : null,
                modifiable && rbacService.hasPermission(user, "campaign.edit"),
                modifiable && rbacService.hasPermission(user, "campaign.delete"),
                c.getCreatedAt(), c.getUpdatedAt(),
                CampaignJourneyService.hasJourney(c) ? c.getJourney().getSteps().size() : 0,
                journeyFinished,
                (c.getStatus() == CampaignStatus.DRAFT || c.getStatus() == CampaignStatus.SCHEDULED || c.getStatus() == CampaignStatus.PAUSED)
                        && journeyService.awaitingApproval(c));
    }

    private void requireReadyToActivate(Campaign c) {
        if (!props.isSendingEnabled()) {
            throw new IllegalArgumentException("Campaigns cannot be activated yet: email sending is not enabled.");
        }
        if (contactLinkRepository.countByCampaignId(c.getId()) == 0) {
            throw new IllegalArgumentException("Add at least one contact to the audience before activating.");
        }
        List<CampaignEmail> emails = emailRepository.findByCampaignIdOrderByPositionAscCreatedAtAsc(c.getId());
        if (emails.isEmpty()) {
            throw new IllegalArgumentException("Create at least one email before activating.");
        }
        for (CampaignEmail e : emails) {
            if (e.getSubject().isBlank() || e.getBodyHtml().isBlank()) {
                throw new IllegalArgumentException("The email \"" + e.getName() + "\" needs a subject and content.");
            }
        }
    }

    private Map<UUID, Map<CampaignSend.Status, Long>> sendCounts(Collection<UUID> emailIds) {
        Map<UUID, Map<CampaignSend.Status, Long>> out = new HashMap<>();
        for (Object[] row : sendRepository.statusCountsByEmail(emailIds)) {
            out.computeIfAbsent((UUID) row[0], k -> new EnumMap<>(CampaignSend.Status.class))
                    .put((CampaignSend.Status) row[1], (Long) row[2]);
        }
        return out;
    }

    /** The files of these emails (no bytes), grouped by email. */
    private Map<UUID, List<AttachmentView>> filesOf(Collection<UUID> emailIds) {
        Map<UUID, List<AttachmentView>> out = new HashMap<>();
        for (Object[] r : attachmentRepository.infoByEmailIds(emailIds)) {
            out.computeIfAbsent((UUID) r[0], k -> new ArrayList<>())
                    .add(new AttachmentView((UUID) r[1], (String) r[2], (String) r[3], (Long) r[4]));
        }
        return out;
    }

    private EmailView toEmailView(CampaignEmail e, Map<CampaignSend.Status, Long> counts, List<AttachmentView> files) {
        Map<CampaignSend.Status, Long> c = counts == null ? Map.of() : counts;
        return new EmailView(
                e.getId(), e.getCampaign().getId(), e.getName(), e.getSubject(),
                null, null,
                e.getBodyHtml(), e.getContentType(), e.getPosition(), e.getCreatedAt(), e.getUpdatedAt(),
                c.getOrDefault(CampaignSend.Status.QUEUED, 0L).intValue() + c.getOrDefault(CampaignSend.Status.SENDING, 0L).intValue(),
                c.getOrDefault(CampaignSend.Status.SENT, 0L).intValue(),
                c.getOrDefault(CampaignSend.Status.FAILED, 0L).intValue(),
                c.getOrDefault(CampaignSend.Status.SKIPPED, 0L).intValue(),
                files == null ? List.of() : files);
    }

    private static Map<UUID, Long> toCountMap(List<Object[]> rows) {
        return rows.stream().collect(Collectors.toMap(r -> (UUID) r[0], r -> (Long) r[1]));
    }

    private static String fullName(Contact c) {
        String name = ((c.getFirstName() == null ? "" : c.getFirstName()) + " "
                + (c.getLastName() == null ? "" : c.getLastName())).trim();
        return name.isEmpty() ? c.getEmail() : name;
    }

    /** Name of a person from an uploaded list; the address when no name was given. */
    private static String fullName(String first, String last, String email) {
        String name = ((first == null ? "" : first) + " " + (last == null ? "" : last)).trim();
        return name.isEmpty() ? email : name;
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }

    private static String label(CampaignStatus s) {
        String lower = s.name().toLowerCase();
        return Character.toUpperCase(lower.charAt(0)) + lower.substring(1);
    }
}

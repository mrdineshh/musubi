package com.econz.crm.meeting;

import com.econz.crm.access.RecordAccessService;
import com.econz.crm.activity.Activity;
import com.econz.crm.activity.ActivityRepository;
import com.econz.crm.activity.ActivityType;
import com.econz.crm.association.Association;
import com.econz.crm.association.AssociationRepository;
import com.econz.crm.association.ObjectType;
import com.econz.crm.association.dto.AssociationRef;
import com.econz.crm.audit.AuditLogService;
import com.econz.crm.common.exception.ForbiddenException;
import com.econz.crm.common.exception.ResourceNotFoundException;
import com.econz.crm.company.Company;
import com.econz.crm.company.CompanyRepository;
import com.econz.crm.contact.Contact;
import com.econz.crm.contact.ContactRepository;
import com.econz.crm.contact.ContactService;
import com.econz.crm.contact.dto.ContactCreateRequest;
import com.econz.crm.contact.dto.ContactResponse;
import com.econz.crm.event.CrmEventType;
import com.econz.crm.meeting.MeetingContactMatcher.AttendeeResolution;
import com.econz.crm.meeting.dto.*;
import com.econz.crm.outbox.OutboxService;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import com.econz.crm.email.UserOAuthToken;
import com.econz.crm.email.UserOAuthTokenRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.*;
import java.util.stream.Collectors;

/**
 * Core business service for the CRM Meeting feature.
 *
 * Responsibilities:
 *   - Create Meetings from CRM (push to Google Calendar, persist CRM records, match attendees).
 *   - Retrieve Meetings with correct attendee split (CRM Contact / CRM User / Unknown External).
 *   - Update Meetings and propagate changes to Google Calendar when linked.
 *   - Cancel Meetings (CRM and Google Calendar).
 *   - Update CRM-only Meeting outcome without touching Google Calendar.
 *   - Convert an unknown external attendee to a CRM Contact (from Chrome extension).
 *   - Persist synchronized Meetings received from CalendarSyncService.
 *
 * Key invariants enforced here:
 *   1. CRM Users are matched first and NOT turned into Contacts.
 *   2. All matching CRM Contacts are automatically associated with the Meeting.
 *   3. Unknown external attendees remain external until the user explicitly creates them.
 *   4. CRM internal notes (Activity.body) are never sent to Google Calendar description.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class MeetingService {

    private final MeetingRepository meetingRepository;
    private final MeetingAttendeeRepository attendeeRepository;
    private final ActivityRepository activityRepository;
    private final AssociationRepository associationRepository;
    private final MeetingContactMatcher contactMatcher;
    private final ContactRepository contactRepository;
    private final ContactService contactService;
    private final CompanyRepository companyRepository;
    private final UserOAuthTokenRepository oauthTokenRepository;
    private final GoogleCalendarService googleCalendarService;
    private final OutboxService outboxService;
    private final AuditLogService auditLogService;
    private final RbacService rbacService;
    private final RecordAccessService recordAccessService;

    // ─── Create Meeting from CRM ──────────────────────────────────────────────

    /**
     * Creates a CRM Meeting, pushes it to Google Calendar, and persists all records
     * in a single database transaction (Google API call happens before the transaction).
     *
     * Flow:
     *   1. Validate permissions.
     *   2. Call Google Calendar events.insert (outside DB transaction).
     *   3. Open DB transaction:
     *        a. Save Activity (MEETING).
     *        b. Save Meeting with google_event_id.
     *        c. Resolve and save attendees (CRM User / CRM Contact / External).
     *        d. Create Contact associations for all matched CRM Contacts.
     *        e. Create manual associations (Company, Deal, Contact from request).
     *        f. Append MEETING_CREATED Outbox event.
     */
    @Transactional(noRollbackFor = Exception.class)
    public MeetingResponse create(MeetingCreateRequest req, User currentUser) {
        rbacService.requirePermission(currentUser, "activity.create");

        // Step 1: Build and insert the Google Calendar event (using supplied or stored OAuth token)
        String googleEventId = null;
        String googleCalendarId = null;
        String googleMeetUrl = null;

        String accessToken = (req.getGoogleAccessToken() != null && !req.getGoogleAccessToken().isBlank())
                ? req.getGoogleAccessToken()
                : resolveAccessToken(currentUser);

        if (accessToken != null && !accessToken.isBlank()) {
            try {
                String organizerName = (currentUser.getName() != null && !currentUser.getName().isBlank())
                        ? currentUser.getName().trim()
                        : currentUser.getEmail();

                List<String> attendeeEmails = req.getAttendees() != null
                        ? req.getAttendees().stream().map(a -> a.getEmail()).collect(Collectors.toList())
                        : List.of();

                GoogleCalendarService.CalendarEventResult calResult = googleCalendarService.insertEvent(
                        accessToken,
                        req.getTitle(),
                        req.getDescription(),
                        req.getStartTime(),
                        req.getEndTime(),
                        req.getTimeZone(),
                        req.getLocation(),
                        req.isAddGoogleMeet(),
                        attendeeEmails,
                        currentUser.getEmail(),
                        organizerName
                );
                googleEventId = calResult.eventId();
                googleCalendarId = calResult.calendarId();
                googleMeetUrl = calResult.meetUrl();
                log.info("[MeetingService] Google Calendar event created: eventId={}, meetUrl={}", googleEventId, googleMeetUrl);
            } catch (Exception e) {
                log.warn("[MeetingService] Failed to push to Google Calendar (meeting will still be saved in CRM): {}", e.getMessage());
                // Do NOT throw — gracefully continue; meeting is saved in CRM without Google Calendar link
            }

            if (req.getGoogleAccessToken() != null && !req.getGoogleAccessToken().isBlank()) {
                persistOAuthToken(currentUser, req.getGoogleAccessToken());
            }
        } else {
            log.info("[MeetingService] No Google OAuth token available for user {}. Creating meeting without Google Calendar event.", currentUser.getEmail());
        }

        // Step 2: Determine location type
        MeetingLocationType locationType = req.isAddGoogleMeet()
                ? MeetingLocationType.GOOGLE_MEET
                : parseMeetingLocationType(req.getLocationType());

        // Step 3: Create Activity (MEETING type)
        // Internal notes go into Activity.body; calendar description stays separate.
        Activity activity = Activity.builder()
                .activityType(ActivityType.MEETING)
                .subject(req.getTitle())
                .body(req.getInternalNote())   // CRM-only internal note, NEVER sent to Calendar
                .activityDate(req.getStartTime() != null ? toLocalDateTime(req.getStartTime()) : null)
                .createdBy(currentUser)
                .updatedBy(currentUser)
                .build();
        Activity savedActivity = activityRepository.saveAndFlush(activity);

        // Step 4: Create Meeting record
        Meeting meeting = Meeting.builder()
                .activity(savedActivity)
                .googleEventId(googleEventId)
                .googleCalendarId(googleCalendarId)
                .organizerEmail(currentUser.getEmail())
                .title(req.getTitle())
                .description(req.getDescription())   // Calendar-facing description only
                .startTime(req.getStartTime())
                .endTime(req.getEndTime())
                .timeZone(req.getTimeZone() != null ? req.getTimeZone() : "UTC")
                .location(req.isAddGoogleMeet() ? null : req.getLocation())
                .locationType(locationType)
                .googleMeetUrl(googleMeetUrl)
                .status(MeetingStatus.CONFIRMED)
                .outcome(MeetingOutcome.SCHEDULED)
                .source(MeetingSource.CRM)
                .build();
        Meeting savedMeeting = meetingRepository.save(meeting);

        // Step 5: Resolve and save attendees + ensure creator is organizer
        saveOrganizerAttendee(savedMeeting, currentUser, savedActivity);
        resolveAndSaveAttendees(savedMeeting, req.getAttendees(), savedActivity);

        // Step 6: Manual CRM associations (Company, Deal, Contact from request)
        if (req.getAssociations() != null) {
            for (AssociationRef ref : req.getAssociations()) {
                try {
                    if (ref.getObjectType() != null && ref.getRecordId() != null) {
                        saveAssociation(savedActivity.getId(), ref.getObjectType(), ref.getRecordId());
                    }
                } catch (Exception e) {
                    log.warn("[MeetingService] Skipped association ref={} due to error: {}", ref, e.getMessage());
                }
            }
        }

        // Step 7: Outbox event (non-critical — failure must not roll back meeting save)
        try {
            outboxService.appendEvent(
                    CrmEventType.MEETING_CREATED, "MEETING", savedMeeting.getId(),
                    currentUser.getId(),
                    Map.of("title", req.getTitle(), "source", "CRM", "googleEventId", googleEventId != null ? googleEventId : ""));
        } catch (Exception e) {
            log.warn("[MeetingService] Failed to append outbox event for meeting {}: {}", savedMeeting.getId(), e.getMessage());
        }

        // Step 8: Audit log (non-critical)
        try {
            auditLogService.log(currentUser, "MEETING_CREATED", "MEETING", savedMeeting.getId(),
                    "Meeting created: " + req.getTitle(), null,
                    Map.of("title", req.getTitle(), "googleEventId", googleEventId != null ? googleEventId : ""), null);
        } catch (Exception e) {
            log.warn("[MeetingService] Failed to write audit log for meeting {}: {}", savedMeeting.getId(), e.getMessage());
        }

        log.info("[MeetingService] Meeting created: id={}, title={}", savedMeeting.getId(), req.getTitle());
        return buildResponse(savedMeeting, currentUser);
    }

    // ─── Get Meeting ──────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public MeetingResponse getById(UUID meetingId, User currentUser) {
        Meeting meeting = meetingRepository.findById(meetingId)
                .orElseThrow(() -> ResourceNotFoundException.of("Meeting", "id", meetingId));
        // Access check via associated Activity
        if (currentUser != null && !recordAccessService.canAccessActivity(currentUser, meeting.getActivity())) {
            throw new ForbiddenException("You do not have access to this meeting.");
        }
        return buildResponse(meeting, currentUser);
    }

    /**
     * Returns all meetings where the given Contact is an attendee.
     * Used by the Chrome extension sidebar to show meetings for a contact.
     */
    @Transactional(readOnly = true)
    public List<MeetingResponse> getMeetingsForContact(UUID contactId, User currentUser) {
        return meetingRepository.findByContactId(contactId)
                .stream()
                .map(m -> buildResponse(m, currentUser))
                .collect(Collectors.toList());
    }

    // ─── Update Meeting (CRM + Google Calendar) ───────────────────────────────

    /**
     * Updates a Meeting from the CRM UI and propagates changes to Google Calendar.
     * Only the organizer/host who created the meeting may update.
     * If no googleAccessToken is provided, uses the stored OAuth token for the user.
     */
    @Transactional
    public MeetingResponse update(UUID meetingId, MeetingUpdateRequest req, User currentUser) {
        Meeting meeting = meetingRepository.findById(meetingId)
                .orElseThrow(() -> ResourceNotFoundException.of("Meeting", "id", meetingId));
        if (!recordAccessService.canAccessActivity(currentUser, meeting.getActivity())) {
            throw new ForbiddenException("You do not have permission to update this meeting.");
        }
        if (!isMeetingHost(meeting, currentUser)) {
            throw new ForbiddenException("Only the meeting organizer (" + meeting.getOrganizerEmail() + ") can edit this meeting.");
        }
        if (meeting.getStatus() == MeetingStatus.CANCELLED || meeting.getOutcome() == MeetingOutcome.CANCELLED) {
            throw new IllegalArgumentException("Cancelled meetings cannot be edited.");
        }

        // Update CRM fields
        if (req.getTitle() != null && !req.getTitle().isBlank()) {
            meeting.setTitle(req.getTitle());
            meeting.getActivity().setSubject(req.getTitle());
        }
        if (req.getDescription() != null) {
            meeting.setDescription(req.getDescription());
        }
        if (req.getInternalNote() != null) {
            meeting.getActivity().setBody(req.getInternalNote());
        }
        if (req.getStartTime() != null) {
            meeting.setStartTime(req.getStartTime());
            meeting.getActivity().setActivityDate(toLocalDateTime(req.getStartTime()));
        }
        if (req.getEndTime() != null) {
            meeting.setEndTime(req.getEndTime());
        }
        if (req.getTimeZone() != null && !req.getTimeZone().isBlank()) {
            meeting.setTimeZone(req.getTimeZone());
        }
        if (req.getLocation() != null) {
            meeting.setLocation(req.getLocation());
        }
        if (req.getLocationType() != null) {
            meeting.setLocationType(MeetingLocationType.valueOf(req.getLocationType()));
        }

        // Reconcile attendees if provided (preserve existing RSVP state)
        if (req.getAttendees() != null && !req.getAttendees().isEmpty()) {
            List<CalendarSyncService.SyncedAttendee> syncedAttendees = req.getAttendees().stream()
                    .map(a -> {
                        String status = attendeeRepository
                                .findByMeetingIdAndEmail(meeting.getId(), MeetingContactMatcher.normalizeEmail(a.getEmail()))
                                .map(x -> x.getResponseStatus().name())
                                .orElse("NEEDS_ACTION");
                        return new CalendarSyncService.SyncedAttendee(a.getEmail(), a.getDisplayName(), status, false);
                    })
                    .collect(Collectors.toList());
            reconcileAttendees(meeting, syncedAttendees, meeting.getActivity());
        }

        // Reconcile manual CRM associations if provided
        if (req.getAssociations() != null) {
            for (AssociationRef ref : req.getAssociations()) {
                try {
                    if (ref.getObjectType() != null && ref.getRecordId() != null) {
                        saveAssociation(meeting.getActivity().getId(), ref.getObjectType(), ref.getRecordId());
                    }
                } catch (Exception e) {
                    log.warn("[MeetingService] Skipped association ref={} on update due to error: {}", ref, e.getMessage());
                }
            }
        }

        Meeting saved = meetingRepository.save(meeting);

        // Push to Google Calendar and record the real outcome
        String calendarSync = "NOT_LINKED";
        String providedToken = req.getGoogleAccessToken();
        if (providedToken != null && !providedToken.isBlank()) {
            persistOAuthToken(currentUser, providedToken);
        }
        String token = resolveAccessToken(providedToken, currentUser);
        String calId = meeting.getGoogleCalendarId() != null ? meeting.getGoogleCalendarId() : "primary";
        List<String> attendeeEmails = attendeeRepository.findByMeetingId(meeting.getId())
                .stream().map(MeetingAttendee::getEmail).collect(Collectors.toList());

        if (token == null) {
            calendarSync = meeting.getGoogleEventId() != null ? "NO_TOKEN" : "NOT_LINKED";
        } else if (meeting.getGoogleEventId() != null) {
            try {
                googleCalendarService.updateEvent(token, calId, meeting.getGoogleEventId(),
                        meeting.getTitle(), meeting.getDescription(),
                        meeting.getStartTime(), meeting.getEndTime(),
                        meeting.getTimeZone(), meeting.getLocation(), attendeeEmails);
                calendarSync = "SYNCED";
                log.info("[MeetingService] Pushed update to Google Calendar: eventId={}", meeting.getGoogleEventId());
            } catch (Exception e) {
                calendarSync = isAuthError(e) ? "AUTH_EXPIRED" : "FAILED";
                log.warn("[MeetingService] Could not push update to Google Calendar ({}): {}", calendarSync, e.getMessage());
            }
        } else {
            // CRM-only meeting and we now have a token: create the Calendar event so it becomes linked
            try {
                GoogleCalendarService.CalendarEventResult r = googleCalendarService.insertEvent(
                        token, meeting.getTitle(), meeting.getDescription(),
                        meeting.getStartTime(), meeting.getEndTime(), meeting.getTimeZone(),
                        meeting.getLocation(), false, attendeeEmails);
                meeting.setGoogleEventId(r.eventId());
                meeting.setGoogleCalendarId(r.calendarId());
                if (r.meetUrl() != null) meeting.setGoogleMeetUrl(r.meetUrl());
                saved = meetingRepository.save(meeting);
                calendarSync = "SYNCED";
            } catch (Exception e) {
                calendarSync = isAuthError(e) ? "AUTH_EXPIRED" : "FAILED";
                log.warn("[MeetingService] Could not create Calendar event for CRM meeting ({}): {}", calendarSync, e.getMessage());
            }
        }

        outboxService.appendEvent(CrmEventType.MEETING_UPDATED, "MEETING", meetingId,
                currentUser.getId(), Map.of("title", meeting.getTitle() != null ? meeting.getTitle() : "", "source", "CRM"));
        auditLogService.log(currentUser, "MEETING_UPDATED", "MEETING", meetingId,
                "Meeting updated from CRM", null, Map.of("meetingId", meetingId.toString()), null);

        MeetingResponse response = buildResponse(saved, currentUser);
        response.setCalendarSyncStatus(calendarSync);
        return response;
    }

    // ─── Cancel Meeting (CRM + Google Calendar) ───────────────────────────────

    /**
     * Cancels a Meeting from the CRM UI.
     * Sets status = CANCELLED and outcome = CANCELLED in CRM.
     * Pushes cancellation to Google Calendar if the event is linked.
     */
    @Transactional
    public String cancel(UUID meetingId, String googleAccessToken, User currentUser) {
        Meeting meeting = meetingRepository.findById(meetingId)
                .orElseThrow(() -> ResourceNotFoundException.of("Meeting", "id", meetingId));
        if (!recordAccessService.canAccessActivity(currentUser, meeting.getActivity())) {
            throw new ForbiddenException("You do not have permission to cancel this meeting.");
        }
        if (!isMeetingHost(meeting, currentUser)) {
            throw new ForbiddenException("Only the meeting organizer (" + meeting.getOrganizerEmail() + ") can cancel this meeting.");
        }

        meeting.setStatus(MeetingStatus.CANCELLED);
        meeting.setOutcome(MeetingOutcome.CANCELLED);
        meetingRepository.save(meeting);

        // Push cancellation to Google Calendar and report the real outcome
        String calendarSync = "NOT_LINKED";
        if (meeting.getGoogleEventId() != null) {
            if (googleAccessToken != null && !googleAccessToken.isBlank()) {
                persistOAuthToken(currentUser, googleAccessToken);
            }
            String token = resolveAccessToken(googleAccessToken, currentUser);
            if (token == null) {
                calendarSync = "NO_TOKEN";
            } else {
                try {
                    String calId = meeting.getGoogleCalendarId() != null ? meeting.getGoogleCalendarId() : "primary";
                    googleCalendarService.cancelEvent(token, calId, meeting.getGoogleEventId());
                    calendarSync = "SYNCED";
                    log.info("[MeetingService] Pushed cancellation to Google Calendar: eventId={}", meeting.getGoogleEventId());
                } catch (Exception e) {
                    calendarSync = isAuthError(e) ? "AUTH_EXPIRED" : "FAILED";
                    log.warn("[MeetingService] Could not push cancellation to Google Calendar ({}): {}", calendarSync, e.getMessage());
                }
            }
        }

        outboxService.appendEvent(CrmEventType.MEETING_CANCELLED, "MEETING", meetingId,
                currentUser.getId(), Map.of("source", "CRM"));
        auditLogService.log(currentUser, "MEETING_CANCELLED", "MEETING", meetingId,
                "Meeting cancelled from CRM", null, Map.of("meetingId", meetingId.toString()), null);
        log.info("[MeetingService] Meeting {} cancelled from CRM (calendarSync={})", meetingId, calendarSync);
        return calendarSync;
    }

    private boolean isAuthError(Throwable t) {
        while (t != null) {
            if (t instanceof com.google.api.client.googleapis.json.GoogleJsonResponseException g
                    && (g.getStatusCode() == 401 || g.getStatusCode() == 403)) {
                return true;
            }
            t = t.getCause();
        }
        return false;
    }

    /** Resolves OAuth token: use provided token first, then fall back to stored token. */
    private String resolveAccessToken(String providedToken, User user) {
        if (providedToken != null && !providedToken.isBlank()) return providedToken;
        return oauthTokenRepository.findByUserId(user.getId())
                .map(UserOAuthToken::getAccessToken)
                .orElse(null);
    }

    // ─── Update Meeting outcome (CRM-only, no Calendar propagation) ──────────

    @Transactional
    public MeetingResponse updateOutcome(UUID meetingId, MeetingOutcomeUpdateRequest req, User currentUser) {
        Meeting meeting = meetingRepository.findById(meetingId)
                .orElseThrow(() -> ResourceNotFoundException.of("Meeting", "id", meetingId));
        if (!recordAccessService.canAccessActivity(currentUser, meeting.getActivity())) {
            throw new ForbiddenException("You do not have permission to update this meeting.");
        }
        if (!isMeetingHost(meeting, currentUser)) {
            throw new ForbiddenException("Only the meeting organizer (" + meeting.getOrganizerEmail() + ") can update this meeting.");
        }
        MeetingOutcome outcome = MeetingOutcome.valueOf(req.getOutcome());
        meeting.setOutcome(outcome);
        meetingRepository.save(meeting);

        outboxService.appendEvent(CrmEventType.MEETING_OUTCOME_UPDATED, "MEETING", meetingId,
                currentUser.getId(), Map.of("outcome", outcome.name()));

        return buildResponse(meeting, currentUser);
    }

    // ─── Convert unknown attendee to CRM Contact ──────────────────────────────

    /**
     * Called from the Chrome extension when a user clicks "+ Add as Contact" for an unknown attendee.
     *
     * Steps:
     *   1. Find the MeetingAttendee record (must be unknown external).
     *   2. Check if a Contact with this email already exists (race condition safety).
     *   3. Create or fetch the Contact.
     *   4. Link contact_id on the MeetingAttendee.
     *   5. Create Association (ACTIVITY → CONTACT).
     *   6. Emit CONTACT_CREATED_FROM_CALENDAR outbox event.
     */
    @Transactional
    public MeetingResponse createContactFromAttendee(UUID meetingId, UUID attendeeId,
                                                      ContactCreateRequest contactReq, User currentUser) {
        Meeting meeting = meetingRepository.findById(meetingId)
                .orElseThrow(() -> ResourceNotFoundException.of("Meeting", "id", meetingId));

        MeetingAttendee attendee = attendeeRepository.findById(attendeeId)
                .orElseThrow(() -> ResourceNotFoundException.of("MeetingAttendee", "id", attendeeId));

        if (!attendee.getMeeting().getId().equals(meetingId)) {
            throw new IllegalArgumentException("Attendee does not belong to this meeting");
        }

        // Idempotent: if attendee already has a contact linked, just ensure the association
        // exists and return — avoids errors when extension calls CREATE_CONTACT + ADD_ATTENDEE in sequence.
        if (!attendee.isUnknownExternal()) {
            if (attendee.isCrmContact() && attendee.getContact() != null) {
                saveAssociation(meeting.getActivity().getId(), ObjectType.CONTACT, attendee.getContact().getId());
                if (attendee.getContact().getCompany() != null) {
                    saveAssociation(meeting.getActivity().getId(), ObjectType.COMPANY, attendee.getContact().getCompany().getId());
                }
                log.info("[MeetingService] Attendee {} already linked to contact {} in meeting {} — ensured association",
                        attendee.getEmail(), attendee.getContact().getId(), meetingId);
                return buildResponse(meeting);
            }
            // CRM User — cannot convert to Contact
            throw new IllegalStateException("Attendee is a CRM User and cannot be converted to a Contact");
        }

        // Race condition safety: re-check if Contact was created by another user (or by CREATE_CONTACT just before)
        Contact contact = contactRepository.findByEmailIgnoreCase(attendee.getEmail())
                .orElseGet(() -> {
                    // Pre-fill email if not provided
                    if (contactReq.getEmail() == null || contactReq.getEmail().isBlank()) {
                        contactReq.setEmail(attendee.getEmail());
                    }
                    if (contactReq.getFirstName() == null || contactReq.getFirstName().isBlank()) {
                        String name = attendee.getDisplayName() != null ? attendee.getDisplayName() : "";
                        String[] parts = name.split(" ", 2);
                        contactReq.setFirstName(parts.length > 0 && !parts[0].isBlank() ? parts[0] : attendee.getEmail());
                        if (parts.length > 1 && !parts[1].isBlank()) contactReq.setLastName(parts[1]);
                        else if (contactReq.getLastName() == null || contactReq.getLastName().isBlank()) contactReq.setLastName("(Unknown)");
                    } else if (contactReq.getLastName() == null || contactReq.getLastName().isBlank()) {
                        contactReq.setLastName("(Unknown)");
                    }

                    // Resolve Company if not provided
                    if (contactReq.getCompanyId() == null) {
                        String email = attendee.getEmail();
                        String domain = email.contains("@") ? email.substring(email.indexOf("@") + 1).toLowerCase(Locale.ROOT) : null;
                        Company company = null;
                        if (domain != null && !isGenericEmailDomain(domain)) {
                            company = companyRepository.findByDomainIgnoreCase(domain).orElse(null);
                        }
                        if (company == null) {
                            String companyName = (domain != null && !isGenericEmailDomain(domain))
                                    ? capitalizeDomain(domain)
                                    : (contactReq.getFirstName() + " " + contactReq.getLastName() + " (Individual)").trim();
                            company = companyRepository.save(Company.builder()
                                    .companyName(companyName.trim())
                                    .domain(domain != null && !isGenericEmailDomain(domain) ? domain : null)
                                    .owner(currentUser)
                                    .createdBy(currentUser)
                                    .build());
                            log.info("[MeetingService] Created fallback company '{}' (id={}) for attendee {}",
                                    company.getCompanyName(), company.getId(), attendee.getEmail());
                        }
                        contactReq.setCompanyId(company.getId());
                    }

                    ContactResponse cr = contactService.create(contactReq, currentUser);
                    return contactRepository.findById(cr.getId())
                            .orElseThrow(() -> new RuntimeException("Contact just created but not found: " + cr.getId()));
                });

        // Link attendee to new/existing Contact
        attendee.setContact(contact);
        attendeeRepository.save(attendee);

        // Create Association: ACTIVITY → CONTACT
        saveAssociation(meeting.getActivity().getId(), ObjectType.CONTACT, contact.getId());
        if (contact.getCompany() != null) {
            saveAssociation(meeting.getActivity().getId(), ObjectType.COMPANY, contact.getCompany().getId());
        }

        outboxService.appendEvent(CrmEventType.CONTACT_CREATED_FROM_CALENDAR, "CONTACT", contact.getId(),
                currentUser.getId(),
                Map.of("meetingId", meetingId.toString(), "attendeeId", attendeeId.toString(),
                        "email", attendee.getEmail()));

        auditLogService.log(currentUser, "CONTACT_CREATED_FROM_CALENDAR", "CONTACT", contact.getId(),
                "Contact linked from Calendar attendee: " + attendee.getEmail(), null,
                Map.of("meetingId", meetingId.toString()), null);

        log.info("[MeetingService] Contact {} linked from Calendar attendee {} in meeting {}",
                contact.getId(), attendee.getEmail(), meetingId);

        return buildResponse(meeting);
    }

    // ─── Re-link unknown attendees that have since become CRM Contacts ───────

    /**
     * For every attendee of the meeting still flagged as unknown external, re-run email
     * resolution. If the email now belongs to a CRM Contact (e.g. created later from the
     * extension or CRM UI) the attendee is linked and the ACTIVITY→CONTACT association is created.
     * If it belongs to a CRM User, the attendee is linked as a user. Idempotent.
     *
     * @return true if any attendee was changed
     */
    @Transactional
    public boolean relinkUnknownAttendees(Meeting meeting) {
        if (meeting == null || meeting.getActivity() == null) return false;
        boolean changed = false;
        for (MeetingAttendee a : attendeeRepository.findByMeetingId(meeting.getId())) {
            if (!a.isUnknownExternal()) continue;
            AttendeeResolution r = contactMatcher.resolve(a.getEmail(), a.getDisplayName());
            if (r.isCrmContact()) {
                a.setContact(r.contact());
                attendeeRepository.save(a);
                saveAssociation(meeting.getActivity().getId(), ObjectType.CONTACT, r.contact().getId());
                if (r.contact().getCompany() != null) {
                    saveAssociation(meeting.getActivity().getId(), ObjectType.COMPANY, r.contact().getCompany().getId());
                }
                changed = true;
                log.info("[MeetingService] Re-linked attendee {} to contact {} on meeting {}",
                        a.getEmail(), r.contact().getId(), meeting.getId());
            } else if (r.isCrmUser()) {
                a.setCrmUser(r.crmUser());
                attendeeRepository.save(a);
                changed = true;
            }
        }
        return changed;
    }

    // ─── Calendar Sync: Upsert Meeting from Google Calendar event ────────────

    /**
     * Called by CalendarSyncService when a new or updated event arrives from Google Calendar.
     * Implements idempotent upsert using (googleCalendarId, googleEventId) as the key.
     *
     * Attendee matching rules enforced here:
     *   - CRM Users → link crm_user_id, no Contact created, NOT shown in extension.
     *   - CRM Contacts → link contact_id + create Association, shown as "known" in extension.
     *   - Unknown External → external attendee record only, shown in extension for optional add.
     */
    /**
     * Called by CalendarSyncService when a Calendar event is cancelled/deleted.
     * Marks the matching CRM Meeting as CANCELLED without deleting the Activity.
     */
    @Transactional
    public void cancelFromCalendarSync(String googleEventId, String calendarId, User owner) {
        meetingRepository.findByGoogleCalendarIdAndGoogleEventId(calendarId, googleEventId)
                .or(() -> meetingRepository.findByGoogleEventId(googleEventId))
                .ifPresent(meeting -> {
                    if (meeting.getStatus() != MeetingStatus.CANCELLED || meeting.getOutcome() != MeetingOutcome.CANCELLED) {
                        meeting.setStatus(MeetingStatus.CANCELLED);
                        meeting.setOutcome(MeetingOutcome.CANCELLED);
                        meetingRepository.save(meeting);
                        Activity activity = meeting.getActivity();
                        if (activity != null) {
                            activity.setUpdatedBy(owner);
                            activityRepository.save(activity);
                        }
                        outboxService.appendEvent(CrmEventType.MEETING_CANCELLED, "MEETING",
                                meeting.getId(), owner.getId(),
                                Map.of("googleEventId", googleEventId, "source", "GOOGLE_CALENDAR"));
                        log.info("[MeetingService] Meeting {} cancelled from Calendar sync", meeting.getId());
                    }
                });
    }

    @Transactional(propagation = org.springframework.transaction.annotation.Propagation.REQUIRES_NEW)
    public Meeting upsertFromCalendarSync(CalendarSyncService.SyncedEvent event, User owner) {
        boolean isNew = false;
        Meeting meeting = meetingRepository
                .findByGoogleCalendarIdAndGoogleEventId(event.calendarId(), event.eventId())
                .or(() -> meetingRepository.findByGoogleEventId(event.eventId()))
                .orElse(null);

        if (meeting == null && event.title() != null && !event.title().isBlank()) {
            String orgEmail = event.organizerEmail() != null ? event.organizerEmail() : owner.getEmail();
            List<Meeting> titleMatches = meetingRepository.findByTitleIgnoreCaseAndOrganizerEmailIgnoreCase(event.title().trim(), orgEmail);
            for (Meeting tm : titleMatches) {
                if (tm.getGoogleEventId() != null && tm.getGoogleEventId().startsWith("gcal_draft_")) {
                    tm.setGoogleEventId(event.eventId());
                    meeting = tm;
                    break;
                }
            }
        }

        if (meeting == null) {
            isNew = true;
            // Create new Activity
            Activity activity = Activity.builder()
                    .activityType(ActivityType.MEETING)
                    .subject(event.title())
                    .activityDate(event.startTime() != null ? toLocalDateTime(event.startTime()) : null)
                    .createdBy(owner)
                    .updatedBy(owner)
                    .build();
            Activity savedActivity = activityRepository.saveAndFlush(activity);

            meeting = Meeting.builder()
                    .activity(savedActivity)
                    .googleEventId(event.eventId())
                    .googleCalendarId(event.calendarId())
                    .icalUid(event.icalUid())
                    .organizerEmail(event.organizerEmail() != null ? event.organizerEmail() : owner.getEmail())
                    .title(event.title())
                    .description(event.description())
                    .startTime(event.startTime())
                    .endTime(event.endTime())
                    .timeZone(event.timeZone() != null ? event.timeZone() : "UTC")
                    .location(event.location())
                    .locationType(event.meetUrl() != null ? MeetingLocationType.GOOGLE_MEET : MeetingLocationType.PHYSICAL)
                    .googleMeetUrl(event.meetUrl())
                    .status(parseMeetingStatus(event.status()))
                    .outcome(MeetingOutcome.SCHEDULED)
                    .source(MeetingSource.GOOGLE_CALENDAR)
                    .build();
        } else {
            // Update existing Meeting — preserve CRM-only fields (outcome, internal note)
            meeting.setTitle(event.title());
            meeting.setDescription(event.description());
            meeting.setStartTime(event.startTime());
            meeting.setEndTime(event.endTime());
            meeting.setLocation(event.location());
            if (event.meetUrl() != null) {
                meeting.setGoogleMeetUrl(event.meetUrl());
                meeting.setLocationType(MeetingLocationType.GOOGLE_MEET);
            }
            meeting.setStatus(parseMeetingStatus(event.status()));
            if (event.timeZone() != null) meeting.setTimeZone(event.timeZone());
            if (event.organizerEmail() != null) meeting.setOrganizerEmail(event.organizerEmail());

            // Keep CRM outcome aligned with Calendar cancellation / restoration
            if (meeting.getStatus() == MeetingStatus.CANCELLED) {
                meeting.setOutcome(MeetingOutcome.CANCELLED);
            } else if (meeting.getOutcome() == MeetingOutcome.CANCELLED) {
                meeting.setOutcome(MeetingOutcome.SCHEDULED);
            }

            // Keep the CRM timeline Activity in sync with the Calendar event
            Activity linked = meeting.getActivity();
            if (linked != null) {
                linked.setSubject(event.title());
                if (event.startTime() != null) linked.setActivityDate(toLocalDateTime(event.startTime()));
                linked.setUpdatedBy(owner);
                activityRepository.save(linked);
            }
        }

        Meeting savedMeeting = meetingRepository.save(meeting);

        // Reconcile attendees
        reconcileAttendees(savedMeeting, event.attendees(), savedMeeting.getActivity());
        relinkUnknownAttendees(savedMeeting);

        CrmEventType eventType = isNew ? CrmEventType.MEETING_CREATED : CrmEventType.MEETING_UPDATED;
        outboxService.appendEvent(eventType, "MEETING", savedMeeting.getId(), owner.getId(),
                Map.of("title", event.title(), "source", "GOOGLE_CALENDAR",
                        "googleEventId", event.eventId()));

        log.info("[MeetingService] Meeting upserted from Calendar sync: id={}, isNew={}, title={}",
                savedMeeting.getId(), isNew, event.title());
        return savedMeeting;
    }

    // ─── Attendee resolution and persistence ─────────────────────────────────

    /**
     * Saves the creating CRM user as the organizer attendee for the meeting.
     * Guarantees the host is persisted in meeting_attendees with organizer=true and accepted status.
     */
    private void saveOrganizerAttendee(Meeting meeting, User currentUser, Activity activity) {
        if (currentUser == null || currentUser.getEmail() == null) return;
        String email = MeetingContactMatcher.normalizeEmail(currentUser.getEmail());
        if (email == null) return;

        String organizerName = (currentUser.getName() != null && !currentUser.getName().isBlank())
                ? currentUser.getName().trim()
                : email;

        Optional<MeetingAttendee> existingOpt = attendeeRepository.findByMeetingIdAndEmail(meeting.getId(), email);
        if (existingOpt.isPresent()) {
            MeetingAttendee ea = existingOpt.get();
            ea.setOrganizer(true);
            ea.setResponseStatus(ResponseStatus.ACCEPTED);
            if (ea.getCrmUser() == null) {
                ea.setCrmUser(currentUser);
            }
            attendeeRepository.save(ea);
        } else {
            MeetingAttendee attendee = MeetingAttendee.builder()
                    .meeting(meeting)
                    .email(email)
                    .displayName(organizerName)
                    .attendeeType(AttendeeType.REQUIRED)
                    .organizer(true)
                    .responseStatus(ResponseStatus.ACCEPTED)
                    .crmUser(currentUser)
                    .build();
            attendeeRepository.save(attendee);
        }
    }

    /**
     * Resolves each attendee email via MeetingContactMatcher and persists MeetingAttendee rows.
     * Automatically creates CRM Contact associations for all matched Contacts.
     *
     * Resolution rules:
     *   CRM_USER     → save with crm_user_id, no Association, NOT shown in extension.
     *   CRM_CONTACT  → save with contact_id, create Association (ACTIVITY→CONTACT).
     *   EXTERNAL     → save with both null, listed in extension for optional add.
     */
    private void resolveAndSaveAttendees(Meeting meeting, List<MeetingCreateRequest.AttendeeRequest> attendeeReqs, Activity activity) {
        if (attendeeReqs == null || attendeeReqs.isEmpty()) return;

        String orgEmail = meeting.getOrganizerEmail() != null ? MeetingContactMatcher.normalizeEmail(meeting.getOrganizerEmail()) : null;

        for (MeetingCreateRequest.AttendeeRequest req : attendeeReqs) {
            AttendeeResolution resolution = contactMatcher.resolve(req.getEmail(), req.getDisplayName());
            if (resolution.isInvalid()) continue;

            boolean isOrganizer = orgEmail != null && orgEmail.equals(resolution.normalizedEmail());
            saveSingleAttendee(meeting, resolution, req.getAttendeeType(), isOrganizer, activity);
        }
    }

    /**
     * Reconciles attendees during a Calendar sync:
     *   - Adds new attendees.
     *   - Updates response status and display name for existing attendees.
     *   - Re-resolves external attendees to link Contacts or Users created since last sync.
     *   - Removes attendees no longer in the event and cleans up attendee-derived associations
     *     only if no other remaining attendee links to that Contact.
     */
    private void reconcileAttendees(Meeting meeting, List<CalendarSyncService.SyncedAttendee> syncedAttendees, Activity activity) {
        if (syncedAttendees == null) syncedAttendees = List.of();

        Set<String> incomingEmails = syncedAttendees.stream()
                .map(a -> MeetingContactMatcher.normalizeEmail(a.email()))
                .filter(Objects::nonNull)
                .collect(Collectors.toSet());

        // Remove attendees that are no longer in the Google event
        List<MeetingAttendee> existing = attendeeRepository.findByMeetingId(meeting.getId());
        for (MeetingAttendee ea : existing) {
            if (!incomingEmails.contains(ea.getEmail())) {
                // Remove attendee-derived Contact association only if no other remaining attendee links to this Contact
                if (ea.isCrmContact() && ea.getContact() != null) {
                    UUID contactId = ea.getContact().getId();
                    boolean anotherAttendeeHasSameContact = existing.stream()
                            .filter(other -> !other.getId().equals(ea.getId()))
                            .filter(other -> incomingEmails.contains(other.getEmail()))
                            .anyMatch(other -> other.isCrmContact() && other.getContact() != null && other.getContact().getId().equals(contactId));
                    if (!anotherAttendeeHasSameContact) {
                        removeContactAssociation(activity.getId(), contactId);
                    }
                }
                attendeeRepository.delete(ea);
                log.debug("[MeetingService] Removed attendee {} from meeting {}", ea.getEmail(), meeting.getId());
            }
        }

        // Upsert incoming attendees
        for (CalendarSyncService.SyncedAttendee sa : syncedAttendees) {
            String normalizedEmail = MeetingContactMatcher.normalizeEmail(sa.email());
            if (normalizedEmail == null) continue;

            Optional<MeetingAttendee> existingOpt = attendeeRepository.findByMeetingIdAndEmail(meeting.getId(), normalizedEmail);
            if (existingOpt.isPresent()) {
                // Update RSVP status and display name if available
                MeetingAttendee ea = existingOpt.get();
                ea.setResponseStatus(parseResponseStatus(sa.responseStatus()));
                if (sa.isOrganizer()) {
                    ea.setOrganizer(true);
                }
                if (sa.displayName() != null && !sa.displayName().isBlank() && (ea.getDisplayName() == null || ea.getDisplayName().isBlank())) {
                    ea.setDisplayName(sa.displayName());
                }
                // If previously external unknown, re-resolve to see if Contact/User was added since
                if (ea.isUnknownExternal()) {
                    AttendeeResolution res = contactMatcher.resolve(sa.email(), sa.displayName());
                    if (res.isCrmContact() && res.contact() != null) {
                        ea.setContact(res.contact());
                        saveAssociation(activity.getId(), ObjectType.CONTACT, res.contact().getId());
                        if (res.contact().getCompany() != null) {
                            saveAssociation(activity.getId(), ObjectType.COMPANY, res.contact().getCompany().getId());
                        }
                    } else if (res.isCrmUser() && res.crmUser() != null) {
                        ea.setCrmUser(res.crmUser());
                    }
                }
                attendeeRepository.save(ea);
            } else {
                // New attendee
                AttendeeResolution resolution = contactMatcher.resolve(sa.email(), sa.displayName());
                if (!resolution.isInvalid()) {
                    boolean isOrg = sa.isOrganizer() || (meeting.getOrganizerEmail() != null
                            && normalizedEmail.equals(MeetingContactMatcher.normalizeEmail(meeting.getOrganizerEmail())));
                    saveSingleAttendee(meeting, resolution, AttendeeType.REQUIRED, isOrg, activity);
                }
            }
        }

        // Ensure meeting organizer is flagged as organizer if present in attendee list
        if (meeting.getOrganizerEmail() != null) {
            String orgEmail = MeetingContactMatcher.normalizeEmail(meeting.getOrganizerEmail());
            attendeeRepository.findByMeetingIdAndEmail(meeting.getId(), orgEmail).ifPresent(ea -> {
                if (!ea.isOrganizer()) {
                    ea.setOrganizer(true);
                    attendeeRepository.save(ea);
                }
            });
        }
    }

    private void saveSingleAttendee(Meeting meeting, AttendeeResolution resolution,
                                     AttendeeType type, boolean isOrganizer, Activity activity) {
        String normEmail = resolution.normalizedEmail();
        Optional<MeetingAttendee> existingOpt = attendeeRepository.findByMeetingIdAndEmail(meeting.getId(), normEmail);
        if (existingOpt.isPresent()) {
            MeetingAttendee ea = existingOpt.get();
            if (isOrganizer) ea.setOrganizer(true);
            if (resolution.displayName() != null && !resolution.displayName().isBlank()
                    && (ea.getDisplayName() == null || ea.getDisplayName().isBlank())) {
                ea.setDisplayName(resolution.displayName());
            }
            if (resolution.isCrmUser() && ea.getCrmUser() == null) {
                ea.setCrmUser(resolution.crmUser());
            } else if (resolution.isCrmContact()) {
                if (ea.getContact() == null) ea.setContact(resolution.contact());
                saveAssociation(activity.getId(), ObjectType.CONTACT, resolution.contact().getId());
                if (resolution.contact().getCompany() != null) {
                    saveAssociation(activity.getId(), ObjectType.COMPANY, resolution.contact().getCompany().getId());
                }
            }
            attendeeRepository.save(ea);
            return;
        }

        MeetingAttendee.MeetingAttendeeBuilder builder = MeetingAttendee.builder()
                .meeting(meeting)
                .email(normEmail)
                .displayName(resolution.displayName())
                .attendeeType(type != null ? type : AttendeeType.REQUIRED)
                .organizer(isOrganizer);

        if (resolution.isCrmUser()) {
            // Internal CRM User — link crm_user_id; DO NOT create Contact or Association
            builder.crmUser(resolution.crmUser());
        } else if (resolution.isCrmContact()) {
            // CRM Contact — link contact_id AND create automatic Association
            builder.contact(resolution.contact());
            saveAssociation(activity.getId(), ObjectType.CONTACT, resolution.contact().getId());
            if (resolution.contact().getCompany() != null) {
                saveAssociation(activity.getId(), ObjectType.COMPANY, resolution.contact().getCompany().getId());
            }
        }
        // EXTERNAL: both remain null — listed in extension for optional add

        attendeeRepository.save(builder.build());
    }

    // ─── Association helpers ──────────────────────────────────────────────────

    private void saveAssociation(UUID activityId, ObjectType targetType, UUID targetId) {
        if (activityId == null || targetType == null || targetId == null) return;
        String assocType = "ACTIVITY_TO_" + targetType.name();
        boolean exists = associationRepository.existsByFromObjectTypeAndFromRecordIdAndToObjectTypeAndToRecordId(
                ObjectType.ACTIVITY, activityId, targetType, targetId);
        if (!exists) {
            try {
                associationRepository.save(Association.builder()
                        .fromObjectType(ObjectType.ACTIVITY)
                        .fromRecordId(activityId)
                        .toObjectType(targetType)
                        .toRecordId(targetId)
                        .associationType(assocType)
                        .build());
            } catch (DataIntegrityViolationException e) {
                log.debug("[MeetingService] Association already exists (concurrent insert): activityId={} targetType={} targetId={}",
                        activityId, targetType, targetId);
            }
        }
    }

    private void removeContactAssociation(UUID activityId, UUID contactId) {
        if (activityId == null || contactId == null) return;
        associationRepository.deleteByFromObjectTypeAndFromRecordIdAndToObjectTypeAndToRecordId(
                ObjectType.ACTIVITY, activityId, ObjectType.CONTACT, contactId);
    }

    // ─── Domain and Company helpers ──────────────────────────────────────────

    private static final Set<String> GENERIC_DOMAINS = Set.of(
            "gmail.com", "googlemail.com", "yahoo.com", "ymail.com",
            "hotmail.com", "outlook.com", "live.com", "msn.com",
            "icloud.com", "me.com", "mac.com", "aol.com", "zoho.com", "protonmail.com"
    );

    private boolean isGenericEmailDomain(String domain) {
        if (domain == null) return true;
        return GENERIC_DOMAINS.contains(domain.trim().toLowerCase(Locale.ROOT));
    }

    private String capitalizeDomain(String domain) {
        if (domain == null || domain.isBlank()) return "Unknown Company";
        String name = domain.contains(".") ? domain.substring(0, domain.indexOf('.')) : domain;
        if (name.isEmpty()) return "Unknown Company";
        return Character.toUpperCase(name.charAt(0)) + name.substring(1);
    }

    // ─── Response builder ─────────────────────────────────────────────────────

    public MeetingResponse buildResponse(Meeting meeting, User currentUser) {
        MeetingResponse response = buildResponse(meeting);
        if (currentUser != null) {
            response.setHost(isMeetingHost(meeting, currentUser));
        }
        return response;
    }

    public boolean isMeetingHost(Meeting meeting, User user) {
        if (meeting == null || user == null) return false;

        if (meeting.getOrganizerEmail() != null && user.getEmail() != null
                && meeting.getOrganizerEmail().trim().equalsIgnoreCase(user.getEmail().trim())) {
            return true;
        }

        if (meeting.getActivity() != null && meeting.getActivity().getCreatedBy() != null) {
            User creator = meeting.getActivity().getCreatedBy();
            if (user.getId() != null && user.getId().equals(creator.getId())) {
                return true;
            }
            if (creator.getEmail() != null && user.getEmail() != null
                    && creator.getEmail().trim().equalsIgnoreCase(user.getEmail().trim())) {
                return true;
            }
        }

        return false;
    }

    public MeetingResponse buildResponse(Meeting meeting) {
        List<MeetingAttendee> allAttendees = attendeeRepository.findByMeetingId(meeting.getId());

        List<MeetingResponse.AttendeeDto> contactAttendees = allAttendees.stream()
                .filter(MeetingAttendee::isCrmContact)
                .map(MeetingResponse::toAttendeeDto)
                .collect(Collectors.toList());

        List<MeetingResponse.AttendeeDto> userAttendees = allAttendees.stream()
                .filter(MeetingAttendee::isCrmUser)
                .map(MeetingResponse::toAttendeeDto)
                .collect(Collectors.toList());

        List<MeetingResponse.AttendeeDto> unknownAttendees = allAttendees.stream()
                .filter(MeetingAttendee::isUnknownExternal)
                .map(MeetingResponse::toAttendeeDto)
                .collect(Collectors.toList());

        return MeetingResponse.builder()
                .id(meeting.getId())
                .activityId(meeting.getActivity() != null ? meeting.getActivity().getId() : null)
                .googleEventId(meeting.getGoogleEventId())
                .googleCalendarId(meeting.getGoogleCalendarId())
                .icalUid(meeting.getIcalUid())
                .organizerEmail(meeting.getOrganizerEmail())
                .title(meeting.getTitle())
                .description(meeting.getDescription())
                .startTime(meeting.getStartTime())
                .endTime(meeting.getEndTime())
                .timeZone(meeting.getTimeZone())
                .location(meeting.getLocation())
                .locationType(meeting.getLocationType() != null ? meeting.getLocationType().name() : null)
                .googleMeetUrl(meeting.getGoogleMeetUrl())
                .status(meeting.getStatus() != null ? meeting.getStatus().name() : null)
                .outcome(meeting.getOutcome() != null ? meeting.getOutcome().name() : null)
                .allDay(meeting.isAllDay())
                .recurrenceRule(meeting.getRecurrenceRule())
                .source(meeting.getSource() != null ? meeting.getSource().name() : null)
                .crmContactAttendees(contactAttendees)
                .crmUserAttendees(userAttendees)
                .unknownAttendees(unknownAttendees)
                .createdAt(meeting.getCreatedAt())
                .updatedAt(meeting.getUpdatedAt())
                .build();
    }

    // ─── Parsing helpers ──────────────────────────────────────────────────────

    private MeetingLocationType parseMeetingLocationType(String s) {
        if (s == null) return MeetingLocationType.PHYSICAL;
        try { return MeetingLocationType.valueOf(s.toUpperCase()); }
        catch (IllegalArgumentException e) { return MeetingLocationType.PHYSICAL; }
    }

    private MeetingStatus parseMeetingStatus(String s) {
        if (s == null) return MeetingStatus.CONFIRMED;
        return switch (s.toUpperCase()) {
            case "CANCELLED" -> MeetingStatus.CANCELLED;
            case "TENTATIVE" -> MeetingStatus.TENTATIVE;
            default          -> MeetingStatus.CONFIRMED;
        };
    }

    private ResponseStatus parseResponseStatus(String s) {
        if (s == null) return ResponseStatus.NEEDS_ACTION;
        try { return ResponseStatus.valueOf(s.toUpperCase()); }
        catch (IllegalArgumentException e) { return ResponseStatus.NEEDS_ACTION; }
    }

    private java.time.LocalDateTime toLocalDateTime(Instant instant) {
        return java.time.LocalDateTime.ofInstant(instant, java.time.ZoneOffset.UTC);
    }

    private String resolveAccessToken(User user) {
        if (user == null) return null;
        return oauthTokenRepository.findByUserId(user.getId())
                .map(UserOAuthToken::getAccessToken)
                .orElse(null);
    }

    private void persistOAuthToken(User user, String accessToken) {
        try {
            var existing = oauthTokenRepository.findByUserId(user.getId());
            var token = existing.orElse(UserOAuthToken.builder().user(user).build());
            token.setAccessToken(accessToken);
            token.setTokenExpiry(Instant.now().plusSeconds(3500).atZone(java.time.ZoneOffset.UTC).toLocalDateTime());
            oauthTokenRepository.save(token);
        } catch (Exception e) {
            log.warn("[MeetingService] Failed to persist OAuth token for user {}: {}", user.getId(), e.getMessage());
        }
    }
}

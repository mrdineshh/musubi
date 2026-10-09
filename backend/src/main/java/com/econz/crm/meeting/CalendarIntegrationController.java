package com.econz.crm.meeting;

import com.econz.crm.auth.CurrentUser;
import com.econz.crm.common.exception.UnauthorizedException;
import com.econz.crm.common.response.ApiResponse;
import com.econz.crm.email.UserOAuthToken;
import com.econz.crm.email.UserOAuthTokenRepository;
import com.econz.crm.user.User;
import lombok.*;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * REST API for Google Calendar integration management.
 *
 * Endpoints:
 *   POST   /api/v1/integrations/google/calendar/connect     Connect Google Calendar (uses stored OAuth token or supplied token).
 *   DELETE /api/v1/integrations/google/calendar/disconnect  Disconnect Google Calendar.
 *   GET    /api/v1/integrations/google/calendar/status      Get integration status.
 *   POST   /api/v1/integrations/google/calendar/sync        Trigger manual sync.
 */
@RestController
@RequestMapping("/api/v1/integrations/google/calendar")
@RequiredArgsConstructor
@Slf4j
public class CalendarIntegrationController {

    private final GoogleCalendarIntegrationStateRepository integrationStateRepository;
    private final GoogleCalendarWatchStateRepository watchStateRepository;
    private final CalendarSyncJobRepository syncJobRepository;
    private final CalendarSyncService calendarSyncService;
    private final CalendarAutoSetupService calendarAutoSetupService;
    private final UserOAuthTokenRepository userOAuthTokenRepository;
    private final MeetingRepository meetingRepository;
    private final MeetingAttendeeRepository meetingAttendeeRepository;
    private final MeetingService meetingService;
    private final MeetingContactMatcher contactMatcher;

    // ─── Connect ──────────────────────────────────────────────────────────────

    /**
     * Connect the current user's Google Calendar to Econz CRM.
     * If googleAccessToken is not provided in the request body, resolves the stored
     * token from user_oauth_tokens (saved during Google sign-in or Gmail auto-sync).
     */
    @PostMapping("/connect")
    public ResponseEntity<ApiResponse<CalendarStatusResponse>> connect(
            @RequestBody(required = false) ConnectRequest req,
            @CurrentUser User user) {

        String accessToken = (req != null && req.getGoogleAccessToken() != null && !req.getGoogleAccessToken().isBlank())
                ? req.getGoogleAccessToken()
                : userOAuthTokenRepository.findByUserId(user.getId())
                        .map(UserOAuthToken::getAccessToken)
                        .orElse(null);

        if (accessToken == null || accessToken.isBlank()) {
            throw new UnauthorizedException("No Google OAuth access token found for user. Please sign in with Google.");
        }

        calendarSyncService.storeToken(user, accessToken);
        calendarAutoSetupService.autoSetupCalendar(user, accessToken);

        GoogleCalendarIntegrationState state = integrationStateRepository.findByUserId(user.getId())
                .orElseGet(() -> {
                    Instant now = Instant.now();
                    return GoogleCalendarIntegrationState.builder()
                        .user(user)
                        .calendarEmail(user.getEmail())
                        .calendarId("primary")
                        .integrationStatus(CalendarIntegrationStatus.CONNECTED)
                        .trackingStartedAt(now)
                        .connectedAt(now)
                        .build();
                });

        log.info("[CalendarIntegrationController] Calendar connected/verified for user={}", user.getId());
        return ResponseEntity.ok(ApiResponse.of(buildStatusResponse(state)));
    }

    // ─── Disconnect ───────────────────────────────────────────────────────────

    @DeleteMapping("/disconnect")
    public ResponseEntity<ApiResponse<Map<String, String>>> disconnect(@CurrentUser User user) {
        integrationStateRepository.findByUserId(user.getId()).ifPresent(state -> {
            state.setIntegrationStatus(CalendarIntegrationStatus.DISCONNECTED);
            integrationStateRepository.save(state);
        });

        // Stop the watch channel
        watchStateRepository.findByUserId(user.getId()).ifPresent(watch -> {
            watch.setWatchActive(false);
            watch.setWatchStatus(WatchStatus.STOPPED);
            watchStateRepository.save(watch);
        });

        log.info("[CalendarIntegrationController] Calendar disconnected for user={}", user.getId());
        return ResponseEntity.ok(ApiResponse.of(Map.of("status", "DISCONNECTED")));
    }

    // ─── Status ───────────────────────────────────────────────────────────────

    @GetMapping({"/status", "/sync/status"})
    public ResponseEntity<ApiResponse<CalendarStatusResponse>> getStatus(@CurrentUser User user) {
        GoogleCalendarIntegrationState state = integrationStateRepository.findByUserId(user.getId())
                .orElse(null);
        if (state == null) {
            return ResponseEntity.ok(ApiResponse.of(CalendarStatusResponse.notConnected()));
        }
        return ResponseEntity.ok(ApiResponse.of(buildStatusResponse(state)));
    }

    // ─── Sync triggers ────────────────────────────────────────────────────────

    /**
     * Trigger manual / incremental synchronization.
     */
    @PostMapping({"/sync", "/sync/incremental"})
    public ResponseEntity<ApiResponse<Map<String, Object>>> triggerSync(
            @RequestHeader(value = "Google-Access-Token", required = false) String googleToken,
            @CurrentUser User user) {
        if (googleToken != null && !googleToken.isBlank()) {
            calendarSyncService.storeToken(user, googleToken);
        }
        CalendarSyncService.SyncOutcome outcome = calendarSyncService.syncForUser(user, CalendarSyncTriggerType.MANUAL);
        return ResponseEntity.ok(ApiResponse.of(buildSyncOutcomeMap(outcome)));
    }

    /**
     * Trigger initial / full synchronization.
     */
    @PostMapping("/sync/initial")
    public ResponseEntity<ApiResponse<Map<String, Object>>> triggerInitialSync(
            @RequestHeader(value = "Google-Access-Token", required = false) String googleToken,
            @CurrentUser User user) {
        if (googleToken != null && !googleToken.isBlank()) {
            calendarSyncService.storeToken(user, googleToken);
        }
        CalendarSyncService.SyncOutcome outcome = calendarSyncService.initialSync(user);
        return ResponseEntity.ok(ApiResponse.of(buildSyncOutcomeMap(outcome)));
    }

    // ─── Sync Job History ─────────────────────────────────────────────────────

    /**
     * Query operational sync job history for the current user.
     */
    @GetMapping({"/jobs", "/sync/jobs"})
    public ResponseEntity<ApiResponse<List<SyncJobSummary>>> getSyncJobs(
            @RequestParam(defaultValue = "10") int limit,
            @CurrentUser User user) {
        List<CalendarSyncJob> jobs = calendarSyncService.getRecentJobs(user, limit);
        List<SyncJobSummary> jobSummaries = jobs.stream()
                .map(this::toJobSummary)
                .toList();
        return ResponseEntity.ok(ApiResponse.of(jobSummaries));
    }

    private Map<String, Object> buildSyncOutcomeMap(CalendarSyncService.SyncOutcome outcome) {
        Map<String, Object> body = new java.util.LinkedHashMap<>();
        body.put("status", outcome.ok() ? "ok" : "error");
        body.put("processed", outcome.processed());
        body.put("error", outcome.error());
        body.put("authExpired", !outcome.ok() && outcome.error() != null && outcome.error().contains("Re-authorize"));
        return body;
    }

    // ─── Direct Event Upsert / Log (Chrome Extension & Direct Sync) ───────────

    /**
     * Directly logs or syncs a Google Calendar event into Econz CRM.
     * Used by the Chrome Extension to immediately record created/opened meetings,
     * match/associate CRM contacts and companies, and link attendees without
     * depending on background Google OAuth tokens.
     */
    @PostMapping({"/upsert-event", "/log-event"})
    public ResponseEntity<ApiResponse<CalendarEventContextResponse>> upsertEvent(
            @RequestBody UpsertCalendarEventRequest req,
            @RequestHeader(value = "Google-Access-Token", required = false) String googleToken,
            @CurrentUser User user) {

        if (googleToken != null && !googleToken.isBlank()) {
            calendarSyncService.storeToken(user, googleToken);
        }

        // Determine event ID — use client ID or generate draft ID
        String eventId = (req != null && req.getEventId() != null && !req.getEventId().isBlank())
                ? req.getEventId().trim()
                : "gcal_draft_" + java.util.UUID.randomUUID();

        String calendarId = (req != null && req.getCalendarId() != null && !req.getCalendarId().isBlank())
                ? req.getCalendarId().trim() : "primary";

        String organizerEmail = (req != null && req.getOrganizerEmail() != null && !req.getOrganizerEmail().isBlank())
                ? req.getOrganizerEmail().trim() : user.getEmail();

        String title = (req != null && req.getTitle() != null && !req.getTitle().isBlank())
                ? req.getTitle().trim() : "Meeting";

        Instant startTime = parseInstant(req != null ? req.getStartTime() : null);
        Instant endTime = parseInstant(req != null ? req.getEndTime() : null);
        if (startTime == null) {
            startTime = Instant.now();
        }
        if (endTime == null || endTime.isBefore(startTime)) {
            endTime = startTime.plus(1, java.time.temporal.ChronoUnit.HOURS);
        }

        // Build synced attendees
        List<CalendarSyncService.SyncedAttendee> syncedAttendees = new ArrayList<>();
        Set<String> seenEmails = new HashSet<>();

        if (organizerEmail != null && !organizerEmail.isBlank()) {
            String norm = MeetingContactMatcher.normalizeEmail(organizerEmail);
            if (norm != null) {
                syncedAttendees.add(new CalendarSyncService.SyncedAttendee(
                        norm,
                        req != null ? req.getOrganizerName() : null,
                        "accepted",
                        true
                ));
                seenEmails.add(norm);
            }
        }

        if (req != null && req.getAttendees() != null) {
            for (UpsertAttendeeDto att : req.getAttendees()) {
                if (att.getEmail() == null || att.getEmail().isBlank()) continue;
                String norm = MeetingContactMatcher.normalizeEmail(att.getEmail());
                if (norm == null || !seenEmails.add(norm)) continue;

                boolean isOrg = norm.equalsIgnoreCase(MeetingContactMatcher.normalizeEmail(organizerEmail));
                syncedAttendees.add(new CalendarSyncService.SyncedAttendee(
                        norm,
                        att.getDisplayName(),
                        att.getResponseStatus() != null ? att.getResponseStatus() : "needsAction",
                        isOrg
                ));
            }
        }

        // Build SyncedEvent record
        CalendarSyncService.SyncedEvent syncedEvent = new CalendarSyncService.SyncedEvent(
                eventId,
                calendarId,
                req != null ? req.getIcalUid() : null,
                organizerEmail,
                title,
                req != null ? req.getDescription() : null,
                startTime,
                endTime,
                req != null && req.getTimeZone() != null ? req.getTimeZone() : "UTC",
                req != null ? req.getLocation() : null,
                req != null ? req.getMeetUrl() : null,
                req != null && req.getStatus() != null ? req.getStatus() : "confirmed",
                syncedAttendees
        );

        Meeting savedMeeting = meetingService.upsertFromCalendarSync(syncedEvent, user);
        log.info("[CalendarIntegrationController] Event manually logged/upserted: meetingId={}, eventId={}, title={}",
                savedMeeting.getId(), eventId, title);

        // Return the full updated context response
        return getEventContext(
                eventId,
                title,
                calendarId,
                organizerEmail,
                syncedAttendees.stream().map(CalendarSyncService.SyncedAttendee::email).toList(),
                user
        );
    }

    private Instant parseInstant(String val) {
        if (val == null || val.isBlank()) return null;
        try {
            return Instant.parse(val.trim());
        } catch (Exception e1) {
            try {
                long epoch = Long.parseLong(val.trim());
                return Instant.ofEpochMilli(epoch);
            } catch (Exception e2) {
                try {
                    return java.time.OffsetDateTime.parse(val.trim()).toInstant();
                } catch (Exception e3) {
                    try {
                        return java.time.LocalDateTime.parse(val.trim())
                                .atZone(java.time.ZoneId.systemDefault()).toInstant();
                    } catch (Exception e4) {
                        return null;
                    }
                }
            }
        }
    }

    // ─── Context Lookup for Chrome Extension ──────────────────────────────────

    /**
     * Resolves context for an opened event in Google Calendar:
     * - Returns the linked Meeting if already tracked in CRM.
     * - Resolves attendee emails against CRM Contacts and CRM Users.
     * - Highlights unknown external attendees with "+ Add as Contact" opportunity.
     * - Automatically excludes CRM Users from external attendee recommendations.
     */
    @GetMapping("/context")
    public ResponseEntity<ApiResponse<CalendarEventContextResponse>> getEventContext(
            @RequestParam(required = false) String eventId,
            @RequestParam(required = false) String title,
            @RequestParam(required = false, defaultValue = "primary") String calendarId,
            @RequestParam(required = false) String organizerEmail,
            @RequestParam(required = false) List<String> attendeeEmails,
            @CurrentUser User user) {

        Meeting meeting = null;
        if (eventId != null && !eventId.isBlank()) {
            meeting = meetingRepository.findByGoogleCalendarIdAndGoogleEventId(calendarId, eventId)
                    .or(() -> meetingRepository.findByGoogleEventId(eventId))
                    .orElse(null);
        }

        String userEmail = MeetingContactMatcher.normalizeEmail(user.getEmail());
        String effOrganizerEmail = (meeting != null && meeting.getOrganizerEmail() != null)
                ? meeting.getOrganizerEmail()
                : (organizerEmail != null && !organizerEmail.isBlank() ? organizerEmail.trim() : null);
        String normOrganizerEmail = MeetingContactMatcher.normalizeEmail(effOrganizerEmail);

        // Participant check — user must be organizer or attendee
        boolean userIsOrganizer = (normOrganizerEmail != null && normOrganizerEmail.equalsIgnoreCase(userEmail));
        if (meeting != null && meeting.getActivity() != null) {
            if (meeting.getActivity().getCreatedBy() != null && user.getId().equals(meeting.getActivity().getCreatedBy().getId())) {
                userIsOrganizer = true;
            }
        }
        // If there is completely no organizer specified and no attendees list, and no tracked meeting,
        // treat as personal quick event on the user's own calendar
        if (effOrganizerEmail == null && (attendeeEmails == null || attendeeEmails.isEmpty()) && meeting == null) {
            userIsOrganizer = true;
        }
        boolean userIsAttendee = false;

        if (attendeeEmails != null) {
            for (String ae : attendeeEmails) {
                String norm = MeetingContactMatcher.normalizeEmail(ae);
                if (norm != null && norm.equalsIgnoreCase(userEmail)) {
                    userIsAttendee = true;
                    break;
                }
            }
        }

        if (meeting != null) {
            List<MeetingAttendee> attendees = meetingAttendeeRepository.findByMeetingId(meeting.getId());
            for (MeetingAttendee ma : attendees) {
                if (ma.getEmail() != null && MeetingContactMatcher.normalizeEmail(ma.getEmail()).equalsIgnoreCase(userEmail)) {
                    userIsAttendee = true;
                    break;
                }
                if (ma.getCrmUser() != null && user.getId().equals(ma.getCrmUser().getId())) {
                    userIsAttendee = true;
                    break;
                }
            }
        }

        // Strict participation enforcement: Non-participants cannot view CRM details or attendee actions
        if (!userIsOrganizer && !userIsAttendee) {
            log.debug("[CalendarIntegrationController] User {} is not a participant in calendar event (organizer={}, attendees={}) — withholding CRM context",
                    user.getEmail(), effOrganizerEmail, attendeeEmails);
            return ResponseEntity.ok(ApiResponse.of(CalendarEventContextResponse.builder()
                    .trackedInCrm(meeting != null)
                    .isParticipant(false)
                    .userEmail(user.getEmail())
                    .build()));
        }

        if (meeting != null) {
            meetingService.relinkUnknownAttendees(meeting);
        }
        com.econz.crm.meeting.dto.MeetingResponse meetingResponse = meeting != null ? meetingService.getById(meeting.getId(), user) : null;

        java.util.List<MatchedAttendeeDto> resolvedAttendees = new java.util.ArrayList<>();
        java.util.List<MatchedAttendeeDto> crmContactAttendees = new java.util.ArrayList<>();
        java.util.List<MatchedAttendeeDto> crmUserAttendees = new java.util.ArrayList<>();
        java.util.List<MatchedAttendeeDto> unknownAttendees = new java.util.ArrayList<>();
        java.util.Set<String> processedEmails = new java.util.HashSet<>();

        MatchedAttendeeDto organizerDto = null;
        if (effOrganizerEmail != null && !effOrganizerEmail.isBlank()) {
            var orgRes = contactMatcher.resolve(effOrganizerEmail, null);
            if (orgRes != null && orgRes.type() == MeetingContactMatcher.ResolutionType.CRM_CONTACT && orgRes.contact() != null) {
                var c = orgRes.contact();
                organizerDto = MatchedAttendeeDto.builder()
                        .email(effOrganizerEmail)
                        .displayName(c.getFirstName() + (c.getLastName() != null ? " " + c.getLastName() : ""))
                        .resolutionType("CRM_CONTACT")
                        .contactId(c.getId())
                        .companyName(c.getCompany() != null ? c.getCompany().getCompanyName() : null)
                        .jobTitle(c.getJobTitle())
                        .phone(c.getPhone() != null ? c.getPhone() : c.getMobilePhone())
                        .organizer(true)
                        .build();
            } else if (orgRes != null && orgRes.type() == MeetingContactMatcher.ResolutionType.CRM_USER && orgRes.crmUser() != null) {
                organizerDto = MatchedAttendeeDto.builder()
                        .email(effOrganizerEmail)
                        .displayName(orgRes.crmUser().getDisplayName())
                        .resolutionType("CRM_USER")
                        .userId(orgRes.crmUser().getId())
                        .organizer(true)
                        .build();
            } else {
                organizerDto = MatchedAttendeeDto.builder()
                        .email(effOrganizerEmail)
                        .displayName(effOrganizerEmail)
                        .resolutionType("EXTERNAL_UNKNOWN")
                        .organizer(true)
                        .build();
            }
        }

        // If meeting is tracked in CRM, include all its attendees first
        if (meetingResponse != null) {
            if (meetingResponse.getCrmContactAttendees() != null) {
                for (com.econz.crm.meeting.dto.MeetingResponse.AttendeeDto a : meetingResponse.getCrmContactAttendees()) {
                    if (a.getEmail() != null && processedEmails.add(a.getEmail().toLowerCase())) {
                        String name = a.getContactName() != null && !a.getContactName().isBlank() ? a.getContactName() : a.getDisplayName();
                        MatchedAttendeeDto dto = MatchedAttendeeDto.builder()
                                .email(a.getEmail())
                                .displayName(name)
                                .resolutionType("CRM_CONTACT")
                                .contactId(a.getContactId())
                                .meetingAttendeeId(a.getId())
                                .companyName(a.getCompanyName())
                                .jobTitle(a.getJobTitle())
                                .phone(a.getPhone())
                                .organizer(a.getEmail().equalsIgnoreCase(effOrganizerEmail))
                                .build();
                        crmContactAttendees.add(dto);
                        resolvedAttendees.add(dto);
                    }
                }
            }
            if (meetingResponse.getCrmUserAttendees() != null) {
                for (com.econz.crm.meeting.dto.MeetingResponse.AttendeeDto a : meetingResponse.getCrmUserAttendees()) {
                    if (a.getEmail() != null && processedEmails.add(a.getEmail().toLowerCase())) {
                        String name = a.getCrmUserName() != null && !a.getCrmUserName().isBlank() ? a.getCrmUserName() : a.getDisplayName();
                        MatchedAttendeeDto dto = MatchedAttendeeDto.builder()
                                .email(a.getEmail())
                                .displayName(name)
                                .resolutionType("CRM_USER")
                                .userId(a.getCrmUserId())
                                .meetingAttendeeId(a.getId())
                                .organizer(a.getEmail().equalsIgnoreCase(effOrganizerEmail))
                                .build();
                        crmUserAttendees.add(dto);
                        resolvedAttendees.add(dto);
                    }
                }
            }
            if (meetingResponse.getUnknownAttendees() != null) {
                for (com.econz.crm.meeting.dto.MeetingResponse.AttendeeDto a : meetingResponse.getUnknownAttendees()) {
                    if (a.getEmail() != null && processedEmails.add(a.getEmail().toLowerCase())) {
                        MatchedAttendeeDto dto = MatchedAttendeeDto.builder()
                                .email(a.getEmail())
                                .displayName(MeetingContactMatcher.cleanDisplayName(a.getDisplayName()))
                                .resolutionType("EXTERNAL_UNKNOWN")
                                .meetingAttendeeId(a.getId())
                                .organizer(a.getEmail().equalsIgnoreCase(effOrganizerEmail))
                                .build();
                        unknownAttendees.add(dto);
                        resolvedAttendees.add(dto);
                    }
                }
            }
        }

        // Build a lookup map from email → MeetingAttendee for the tracked meeting.
        // This ensures DOM-resolved attendees get their meetingAttendeeId populated,
        // allowing the extension to call ADD_ATTENDEE_AS_CONTACT with a valid attendeeId.
        java.util.Map<String, MeetingAttendee> existingAttendeeByEmail = new java.util.HashMap<>();
        if (meeting != null) {
            meetingAttendeeRepository.findByMeetingId(meeting.getId()).forEach(ma -> {
                if (ma.getEmail() != null) {
                    existingAttendeeByEmail.put(ma.getEmail().toLowerCase(), ma);
                }
            });
        }

        // Also resolve any incoming attendee emails from Google Calendar DOM
        if (attendeeEmails != null) {
            for (String email : attendeeEmails) {
                if (email == null || email.isBlank()) continue;
                String normalized = MeetingContactMatcher.normalizeEmail(email);
                if (normalized == null || !processedEmails.add(normalized)) continue;

                // Look up existing MeetingAttendee record (gives us the attendeeId for linking)
                MeetingAttendee existingAttendee = existingAttendeeByEmail.get(normalized);

                var res = contactMatcher.resolve(email, null);
                boolean isOrg = email.equalsIgnoreCase(effOrganizerEmail);
                if (res != null && res.type() == MeetingContactMatcher.ResolutionType.CRM_CONTACT && res.contact() != null) {
                    var c = res.contact();
                    String cName = (c.getFirstName() + (c.getLastName() != null && !c.getLastName().isBlank() ? " " + c.getLastName() : "")).trim();
                    var dto = MatchedAttendeeDto.builder()
                            .email(email)
                            .displayName(cName)
                            .resolutionType("CRM_CONTACT")
                            .contactId(c.getId())
                            .companyName(c.getCompany() != null ? c.getCompany().getCompanyName() : null)
                            .jobTitle(c.getJobTitle())
                            .phone(c.getPhone() != null ? c.getPhone() : c.getMobilePhone())
                            .meetingAttendeeId(existingAttendee != null ? existingAttendee.getId() : null)
                            .organizer(isOrg)
                            .build();
                    crmContactAttendees.add(dto);
                    resolvedAttendees.add(dto);
                } else if (res != null && res.type() == MeetingContactMatcher.ResolutionType.CRM_USER && res.crmUser() != null) {
                    var dto = MatchedAttendeeDto.builder()
                            .email(email)
                            .displayName(res.crmUser().getDisplayName() != null && !res.crmUser().getDisplayName().isBlank() ? res.crmUser().getDisplayName() : res.crmUser().getEmail())
                            .resolutionType("CRM_USER")
                            .userId(res.crmUser().getId())
                            .meetingAttendeeId(existingAttendee != null ? existingAttendee.getId() : null)
                            .organizer(isOrg)
                            .build();
                    crmUserAttendees.add(dto);
                    resolvedAttendees.add(dto);
                } else if (res != null && res.type() == MeetingContactMatcher.ResolutionType.EXTERNAL_UNKNOWN) {
                    var dto = MatchedAttendeeDto.builder()
                            .email(email)
                            .displayName(existingAttendee != null ? MeetingContactMatcher.cleanDisplayName(existingAttendee.getDisplayName()) : null)
                            .resolutionType("EXTERNAL_UNKNOWN")
                            // meetingAttendeeId is critical — it lets the extension link the contact to the meeting
                            .meetingAttendeeId(existingAttendee != null ? existingAttendee.getId() : null)
                            .organizer(isOrg)
                            .build();
                    unknownAttendees.add(dto);
                    resolvedAttendees.add(dto);
                }
            }
        }

        return ResponseEntity.ok(ApiResponse.of(CalendarEventContextResponse.builder()
                .trackedInCrm(meeting != null)
                .isParticipant(true)
                .userEmail(user.getEmail())
                .meeting(meetingResponse)
                .organizer(organizerDto)
                .crmContactAttendees(crmContactAttendees)
                .crmUserAttendees(crmUserAttendees)
                .unknownAttendees(unknownAttendees)
                .attendees(resolvedAttendees)
                .build()));
    }

    // ─── Helper ───────────────────────────────────────────────────────────────

    private CalendarStatusResponse buildStatusResponse(GoogleCalendarIntegrationState state) {
        GoogleCalendarWatchState watchState = (state.getUser() != null)
                ? watchStateRepository.findByUserId(state.getUser().getId()).orElse(null)
                : null;

        CalendarSyncJob latestJob = (state.getUser() != null)
                ? syncJobRepository.findTopByUserIdOrderByStartedAtDesc(state.getUser().getId()).orElse(null)
                : null;

        String effectiveWatchStatus = "NOT_CONFIGURED";
        Instant watchExpiry = null;
        Instant lastNotifReceived = null;
        Instant lastNotifProcessed = null;

        if (watchState != null) {
            effectiveWatchStatus = watchState.determineEffectiveStatus(Instant.now()).name();
            watchExpiry = watchState.getWatchExpiry();
            lastNotifReceived = watchState.getLastNotificationReceivedAt();
            lastNotifProcessed = watchState.getLastNotificationProcessedAt();
        }

        SyncJobSummary jobSummary = toJobSummary(latestJob);

        return CalendarStatusResponse.builder()
                .connected(state.getIntegrationStatus() == CalendarIntegrationStatus.CONNECTED)
                .integrationStatus(state.getIntegrationStatus().name())
                .calendarEmail(state.getCalendarEmail())
                .trackingStartedAt(state.getTrackingStartedAt())
                .lastSuccessfulSync(state.getLastSuccessfulSync())
                .lastErrorMessage(state.getLastErrorMessage())
                .lastSyncStartedAt(state.getLastSyncStartedAt())
                .lastSyncCompletedAt(state.getLastSyncCompletedAt())
                .lastSyncErrorAt(state.getLastSyncErrorAt())
                .lastFullSyncAt(state.getLastFullSyncAt())
                .watchStatus(effectiveWatchStatus)
                .watchExpiry(watchExpiry)
                .lastNotificationReceivedAt(lastNotifReceived)
                .lastNotificationProcessedAt(lastNotifProcessed)
                .latestSyncJob(jobSummary)
                .build();
    }

    private SyncJobSummary toJobSummary(CalendarSyncJob job) {
        if (job == null) return null;
        return SyncJobSummary.builder()
                .id(job.getId())
                .triggerType(job.getTriggerType() != null ? job.getTriggerType().name() : null)
                .status(job.getStatus() != null ? job.getStatus().name() : null)
                .startedAt(job.getStartedAt())
                .completedAt(job.getCompletedAt())
                .eventsProcessed(job.getEventsProcessed())
                .eventsCreated(job.getEventsCreated())
                .eventsUpdated(job.getEventsUpdated())
                .eventsCancelled(job.getEventsCancelled())
                .retryCount(job.getRetryCount())
                .errorMessage(job.getErrorMessage())
                .build();
    }

    // ─── DTOs ─────────────────────────────────────────────────────────────────

    @Getter
    @Setter
    @NoArgsConstructor
    public static class ConnectRequest {
        private String googleAccessToken;
        private String calendarEmail;
        private String grantedScopes;
    }

    @Getter
    @Builder
    @AllArgsConstructor
    @NoArgsConstructor
    public static class CalendarStatusResponse {
        private boolean connected;
        private String integrationStatus;
        private String calendarEmail;
        private Instant trackingStartedAt;
        private Instant lastSuccessfulSync;
        private String lastErrorMessage;

        // Phase 2 additions:
        private Instant lastSyncStartedAt;
        private Instant lastSyncCompletedAt;
        private Instant lastSyncErrorAt;
        private Instant lastFullSyncAt;

        private String watchStatus;
        private Instant watchExpiry;
        private Instant lastNotificationReceivedAt;
        private Instant lastNotificationProcessedAt;

        private SyncJobSummary latestSyncJob;

        public static CalendarStatusResponse notConnected() {
            return CalendarStatusResponse.builder()
                    .connected(false)
                    .integrationStatus("NOT_CONNECTED")
                    .watchStatus("NOT_CONFIGURED")
                    .build();
        }
    }

    @Getter
    @Builder
    @AllArgsConstructor
    @NoArgsConstructor
    public static class SyncJobSummary {
        private java.util.UUID id;
        private String triggerType;
        private String status;
        private Instant startedAt;
        private Instant completedAt;
        private int eventsProcessed;
        private int eventsCreated;
        private int eventsUpdated;
        private int eventsCancelled;
        private int retryCount;
        private String errorMessage;
    }

    @Getter
    @Builder
    @AllArgsConstructor
    @NoArgsConstructor
    public static class CalendarEventContextResponse {
        private boolean trackedInCrm;
        private boolean isParticipant;
        private String userEmail;
        private com.econz.crm.meeting.dto.MeetingResponse meeting;
        private MatchedAttendeeDto organizer;
        private java.util.List<MatchedAttendeeDto> crmContactAttendees;
        private java.util.List<MatchedAttendeeDto> crmUserAttendees;
        private java.util.List<MatchedAttendeeDto> unknownAttendees;
        private java.util.List<MatchedAttendeeDto> attendees;
    }

    @Getter
    @Setter
    @Builder
    @AllArgsConstructor
    @NoArgsConstructor
    public static class MatchedAttendeeDto {
        private String email;
        private String displayName;
        private String resolutionType; // CRM_CONTACT, CRM_USER, EXTERNAL_UNKNOWN
        private java.util.UUID contactId;
        private java.util.UUID userId;
        private String jobTitle;
        private String companyName;
        private String phone;
        private boolean organizer;
        private java.util.UUID meetingAttendeeId;
    }

    @Getter
    @Setter
    @Builder
    @AllArgsConstructor
    @NoArgsConstructor
    public static class UpsertCalendarEventRequest {
        private String eventId;
        private String calendarId;
        private String icalUid;
        private String title;
        private String description;
        private String startTime;
        private String endTime;
        private String timeZone;
        private String location;
        private String meetUrl;
        private String status;
        private String organizerEmail;
        private String organizerName;
        private List<UpsertAttendeeDto> attendees;
    }

    @Getter
    @Setter
    @Builder
    @AllArgsConstructor
    @NoArgsConstructor
    public static class UpsertAttendeeDto {
        private String email;
        private String displayName;
        private String responseStatus;
        private Boolean organizer;
    }
}

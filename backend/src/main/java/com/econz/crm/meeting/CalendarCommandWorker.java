package com.econz.crm.meeting;

import com.econz.crm.googleauth.GoogleApiErrors;
import com.econz.crm.googleauth.GoogleReauthRequiredException;
import com.econz.crm.googleauth.GoogleTokenService;
import com.econz.crm.event.CrmEventEnvelope;
import com.econz.crm.user.User;
import com.econz.crm.user.UserRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * Worker component that executes outbound CRM → Google Calendar commands asynchronously.
 *
 * Consumes MEETING_CREATED, MEETING_UPDATED, and MEETING_CANCELLED domain events
 * from the transactional Outbox / Pub/Sub pipeline and propagates changes to Google Calendar.
 *
 * Key guarantees:
 *   1. Loop Prevention: Skips events where source == "GOOGLE_CALENDAR" (inbound sync events).
 *   2. Idempotency: Uses (googleCalendarId, googleEventId) and checks current Meeting state.
 *   3. Non-blocking: External Google API failures do not abort CRM DB transactions.
 *   4. Observability & Auth Handling: Handles 401/403 by setting REAUTH_REQUIRED on GoogleCalendarIntegrationState.
 */
@Component
@RequiredArgsConstructor
@Slf4j
public class CalendarCommandWorker {

    private final MeetingRepository meetingRepository;
    private final MeetingAttendeeRepository attendeeRepository;
    private final GoogleCalendarService googleCalendarService;
    private final GoogleCalendarIntegrationStateRepository integrationStateRepository;
    private final GoogleTokenService tokenService;
    private final UserRepository userRepository;

    /**
     * Entry point for processing meeting command envelopes from Pub/Sub / Outbox.
     */
    @Transactional
    public void processMeetingCommand(CrmEventEnvelope envelope) {
        if (envelope == null || envelope.getAggregateId() == null) {
            log.warn("[CalendarCommandWorker] Received null envelope or aggregateId — skipping");
            return;
        }

        Map<String, Object> payload = envelope.getPayload();
        String source = payload != null ? (String) payload.get("source") : null;

        // Loop Prevention: do NOT push Google-originated sync updates back to Google
        if ("GOOGLE_CALENDAR".equalsIgnoreCase(source)) {
            log.debug("[CalendarCommandWorker] Skipping Google-originated meeting event: eventId={} aggregateId={}",
                    envelope.getEventId(), envelope.getAggregateId());
            return;
        }

        // Double-push guard: the CRM action already pushed this change to Google (and the user was told so)
        if (payload != null && Boolean.TRUE.equals(payload.get("calendarPushed"))) {
            log.debug("[CalendarCommandWorker] Change already pushed to Google directly - skipping: aggregateId={}",
                    envelope.getAggregateId());
            return;
        }

        UUID meetingId = envelope.getAggregateId();
        String eventType = envelope.getEventType();
        log.info("[CalendarCommandWorker] Processing outbound calendar command: eventType={}, meetingId={}",
                eventType, meetingId);

        Meeting meeting = meetingRepository.findById(meetingId).orElse(null);
        if (meeting == null) {
            log.warn("[CalendarCommandWorker] Meeting {} not found in CRM — skipping command", meetingId);
            return;
        }

        // Determine the actor / owner user
        User owner = resolveOwner(meeting, envelope.getActorUserId());
        if (owner == null) {
            log.warn("[CalendarCommandWorker] Unable to resolve owner for meeting {} — skipping", meetingId);
            return;
        }

        String accessToken;
        try {
            accessToken = tokenService.getAccessToken(owner);
        } catch (GoogleReauthRequiredException e) {
            // Permanent until the user reconnects: surface it on the integration state instead of silently dropping the push.
            log.warn("[CalendarCommandWorker] Google connection for user {} needs renewing - Calendar push for meeting {} not sent",
                    owner.getEmail(), meetingId);
            markReauthRequired(owner, e.getMessage());
            return;
        }
        // GoogleTokenUnavailableException (temporary) propagates, so the event is retried.

        try {
            switch (eventType) {
                case "MEETING_CREATED" -> handleMeetingCreated(meeting, owner, accessToken);
                case "MEETING_UPDATED" -> handleMeetingUpdated(meeting, owner, accessToken);
                case "MEETING_CANCELLED" -> handleMeetingCancelled(meeting, owner, accessToken);
                default -> log.warn("[CalendarCommandWorker] Unhandled eventType: {}", eventType);
            }
        } catch (Exception ex) {
            boolean authProblem = isAuthError(ex);
            log.error("[CalendarCommandWorker] Failed to execute calendar command for meeting {} (authProblem={}): {}",
                    meetingId, authProblem, ex.getMessage(), ex);

            if (authProblem) {
                markReauthRequired(owner, ex.getMessage());
                // Permanent auth error — do not re-throw to avoid endless retry
                return;
            }

            // Transient error — rethrow to trigger Pub/Sub redelivery / Outbox retry
            throw new RuntimeException("Failed to push meeting change to Google Calendar", ex);
        }
    }

    private void handleMeetingCreated(Meeting meeting, User owner, String accessToken) throws Exception {
        if (meeting.getStatus() == MeetingStatus.CANCELLED || meeting.getDeletedAt() != null) {
            log.info("[CalendarCommandWorker] Meeting {} already cancelled/deleted — skipping create", meeting.getId());
            return;
        }

        // If Google event ID is already set (e.g. from immediate sync or earlier run), update instead of creating duplicate
        if (meeting.getGoogleEventId() != null && !meeting.getGoogleEventId().isBlank()) {
            log.info("[CalendarCommandWorker] Meeting {} already has googleEventId={} — delegating to update",
                    meeting.getId(), meeting.getGoogleEventId());
            handleMeetingUpdated(meeting, owner, accessToken);
            return;
        }

        List<String> attendeeEmails = attendeeRepository.findByMeetingId(meeting.getId())
                .stream()
                .map(MeetingAttendee::getEmail)
                .filter(email -> email != null && !email.isBlank())
                .collect(Collectors.toList());

        boolean addGoogleMeet = (meeting.getLocationType() == MeetingLocationType.GOOGLE_MEET);

        GoogleCalendarService.CalendarEventResult result = googleCalendarService.insertEvent(
                accessToken,
                meeting.getTitle(),
                meeting.getDescription(),
                meeting.getStartTime(),
                meeting.getEndTime(),
                meeting.getTimeZone(),
                meeting.getLocation(),
                addGoogleMeet,
                attendeeEmails
        );

        meeting.setGoogleEventId(result.eventId());
        meeting.setGoogleCalendarId(result.calendarId());
        if (result.meetUrl() != null) {
            meeting.setGoogleMeetUrl(result.meetUrl());
        }
        meetingRepository.save(meeting);

        log.info("[CalendarCommandWorker] Successfully created Google Calendar event: meetingId={}, googleEventId={}",
                meeting.getId(), result.eventId());
    }

    private void handleMeetingUpdated(Meeting meeting, User owner, String accessToken) throws Exception {
        if (meeting.getGoogleEventId() == null || meeting.getGoogleEventId().isBlank()) {
            log.info("[CalendarCommandWorker] Meeting {} has no googleEventId — creating new Calendar event", meeting.getId());
            handleMeetingCreated(meeting, owner, accessToken);
            return;
        }

        String calendarId = meeting.getGoogleCalendarId() != null ? meeting.getGoogleCalendarId() : "primary";

        List<String> attendeeEmails = attendeeRepository.findByMeetingId(meeting.getId())
                .stream()
                .map(MeetingAttendee::getEmail)
                .filter(email -> email != null && !email.isBlank())
                .collect(Collectors.toList());

        googleCalendarService.updateEvent(
                accessToken,
                calendarId,
                meeting.getGoogleEventId(),
                meeting.getTitle(),
                meeting.getDescription(),
                meeting.getStartTime(),
                meeting.getEndTime(),
                meeting.getTimeZone(),
                meeting.getLocation(),
                attendeeEmails
        );

        log.info("[CalendarCommandWorker] Successfully updated Google Calendar event: meetingId={}, googleEventId={}",
                meeting.getId(), meeting.getGoogleEventId());
    }

    private void handleMeetingCancelled(Meeting meeting, User owner, String accessToken) throws Exception {
        if (meeting.getGoogleEventId() == null || meeting.getGoogleEventId().isBlank()) {
            log.info("[CalendarCommandWorker] Meeting {} has no googleEventId — skipping Calendar cancellation", meeting.getId());
            return;
        }

        String calendarId = meeting.getGoogleCalendarId() != null ? meeting.getGoogleCalendarId() : "primary";

        googleCalendarService.cancelEvent(
                accessToken,
                calendarId,
                meeting.getGoogleEventId()
        );

        log.info("[CalendarCommandWorker] Successfully cancelled Google Calendar event: meetingId={}, googleEventId={}",
                meeting.getId(), meeting.getGoogleEventId());
    }

    private User resolveOwner(Meeting meeting, UUID actorId) {
        if (actorId != null) {
            User actor = userRepository.findById(actorId).orElse(null);
            if (actor != null) return actor;
        }
        if (meeting.getActivity() != null && meeting.getActivity().getCreatedBy() != null) {
            return meeting.getActivity().getCreatedBy();
        }
        return null;
    }

    private void markReauthRequired(User user, String errorMessage) {
        try {
            integrationStateRepository.findByUserId(user.getId()).ifPresent(state -> {
                state.setIntegrationStatus(CalendarIntegrationStatus.REAUTH_REQUIRED);
                state.setLastErrorMessage("Google session expired. Re-authorize Google to sync.");
                state.setLastSyncErrorAt(Instant.now());
                integrationStateRepository.save(state);
            });
        } catch (Exception e) {
            log.warn("[CalendarCommandWorker] Failed to mark REAUTH_REQUIRED for user {}: {}", user.getId(), e.getMessage());
        }
    }

    private boolean isAuthError(Throwable t) {
        return GoogleApiErrors.isAuthError(t);
    }
}

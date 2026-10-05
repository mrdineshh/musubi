package com.econz.crm.meeting;

import com.econz.crm.email.UserOAuthToken;
import com.econz.crm.email.UserOAuthTokenRepository;
import com.econz.crm.user.User;
import com.google.api.services.calendar.model.Event;
import com.google.api.services.calendar.model.EventAttendee;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

/**
 * Handles Calendar-to-CRM synchronization.
 *
 * Called by:
 *   - CalendarWebhookController (push notification trigger → async processing).
 *   - CalendarIntegrationController (manual sync trigger).
 *   - CalendarWatchRenewalScheduler (periodic safety sync).
 *
 * Flow:
 *   1. Fetch the user's stored OAuth token.
 *   2. Call GoogleCalendarService.listIncrementalEvents(syncToken).
 *   3. If 410 GONE → full sync, reset syncToken.
 *   4. For each changed event: upsert via MeetingService.upsertFromCalendarSync().
 *   5. Persist the new nextSyncToken.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class CalendarSyncService {

    private final GoogleCalendarService calendarService;
    private final MeetingService meetingService;
    private final GoogleCalendarIntegrationStateRepository integrationStateRepository;
    private final UserOAuthTokenRepository oauthTokenRepository;

    /** How many months of Calendar history to fetch on initial full sync. */
    private static final int INITIAL_SYNC_MONTHS = 3;

    /** Result of a sync attempt. error == null means success. */
    public record SyncOutcome(boolean ok, String error, int processed) {
        public static SyncOutcome failure(String error) { return new SyncOutcome(false, error, 0); }
    }

    /** How many months ahead of now to import events from Google Calendar. */
    private static final int SYNC_MONTHS_FORWARD = 12;

    /**
     * Persists a fresh Google access token supplied by the frontend/extension and
     * re-activates the integration if it was waiting for re-authentication.
     */
    @Transactional
    public void storeToken(User user, String accessToken) {
        if (user == null || accessToken == null || accessToken.isBlank()) return;
        UserOAuthToken token = oauthTokenRepository.findByUserId(user.getId())
                .orElse(UserOAuthToken.builder().user(user).build());
        token.setAccessToken(accessToken);
        token.setTokenExpiry(Instant.now().plusSeconds(3300)
                .atZone(java.time.ZoneOffset.UTC).toLocalDateTime());
        oauthTokenRepository.save(token);

        GoogleCalendarIntegrationState existingState = integrationStateRepository.findByUserId(user.getId()).orElse(null);
        if (existingState == null) {
            integrationStateRepository.save(GoogleCalendarIntegrationState.builder()
                    .user(user)
                    .calendarEmail(user.getEmail())
                    .calendarId("primary")
                    .integrationStatus(CalendarIntegrationStatus.CONNECTED)
                    .connectedAt(Instant.now())
                    .build());
        } else if (existingState.getIntegrationStatus() == CalendarIntegrationStatus.REAUTH_REQUIRED) {
            existingState.setIntegrationStatus(CalendarIntegrationStatus.CONNECTED);
            existingState.setLastErrorMessage(null);
            if (existingState.getConnectedAt() == null) existingState.setConnectedAt(Instant.now());
            integrationStateRepository.save(existingState);
        }
    }

    // ─── Triggered sync (from webhook or manual) ──────────────────────────────

    /**
     * Imports the user's Google Calendar window (past 3 months → next 12 months) into the CRM.
     *
     * Intentionally NOT @Transactional: every event is upserted in its own transaction
     * (MeetingService.upsertFromCalendarSync uses REQUIRES_NEW) so one bad event can never
     * roll back or abort the rest of the sync.
     */
    public SyncOutcome syncForUser(User user) {
        GoogleCalendarIntegrationState state = integrationStateRepository.findByUserId(user.getId())
                .orElse(null);
        if (state == null || state.getIntegrationStatus() == CalendarIntegrationStatus.DISCONNECTED) {
            log.debug("[CalendarSyncService] Skipping sync — no active integration for user {}", user.getId());
            return SyncOutcome.failure("Google Calendar is not connected for this user.");
        }

        String accessToken = getAccessToken(user);
        if (accessToken == null) {
            log.warn("[CalendarSyncService] No OAuth token for user {} — marking REAUTH_REQUIRED", user.getId());
            state.setIntegrationStatus(CalendarIntegrationStatus.REAUTH_REQUIRED);
            state.setLastErrorMessage("No Google token on file. Sign in with Google again.");
            integrationStateRepository.save(state);
            return SyncOutcome.failure("Google session missing. Re-authorize Google to sync.");
        }

        String calendarId = state.getCalendarId() != null ? state.getCalendarId() : "primary";

        try {
            List<Event> events = calendarService.listWindowEvents(
                    accessToken, calendarId, INITIAL_SYNC_MONTHS, SYNC_MONTHS_FORWARD);

            int processed = 0;
            int failed = 0;
            for (Event event : events) {
                try {
                    processEvent(event, calendarId, user);
                    processed++;
                } catch (Exception ex) {
                    failed++;
                    log.warn("[CalendarSyncService] Failed to process event {} for user {}: {}",
                            event.getId(), user.getId(), ex.getMessage());
                }
            }

            state.setLastSuccessfulSync(Instant.now());
            state.setLastErrorMessage(failed > 0 ? failed + " event(s) could not be processed" : null);
            state.setIntegrationStatus(CalendarIntegrationStatus.CONNECTED);
            integrationStateRepository.save(state);

            log.info("[CalendarSyncService] Sync complete for user {} — {} processed, {} failed",
                    user.getId(), processed, failed);
            return new SyncOutcome(true, null, processed);

        } catch (Exception e) {
            boolean authProblem = isAuthError(e);
            log.error("[CalendarSyncService] Sync failed for user {} (authProblem={}): {}",
                    user.getId(), authProblem, e.getMessage());
            if (authProblem) {
                state.setIntegrationStatus(CalendarIntegrationStatus.REAUTH_REQUIRED);
                state.setLastErrorMessage("Google session expired. Re-authorize Google to sync.");
            } else {
                state.setLastErrorMessage(e.getMessage());
            }
            integrationStateRepository.save(state);
            return SyncOutcome.failure(authProblem
                    ? "Google session expired. Re-authorize Google to sync."
                    : "Calendar sync failed: " + e.getMessage());
        }
    }

    private boolean isAuthError(Throwable t) {
        while (t != null) {
            if (t instanceof com.google.api.client.googleapis.json.GoogleJsonResponseException g) {
                int code = g.getStatusCode();
                if (code == 401 || code == 403) return true;
            }
            t = t.getCause();
        }
        return false;
    }

    // ─── Process a single Calendar event ─────────────────────────────────────

    private void processEvent(Event event, String calendarId, User owner) {
        // Skip cancelled/deleted events
        if ("cancelled".equalsIgnoreCase(event.getStatus())) {
            handleCancelledEvent(event, calendarId, owner);
            return;
        }

        // Skip events without a start time (e.g. all-day events with no attendees, focus time)
        if (event.getStart() == null) return;

        // Build SyncedEvent record from Google Calendar event
        SyncedEvent syncedEvent = mapToSyncedEvent(event, calendarId);
        meetingService.upsertFromCalendarSync(syncedEvent, owner);
    }

    private void handleCancelledEvent(Event event, String calendarId, User owner) {
        // Find existing CRM Meeting and mark CANCELLED
        meetingService.cancelFromCalendarSync(event.getId(), calendarId, owner);
    }

    // ─── Mapping: Google Calendar Event → SyncedEvent ────────────────────────

    private SyncedEvent mapToSyncedEvent(Event event, String calendarId) {
        Instant startTime = parseEventTime(event.getStart());
        Instant endTime = parseEventTime(event.getEnd());
        String timeZone = event.getStart() != null ? event.getStart().getTimeZone() : "UTC";

        String meetUrl = extractMeetUrl(event);
        String organizerEmail = event.getOrganizer() != null ? event.getOrganizer().getEmail() : null;
        String description = event.getDescription();
        String location = event.getLocation();

        List<SyncedAttendee> attendees = new ArrayList<>();
        if (event.getAttendees() != null) {
            for (EventAttendee a : event.getAttendees()) {
                attendees.add(new SyncedAttendee(
                        a.getEmail(),
                        a.getDisplayName(),
                        a.getResponseStatus(),
                        Boolean.TRUE.equals(a.getOrganizer())
                ));
            }
        }

        return new SyncedEvent(
                event.getId(),
                calendarId,
                event.getICalUID(),
                organizerEmail,
                event.getSummary() != null ? event.getSummary() : "(No Title)",
                description,
                startTime,
                endTime,
                timeZone != null ? timeZone : "UTC",
                location,
                meetUrl,
                event.getStatus(),
                attendees
        );
    }

    private Instant parseEventTime(com.google.api.services.calendar.model.EventDateTime edt) {
        if (edt == null) return null;
        if (edt.getDateTime() != null) return Instant.ofEpochMilli(edt.getDateTime().getValue());
        if (edt.getDate() != null) return Instant.ofEpochMilli(edt.getDate().getValue());
        return null;
    }

    private String extractMeetUrl(Event event) {
        if (event.getConferenceData() == null) return null;
        var entryPoints = event.getConferenceData().getEntryPoints();
        if (entryPoints == null) return null;
        return entryPoints.stream()
                .filter(e -> "video".equals(e.getEntryPointType()))
                .map(com.google.api.services.calendar.model.EntryPoint::getUri)
                .findFirst().orElse(null);
    }

    private String getAccessToken(User user) {
        return oauthTokenRepository.findByUserId(user.getId())
                .map(UserOAuthToken::getAccessToken)
                .orElse(null);
    }

    // ─── Data records passed to MeetingService ────────────────────────────────

    /**
     * Represents a single synced Google Calendar event, normalized for MeetingService.
     */
    public record SyncedEvent(
            String eventId,
            String calendarId,
            String icalUid,
            String organizerEmail,
            String title,
            String description,
            Instant startTime,
            Instant endTime,
            String timeZone,
            String location,
            String meetUrl,
            String status,
            List<SyncedAttendee> attendees
    ) {}

    /**
     * Represents a single attendee from a Google Calendar event.
     * Resolution (User / Contact / External) is performed by MeetingContactMatcher.
     */
    public record SyncedAttendee(
            String email,
            String displayName,
            String responseStatus,
            boolean isOrganizer
    ) {}
}

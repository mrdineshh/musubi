package com.econz.crm.meeting;

import com.econz.crm.googleauth.GoogleApiErrors;
import com.econz.crm.googleauth.GoogleReauthRequiredException;
import com.econz.crm.googleauth.GoogleTokenService;
import com.econz.crm.googleauth.GoogleTokenUnavailableException;
import com.econz.crm.user.User;
import com.google.api.services.calendar.model.Event;
import com.google.api.services.calendar.model.EventAttendee;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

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
    private final MeetingRepository meetingRepository;
    private final GoogleCalendarIntegrationStateRepository integrationStateRepository;
    private final CalendarSyncJobRepository syncJobRepository;
    private final GoogleTokenService tokenService;

    /** Map of per-user locks to avoid running duplicate syncs concurrently. */
    private final java.util.concurrent.ConcurrentHashMap<java.util.UUID, java.util.concurrent.locks.ReentrantLock> userSyncLocks =
            new java.util.concurrent.ConcurrentHashMap<>();

    /** Result of a sync attempt. error == null means success. */
    public record SyncOutcome(boolean ok, String error, int processed) {
        public static SyncOutcome success(int processed) { return new SyncOutcome(true, null, processed); }
        public static SyncOutcome failure(String error) { return new SyncOutcome(false, error, 0); }
    }

    /**
     * Records a browser-supplied Google access token (legacy fallback for users who have not completed the
     * server-side Google connection - it has no effect for connected users) and makes sure the
     * Calendar integration state exists / is re-activated.
     */
    @Transactional
    public void storeToken(User user, String accessToken) {
        if (user == null || accessToken == null || accessToken.isBlank()) return;
        tokenService.rememberClientToken(user, accessToken);

        GoogleCalendarIntegrationState existingState = integrationStateRepository.findByUserId(user.getId()).orElse(null);
        if (existingState == null) {
            Instant now = Instant.now();
            integrationStateRepository.save(GoogleCalendarIntegrationState.builder()
                    .user(user)
                    .calendarEmail(user.getEmail())
                    .calendarId("primary")
                    .integrationStatus(CalendarIntegrationStatus.CONNECTED)
                    .trackingStartedAt(now)
                    .connectedAt(now)
                    .build());
        } else if (existingState.getIntegrationStatus() == CalendarIntegrationStatus.REAUTH_REQUIRED) {
            existingState.setIntegrationStatus(CalendarIntegrationStatus.CONNECTED);
            existingState.setLastErrorMessage(null);
            if (existingState.getTrackingStartedAt() == null) {
                existingState.setTrackingStartedAt(existingState.getConnectedAt() != null ? existingState.getConnectedAt() : Instant.now());
            }
            if (existingState.getConnectedAt() == null) existingState.setConnectedAt(Instant.now());
            integrationStateRepository.save(existingState);
        }
    }

    // ─── Triggered sync methods ──────────────────────────────────────────────

    /**
     * Default sync entry point (MANUAL trigger). Performs incremental sync if syncToken is present,
     * or full sync if initial.
     */
    public SyncOutcome syncForUser(User user) {
        return syncForUser(user, CalendarSyncTriggerType.MANUAL);
    }

    /**
     * Triggers an explicit initial/full sync.
     */
    public SyncOutcome initialSync(User user) {
        return syncForUser(user, CalendarSyncTriggerType.INITIAL_SYNC);
    }

    /**
     * Triggers an incremental sync (or fallback if no token).
     */
    public SyncOutcome incrementalSync(User user) {
        return syncForUser(user, CalendarSyncTriggerType.INCREMENTAL);
    }

    /**
     * Returns recent sync jobs for a user for observability.
     */
    public List<CalendarSyncJob> getRecentJobs(User user, int limit) {
        if (user == null || user.getId() == null) return List.of();
        int effLimit = (limit <= 0 || limit > 50) ? 10 : limit;
        return syncJobRepository.findRecentJobsByUserId(user.getId(), org.springframework.data.domain.PageRequest.of(0, effLimit));
    }

    /**
     * Synchronizes Google Calendar for the given user.
     *
     * Intentionally NOT @Transactional at method level: every event is upserted in its own transaction
     * (MeetingService.upsertFromCalendarSync uses REQUIRES_NEW) so one bad event can never
     * roll back or abort the rest of the sync.
     */
    public SyncOutcome syncForUser(User user, CalendarSyncTriggerType triggerType) {
        if (user == null || user.getId() == null) {
            return SyncOutcome.failure("User is required for calendar sync.");
        }

        GoogleCalendarIntegrationState state = integrationStateRepository.findByUserId(user.getId())
                .orElse(null);
        if (state == null || state.getIntegrationStatus() == CalendarIntegrationStatus.DISCONNECTED) {
            log.debug("[CalendarSyncService] Skipping sync — no active integration for user {}", user.getId());
            return SyncOutcome.failure("Google Calendar is not connected for this user.");
        }

        java.util.concurrent.locks.ReentrantLock lock = userSyncLocks.computeIfAbsent(user.getId(), k -> new java.util.concurrent.locks.ReentrantLock());
        if (!lock.tryLock()) {
            log.info("[CalendarSyncService] Sync already in progress for user {}", user.getId());
            return SyncOutcome.failure("Calendar synchronization is already in progress for this user.");
        }

        try {
            return executeSync(user, state, triggerType != null ? triggerType : CalendarSyncTriggerType.MANUAL);
        } finally {
            lock.unlock();
        }
    }

    private SyncOutcome executeSync(User user, GoogleCalendarIntegrationState state, CalendarSyncTriggerType triggerType) {
        Instant startTime = Instant.now();
        state.setLastSyncStartedAt(startTime);

        // Ensure trackingStartedAt is initialized and never overwritten
        Instant trackingStartedAt = state.getTrackingStartedAt();
        if (trackingStartedAt == null) {
            trackingStartedAt = state.getConnectedAt() != null ? state.getConnectedAt() : startTime;
            state.setTrackingStartedAt(trackingStartedAt);
        }
        integrationStateRepository.save(state);

        String calendarId = state.getCalendarId() != null ? state.getCalendarId() : "primary";
        String authenticatedCalendarEmail = state.getCalendarEmail() != null ? state.getCalendarEmail() : user.getEmail();

        CalendarSyncJob job = CalendarSyncJob.builder()
                .user(user)
                .calendarId(calendarId)
                .triggerType(triggerType)
                .status(CalendarSyncJobStatus.RUNNING)
                .startedAt(startTime)
                .build();
        job = syncJobRepository.save(job);

        log.info("[CalendarSyncService] Sync started: userId={}, jobId={}, triggerType={}, calendarId={}, trackingStartedAt={}",
                user.getId(), job.getId(), job.getTriggerType(), calendarId, trackingStartedAt);

        String accessToken;
        try {
            accessToken = tokenService.getAccessToken(user);
        } catch (GoogleReauthRequiredException e) {
            log.warn("[CalendarSyncService] Google connection needs renewing for user {} - marking REAUTH_REQUIRED", user.getId());
            Instant now = Instant.now();
            state.setIntegrationStatus(CalendarIntegrationStatus.REAUTH_REQUIRED);
            state.setLastErrorMessage(e.getMessage());
            state.setLastSyncErrorAt(now);
            state.setLastSyncCompletedAt(now);
            integrationStateRepository.save(state);

            job.setStatus(CalendarSyncJobStatus.FAILED);
            job.setCompletedAt(now);
            job.setErrorMessage("Google connection needs to be renewed. Re-authorize Google to sync.");
            syncJobRepository.save(job);

            // "Re-authorize" marks this outcome as permanent for callers (no retry until the user reconnects).
            return SyncOutcome.failure("Google connection needs to be renewed. Re-authorize Google to sync.");
        } catch (GoogleTokenUnavailableException e) {
            // Temporary (Google unreachable): do NOT flag the user; the caller may retry.
            Instant now = Instant.now();
            job.setStatus(CalendarSyncJobStatus.FAILED);
            job.setCompletedAt(now);
            job.setErrorMessage("Google temporarily unavailable: " + e.getMessage());
            job.setRetryCount(job.getRetryCount() + 1);
            syncJobRepository.save(job);
            state.setLastSyncErrorAt(now);
            state.setLastSyncCompletedAt(now);
            integrationStateRepository.save(state);
            return SyncOutcome.failure("Calendar sync failed: Google temporarily unavailable");
        }

        try {
            boolean isInitialSync = (triggerType == CalendarSyncTriggerType.INITIAL_SYNC)
                    || state.getNextSyncToken() == null
                    || state.getNextSyncToken().isBlank()
                    || state.getLastFullSyncAt() == null;

            GoogleCalendarService.SyncResult syncResult;
            if (isInitialSync) {
                log.info("[CalendarSyncService] Performing initial/full sync for user={} with trackingStartedAt={}",
                        user.getId(), trackingStartedAt);
                syncResult = calendarService.listFullSync(accessToken, calendarId, trackingStartedAt);
            } else {
                log.info("[CalendarSyncService] Performing incremental sync for user={} with syncToken={}",
                        user.getId(), state.getNextSyncToken());
                syncResult = calendarService.listIncrementalEvents(accessToken, calendarId, state.getNextSyncToken());

                // Auto-recovery from 410 GONE / invalid sync token
                if (syncResult.fullSyncNeeded()) {
                    log.warn("[CalendarSyncService] Sync token invalidated (410 GONE) for user {}. Recovering with full sync using trackingStartedAt={}.",
                            user.getId(), trackingStartedAt);
                    state.setNextSyncToken(null);
                    integrationStateRepository.save(state);
                    job.setTriggerType(CalendarSyncTriggerType.RECOVERY);
                    // Crucial: preserve existing trackingStartedAt boundary during recovery
                    syncResult = calendarService.listFullSync(accessToken, calendarId, trackingStartedAt);
                }
            }

            List<Event> events = syncResult.events() != null ? syncResult.events() : List.of();
            int processed = 0;
            int created = 0;
            int updated = 0;
            int cancelled = 0;
            int failed = 0;

            for (Event event : events) {
                try {
                    if ("cancelled".equalsIgnoreCase(event.getStatus())) {
                        handleCancelledEvent(event, calendarId, user);
                        cancelled++;
                        processed++;
                    } else if (event.getStart() != null) {
                        // Requirement 2: Enforce participant filter (must be organizer or attendee)
                        if (!isUserParticipant(event, authenticatedCalendarEmail, user.getEmail())) {
                            log.debug("[CalendarSyncService] Skipping event id='{}' summary='{}' — user '{}' is not organizer or attendee",
                                    event.getId(), event.getSummary(), authenticatedCalendarEmail);
                            // If event was previously tracked in CRM for this user, mark cancelled
                            boolean trackedInCrm = meetingRepository.findByGoogleCalendarIdAndGoogleEventId(calendarId, event.getId()).isPresent()
                                    || meetingRepository.findByGoogleEventId(event.getId()).isPresent();
                            if (trackedInCrm) {
                                handleCancelledEvent(event, calendarId, user);
                                cancelled++;
                                processed++;
                            }
                            continue;
                        }

                        // Requirement 1: Enforce tracking start date boundary
                        // Events that occurred completely before trackingStartedAt must not be imported
                        if (isEventCompletelyBefore(event, trackingStartedAt)) {
                            log.debug("[CalendarSyncService] Skipping historical event id='{}' summary='{}' — occurred completely before trackingStartedAt ({})",
                                    event.getId(), event.getSummary(), trackingStartedAt);
                            continue;
                        }

                        boolean exists = meetingRepository.findByGoogleCalendarIdAndGoogleEventId(calendarId, event.getId()).isPresent()
                                || meetingRepository.findByGoogleEventId(event.getId()).isPresent();
                        SyncedEvent syncedEvent = mapToSyncedEvent(event, calendarId);
                        meetingService.upsertFromCalendarSync(syncedEvent, user);
                        if (exists) {
                            updated++;
                        } else {
                            created++;
                        }
                        processed++;
                    }
                } catch (Exception ex) {
                    failed++;
                    log.warn("[CalendarSyncService] Failed to process event {} for user {}: {}",
                            event.getId(), user.getId(), ex.getMessage());
                }
            }

            Instant now = Instant.now();
            job.setStatus(CalendarSyncJobStatus.COMPLETED);
            job.setCompletedAt(now);
            job.setEventsProcessed(processed);
            job.setEventsCreated(created);
            job.setEventsUpdated(updated);
            job.setEventsCancelled(cancelled);
            job.setErrorMessage(failed > 0 ? failed + " event(s) could not be processed" : null);
            syncJobRepository.save(job);

            state.setLastSuccessfulSync(now);
            state.setLastSyncCompletedAt(now);
            if (syncResult.nextSyncToken() != null && !syncResult.nextSyncToken().isBlank()) {
                state.setNextSyncToken(syncResult.nextSyncToken());
            }
            if (isInitialSync || state.getLastFullSyncAt() == null || job.getTriggerType() == CalendarSyncTriggerType.RECOVERY) {
                state.setLastFullSyncAt(now);
            }
            state.setLastErrorMessage(failed > 0 ? failed + " event(s) could not be processed" : null);
            state.setIntegrationStatus(CalendarIntegrationStatus.CONNECTED);
            integrationStateRepository.save(state);

            log.info("[CalendarSyncService] Sync complete: userId={}, jobId={}, processed={}, created={}, updated={}, cancelled={}, failed={}, hasNextSyncToken={}",
                    user.getId(), job.getId(), processed, created, updated, cancelled, failed, state.getNextSyncToken() != null);
            return SyncOutcome.success(processed);

        } catch (Exception e) {
            boolean authProblem = isAuthError(e);
            Instant now = Instant.now();
            log.error("[CalendarSyncService] Sync failed for user {} (jobId={}, authProblem={}): {}",
                    user.getId(), job.getId(), authProblem, e.getMessage());

            job.setStatus(CalendarSyncJobStatus.FAILED);
            job.setCompletedAt(now);
            job.setErrorMessage(e.getMessage());
            job.setRetryCount(job.getRetryCount() + 1);
            syncJobRepository.save(job);

            state.setLastSyncErrorAt(now);
            state.setLastSyncCompletedAt(now);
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
        return GoogleApiErrors.isAuthError(t);
    }

    // ─── Process cancelled Calendar event ───────────────────────────────────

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
        boolean organizerInAttendees = false;
        if (event.getAttendees() != null) {
            for (EventAttendee a : event.getAttendees()) {
                boolean isOrg = Boolean.TRUE.equals(a.getOrganizer())
                        || (organizerEmail != null && organizerEmail.equalsIgnoreCase(a.getEmail()));
                if (isOrg) {
                    organizerInAttendees = true;
                }
                attendees.add(new SyncedAttendee(
                        a.getEmail(),
                        a.getDisplayName(),
                        a.getResponseStatus(),
                        isOrg
                ));
            }
        }

        // If organizerEmail is present and not already in attendees, add organizer as an attendee
        if (organizerEmail != null && !organizerInAttendees) {
            String orgDisplayName = event.getOrganizer() != null ? event.getOrganizer().getDisplayName() : null;
            attendees.add(new SyncedAttendee(
                    organizerEmail,
                    orgDisplayName,
                    "accepted",
                    true
            ));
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

    /**
     * Determines if a Google Calendar event occurred completely before the user's tracking start boundary.
     * Events that ended before trackingStartedAt must not be imported into CRM.
     * For recurring event instances, event.getEnd()/getStart() reflects the instance occurrence time.
     */
    public static boolean isEventCompletelyBefore(Event event, Instant trackingStartedAt) {
        if (event == null || trackingStartedAt == null) {
            return false;
        }

        // If the event was created or updated after trackingStartedAt, do not drop it
        if (event.getCreated() != null && Instant.ofEpochMilli(event.getCreated().getValue()).isAfter(trackingStartedAt)) {
            return false;
        }
        if (event.getUpdated() != null && Instant.ofEpochMilli(event.getUpdated().getValue()).isAfter(trackingStartedAt)) {
            return false;
        }

        Instant endTime = parseEventTime(event.getEnd());
        if (endTime != null) {
            return endTime.isBefore(trackingStartedAt);
        }

        Instant startTime = parseEventTime(event.getStart());
        if (startTime != null) {
            return startTime.isBefore(trackingStartedAt);
        }

        return false;
    }

    public static boolean isUserParticipant(Event event, String authenticatedCalendarEmail) {
        return checkUserParticipant(event, authenticatedCalendarEmail != null ? List.of(authenticatedCalendarEmail) : List.of());
    }

    public static boolean isUserParticipant(Event event, String authenticatedCalendarEmail, String additionalEmail) {
        List<String> candidates = new ArrayList<>();
        if (authenticatedCalendarEmail != null && !authenticatedCalendarEmail.isBlank()) candidates.add(authenticatedCalendarEmail);
        if (additionalEmail != null && !additionalEmail.isBlank()) candidates.add(additionalEmail);
        return checkUserParticipant(event, candidates);
    }

    /**
     * Determines if the authenticated user is a legitimate participant in the Google Calendar event.
     * Rule: User must be either the event creator, organizer, OR listed in the attendees list,
     * or self=true on any of these. If attendees list is empty on the user's synced primary calendar
     * and no conflicting organizer, user is considered the participant.
     */
    private static boolean checkUserParticipant(Event event, List<String> candidateEmails) {
        if (event == null) {
            return false;
        }

        // Check if any creator/organizer/attendee has self=true
        if (event.getCreator() != null && Boolean.TRUE.equals(event.getCreator().getSelf())) {
            return true;
        }
        if (event.getOrganizer() != null && Boolean.TRUE.equals(event.getOrganizer().getSelf())) {
            return true;
        }
        if (event.getAttendees() != null) {
            for (EventAttendee attendee : event.getAttendees()) {
                if (Boolean.TRUE.equals(attendee.getSelf())) {
                    return true;
                }
            }
        }

        Set<String> normalizedCandidates = new HashSet<>();
        if (candidateEmails != null) {
            for (String email : candidateEmails) {
                String norm = MeetingContactMatcher.normalizeEmail(email);
                if (norm != null) {
                    normalizedCandidates.add(norm);
                }
            }
        }

        if (normalizedCandidates.isEmpty()) {
            return false;
        }

        // 1. Check if user is creator
        if (event.getCreator() != null) {
            String creatorEmail = MeetingContactMatcher.normalizeEmail(event.getCreator().getEmail());
            if (creatorEmail != null && normalizedCandidates.contains(creatorEmail)) {
                return true;
            }
        }

        // 2. Check if user is organizer
        if (event.getOrganizer() != null) {
            String orgEmail = MeetingContactMatcher.normalizeEmail(event.getOrganizer().getEmail());
            if (orgEmail != null && normalizedCandidates.contains(orgEmail)) {
                return true;
            }
        }

        // 3. Check if user is in attendees list
        if (event.getAttendees() != null && !event.getAttendees().isEmpty()) {
            for (EventAttendee attendee : event.getAttendees()) {
                String attEmail = MeetingContactMatcher.normalizeEmail(attendee.getEmail());
                if (attEmail != null && normalizedCandidates.contains(attEmail)) {
                    return true;
                }
            }
        } else {
            // If there are no attendees listed at all and no conflicting organizer email,
            // the event on user's calendar is considered user's event
            if (event.getOrganizer() == null || event.getOrganizer().getEmail() == null) {
                return true;
            }
        }

        return false;
    }

    public static Instant parseEventTime(com.google.api.services.calendar.model.EventDateTime edt) {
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

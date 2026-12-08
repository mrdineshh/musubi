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

    /**
     * A user's syncs never overlap, on any backend instance: the lock is a lease row in the database
     * (google_calendar_integration_state.sync_lock_until). A lease whose owner crashed simply expires.
     */
    private static final java.time.Duration SYNC_LEASE = java.time.Duration.ofMinutes(10);

    /** Result of a sync attempt. error == null means success. */
    public record SyncOutcome(boolean ok, String error, int processed) {
        public static SyncOutcome success(int processed) { return new SyncOutcome(true, null, processed); }
        public static SyncOutcome failure(String error) { return new SyncOutcome(false, error, 0); }
    }

    /** Makes sure the user's Calendar integration state exists, and re-activates it after a reconnect. */
    @Transactional
    public void ensureIntegrationState(User user) {
        if (user == null) return;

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

        Instant leaseNow = Instant.now();
        if (integrationStateRepository.tryAcquireSyncLease(user.getId(), leaseNow, leaseNow.plus(SYNC_LEASE)) == 0) {
            log.info("[CalendarSyncService] Sync already in progress for user {}", user.getId());
            return SyncOutcome.failure("Calendar synchronization is already in progress for this user.");
        }

        try {
            // Reload: later saves of the state must carry the lease value, not the stale one read before taking it.
            GoogleCalendarIntegrationState leased = integrationStateRepository.findByUserId(user.getId()).orElse(state);
            return executeSync(user, leased, triggerType != null ? triggerType : CalendarSyncTriggerType.MANUAL);
        } finally {
            integrationStateRepository.releaseSyncLease(user.getId());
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

            int skipped = 0;
            for (Event event : events) {
                try {
                    if ("cancelled".equalsIgnoreCase(event.getStatus())) {
                        handleCancelledEvent(event, calendarId, user);
                        cancelled++;
                        processed++;
                    } else if (event.getStart() != null) {
                        // Only events the user takes part in. If the user was removed from an event it still exists
                        // for everybody else, so the meeting is left alone (it is NOT cancelled).
                        if (!isUserParticipant(event, authenticatedCalendarEmail, user.getEmail())) {
                            log.debug("[CalendarSyncService] Skipping event id='{}' summary='{}' - user '{}' is not organizer or attendee",
                                    event.getId(), event.getSummary(), authenticatedCalendarEmail);
                            continue;
                        }

                        // A full sync lists a year of occurrences. One with nobody but the user (focus time, reminders)
                        // can never be logged on a record, so it is skipped before any database work.
                        if (isInitialSync && !hasOtherAttendee(event, authenticatedCalendarEmail, user.getEmail())) {
                            continue;
                        }

                        // Tracking starts when the user connected: nothing that ended before is imported
                        if (isEventCompletelyBefore(event, trackingStartedAt)) {
                            log.debug("[CalendarSyncService] Skipping historical event id='{}' summary='{}' - ended before trackingStartedAt ({})",
                                    event.getId(), event.getSummary(), trackingStartedAt);
                            continue;
                        }

                        SyncedEvent syncedEvent = mapToSyncedEvent(event, calendarId);
                        boolean exists = meetingService.isTracked(syncedEvent, user);
                        Meeting saved = meetingService.upsertFromCalendarSync(syncedEvent, user);
                        if (saved == null) {
                            skipped++;          // no Contact among the attendees: not logged on any record
                        } else {
                            if (exists) updated++; else created++;
                            processed++;
                        }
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

            log.info("[CalendarSyncService] Sync complete: userId={}, jobId={}, processed={}, created={}, updated={}, cancelled={}, skippedNoContact={}, failed={}, hasNextSyncToken={}",
                    user.getId(), job.getId(), processed, created, updated, cancelled, skipped, failed, state.getNextSyncToken() != null);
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

    /**
     * Pulls ONE event from the user's own calendar through the same pipeline as the background sync. Used when a
     * Contact is added from an open event: the event becomes a CRM meeting because of that new Contact.
     * The extension never uploads event data itself.
     */
    public SyncOutcome syncSingleEvent(User user, String eventIdFromBrowser) {
        if (user == null || eventIdFromBrowser == null || eventIdFromBrowser.isBlank()) {
            return SyncOutcome.failure("An event id is required.");
        }
        GoogleCalendarIntegrationState state = integrationStateRepository.findByUserId(user.getId()).orElse(null);
        if (state == null || state.getIntegrationStatus() == CalendarIntegrationStatus.DISCONNECTED) {
            return SyncOutcome.failure("Google Calendar is not connected for this user.");
        }
        String calendarId = state.getCalendarId() != null ? state.getCalendarId() : "primary";
        String authenticatedCalendarEmail = state.getCalendarEmail() != null ? state.getCalendarEmail() : user.getEmail();

        String token;
        try {
            token = tokenService.getAccessToken(user);
        } catch (GoogleReauthRequiredException e) {
            return SyncOutcome.failure("Google connection needs to be renewed. Re-authorize Google to sync.");
        } catch (GoogleTokenUnavailableException e) {
            return SyncOutcome.failure("Google is temporarily unavailable. Try again shortly.");
        }

        try {
            Event event = null;
            for (String candidate : candidateEventIds(eventIdFromBrowser)) {
                event = calendarService.getEvent(token, calendarId, candidate);
                if (event != null) break;
            }
            if (event == null) return SyncOutcome.failure("The event was not found in your calendar yet. Save it, then try again.");
            if ("cancelled".equalsIgnoreCase(event.getStatus())) {
                handleCancelledEvent(event, calendarId, user);
                return SyncOutcome.success(1);
            }
            if (event.getStart() == null || !isUserParticipant(event, authenticatedCalendarEmail, user.getEmail())) {
                return SyncOutcome.failure("You are not a participant of this event.");
            }
            Meeting saved = meetingService.upsertFromCalendarSync(mapToSyncedEvent(event, calendarId), user);
            return saved == null ? SyncOutcome.success(0) : SyncOutcome.success(1);
        } catch (Exception e) {
            log.warn("[CalendarSyncService] Single event sync failed for user {}: {}", user.getId(), e.getMessage());
            return isAuthError(e)
                    ? SyncOutcome.failure("Google session expired. Re-authorize Google to sync.")
                    : SyncOutcome.failure("Could not read the event from Google Calendar.");
        }
    }

    /** The id Google Calendar's page shows is either the event id or base64("<eventId> <calendar email>"). */
    static List<String> candidateEventIds(String raw) {
        List<String> out = new ArrayList<>();
        String id = raw.trim();
        out.add(id);
        try {
            String decoded = new String(java.util.Base64.getDecoder().decode(id.replaceAll("[-]", "+").replaceAll("[_]", "/")),
                    java.nio.charset.StandardCharsets.UTF_8).trim();
            if (!decoded.isEmpty() && decoded.chars().allMatch(c -> c >= 32 && c < 127)) {
                String first = decoded.split("\\s+")[0];
                if (!first.isEmpty() && !out.contains(first)) out.add(first);
            }
        } catch (IllegalArgumentException ignored) {
            // not base64
        }
        return out;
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
                attendees,
                event.getRecurringEventId(),
                parseEventTime(event.getOriginalStartTime())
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

    /** True when someone other than the user (and not a room or other resource) is invited to the event. */
    static boolean hasOtherAttendee(Event event, String calendarEmail, String userEmail) {
        if (event == null || event.getAttendees() == null) return false;
        for (EventAttendee a : event.getAttendees()) {
            if (Boolean.TRUE.equals(a.getSelf()) || Boolean.TRUE.equals(a.getResource())) continue;
            String e = a.getEmail();
            if (e == null || e.isBlank()) continue;
            if (e.equalsIgnoreCase(calendarEmail) || e.equalsIgnoreCase(userEmail)) continue;
            return true;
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
            List<SyncedAttendee> attendees,
            /** For an occurrence of a recurring event: the series' event id (else null). */
            String recurringEventId,
            /** For an occurrence of a recurring event: its original start (else null). */
            Instant originalStartTime
    ) {
        /** Event that is not an occurrence of a recurring series. */
        public SyncedEvent(String eventId, String calendarId, String icalUid, String organizerEmail, String title,
                           String description, Instant startTime, Instant endTime, String timeZone, String location,
                           String meetUrl, String status, List<SyncedAttendee> attendees) {
            this(eventId, calendarId, icalUid, organizerEmail, title, description, startTime, endTime, timeZone,
                    location, meetUrl, status, attendees, null, null);
        }

        /** Identity of the real event, the same for every attendee's copy of it. */
        public String eventKey() {
            return EventKeys.of(icalUid, calendarId, eventId, recurringEventId, originalStartTime != null ? originalStartTime : startTime);
        }
    }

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

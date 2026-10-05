package com.econz.crm.meeting;

import com.econz.crm.email.UserOAuthToken;
import com.econz.crm.email.UserOAuthTokenRepository;
import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.temporal.ChronoUnit;

/**
 * Service responsible for the full lifecycle of Google Calendar push notification watch channels:
 *   - Starting (registering) a new watch for a user.
 *   - Stopping (deregistering) an existing watch.
 *   - Renewing an expiring watch (stop old + register new).
 *   - Checking whether a user's watch is healthy.
 *
 * This service is the single source of truth for watch channel mutation.
 * The {@link CalendarWatchRenewalScheduler} and {@link CalendarAutoSetupService} delegate to this class
 * rather than calling {@link GoogleCalendarService} directly, ensuring consistent state transitions.
 *
 * All state transitions are logged at INFO level to satisfy Phase 6 observability requirements.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class CalendarWatchLifecycleService {

    private static final int RENEWAL_WINDOW_HOURS = 48;

    private final GoogleCalendarWatchStateRepository watchStateRepository;
    private final GoogleCalendarIntegrationStateRepository integrationStateRepository;
    private final GoogleCalendarService calendarService;
    private final UserOAuthTokenRepository oauthTokenRepository;

    // ─── Start / Register ─────────────────────────────────────────────────────

    /**
     * Starts a push notification watch on the user's Google Calendar.
     * If a watch already exists and is healthy, this is a no-op (idempotent).
     * If expired / FAILED / STOPPED, the existing channel is first stopped and a new one started.
     *
     * @return the resulting WatchStatus after the operation
     */
    @Transactional
    public WatchStatus startWatch(User user, String calendarId) {
        if (user == null || user.getId() == null) {
            log.warn("[CalendarWatchLifecycleService] startWatch called with null user — skipping");
            return WatchStatus.FAILED;
        }

        String accessToken = resolveAccessToken(user);
        if (accessToken == null) {
            log.warn("[CalendarWatchLifecycleService] No OAuth token for user={} — cannot register watch", user.getId());
            markIntegrationReauthRequired(user);
            return WatchStatus.FAILED;
        }

        GoogleCalendarWatchState watchState = watchStateRepository.findByUserId(user.getId()).orElse(null);

        // If watch exists and is still healthy (not expiring soon), do nothing
        if (watchState != null && isHealthy(watchState)) {
            log.debug("[CalendarWatchLifecycleService] Watch already healthy for user={} channelId={}", user.getId(), watchState.getChannelId());
            return WatchStatus.ACTIVE;
        }

        // Stop old channel (best-effort) before registering a new one
        if (watchState != null && watchState.getChannelId() != null && watchState.getResourceId() != null) {
            stopChannelBestEffort(accessToken, watchState.getChannelId(), watchState.getResourceId(), user.getId());
        }

        return registerNewWatch(user, calendarId != null ? calendarId : "primary", accessToken, watchState);
    }

    // ─── Stop / Deregister ────────────────────────────────────────────────────

    /**
     * Stops the push notification watch for a user (e.g. on disconnect).
     * Safe to call even if no watch exists.
     */
    @Transactional
    public void stopWatch(User user) {
        if (user == null || user.getId() == null) return;

        watchStateRepository.findByUserId(user.getId()).ifPresent(watchState -> {
            String accessToken = resolveAccessToken(user);
            if (accessToken != null && watchState.getChannelId() != null && watchState.getResourceId() != null) {
                stopChannelBestEffort(accessToken, watchState.getChannelId(), watchState.getResourceId(), user.getId());
            }
            watchState.setWatchActive(false);
            watchState.setWatchStatus(WatchStatus.STOPPED);
            watchStateRepository.save(watchState);
            log.info("[CalendarWatchLifecycleService] Watch status changed: userId={}, status=STOPPED, channelId={}",
                    user.getId(), watchState.getChannelId());
        });
    }

    // ─── Renew ────────────────────────────────────────────────────────────────

    /**
     * Renews an expiring or failed watch channel.
     * Stops the old channel (best-effort) and registers a fresh one.
     * Called by {@link CalendarWatchRenewalScheduler} for channels about to expire.
     *
     * @return the resulting WatchStatus after the renewal attempt
     */
    @Transactional
    public WatchStatus renewWatch(GoogleCalendarWatchState watchState) {
        if (watchState == null || watchState.getUser() == null) {
            log.warn("[CalendarWatchLifecycleService] renewWatch called with null watchState or user");
            return WatchStatus.FAILED;
        }

        User user = watchState.getUser();
        String accessToken = resolveAccessToken(user);

        if (accessToken == null) {
            log.warn("[CalendarWatchLifecycleService] No OAuth token for user={} — marking watch FAILED and integration REAUTH_REQUIRED", user.getId());
            watchState.setWatchActive(false);
            watchState.setWatchStatus(WatchStatus.FAILED);
            watchStateRepository.save(watchState);
            markIntegrationReauthRequired(user);
            log.info("[CalendarWatchLifecycleService] Watch status changed: userId={}, status=FAILED (no token)", user.getId());
            return WatchStatus.FAILED;
        }

        // Stop old channel (best-effort)
        if (watchState.getResourceId() != null) {
            stopChannelBestEffort(accessToken, watchState.getChannelId(), watchState.getResourceId(), user.getId());
        }

        String calendarId = watchState.getCalendarId() != null ? watchState.getCalendarId() : "primary";
        return registerNewWatch(user, calendarId, accessToken, watchState);
    }

    // ─── Health check ─────────────────────────────────────────────────────────

    /**
     * Returns true if the watch channel is active and not expiring within the renewal window.
     */
    public boolean isHealthy(GoogleCalendarWatchState watchState) {
        if (watchState == null || !watchState.isWatchActive()) return false;
        if (watchState.getWatchStatus() == WatchStatus.FAILED || watchState.getWatchStatus() == WatchStatus.STOPPED) return false;
        if (watchState.getWatchExpiry() == null) return false;
        // Healthy = expiry is more than RENEWAL_WINDOW_HOURS away
        return watchState.getWatchExpiry().isAfter(Instant.now().plus(RENEWAL_WINDOW_HOURS, ChronoUnit.HOURS));
    }

    /**
     * Returns true if a user's watch channel is missing or unhealthy.
     */
    public boolean needsWatch(User user) {
        if (user == null || user.getId() == null) return false;
        GoogleCalendarWatchState watchState = watchStateRepository.findByUserId(user.getId()).orElse(null);
        return watchState == null || !isHealthy(watchState);
    }

    // ─── Private helpers ──────────────────────────────────────────────────────

    private WatchStatus registerNewWatch(User user, String calendarId, String accessToken, GoogleCalendarWatchState watchState) {
        // Ensure we always have a watchState entity so the catch block can persist FAILED
        if (watchState == null) {
            watchState = GoogleCalendarWatchState.builder()
                    .user(user)
                    .calendarId(calendarId)
                    .build();
        }
        try {
            GoogleCalendarService.WatchResult result = calendarService.watchCalendar(accessToken, calendarId);

            watchState.setCalendarId(calendarId);
            watchState.setChannelId(result.channelId());
            watchState.setResourceId(result.resourceId());
            watchState.setToken(result.token());
            watchState.setWatchExpiry(result.expiry());
            watchState.setWatchActive(true);
            watchState.setWatchStatus(WatchStatus.ACTIVE);
            watchStateRepository.save(watchState);

            log.info("[CalendarWatchLifecycleService] Watch status changed: userId={}, status=ACTIVE, newChannelId={}, expiry={}",
                    user.getId(), result.channelId(), result.expiry());
            return WatchStatus.ACTIVE;

        } catch (Exception e) {
            log.error("[CalendarWatchLifecycleService] Watch registration failed for user={}: {}", user.getId(), e.getMessage());
            watchState.setWatchActive(false);
            watchState.setWatchStatus(WatchStatus.FAILED);
            watchStateRepository.save(watchState);
            log.info("[CalendarWatchLifecycleService] Watch status changed: userId={}, status=FAILED (API error)", user.getId());
            return WatchStatus.FAILED;
        }
    }

    private void stopChannelBestEffort(String accessToken, String channelId, String resourceId, java.util.UUID userId) {
        try {
            calendarService.stopWatch(accessToken, channelId, resourceId);
            log.info("[CalendarWatchLifecycleService] Stopped old watch channel: userId={}, channelId={}", userId, channelId);
        } catch (Exception e) {
            log.warn("[CalendarWatchLifecycleService] Failed to stop old watch channel (non-fatal): userId={}, channelId={}: {}",
                    userId, channelId, e.getMessage());
        }
    }

    private String resolveAccessToken(User user) {
        if (user == null || user.getId() == null) return null;
        return oauthTokenRepository.findByUserId(user.getId())
                .map(UserOAuthToken::getAccessToken)
                .orElse(null);
    }

    private void markIntegrationReauthRequired(User user) {
        integrationStateRepository.findByUserId(user.getId()).ifPresent(state -> {
            if (state.getIntegrationStatus() != CalendarIntegrationStatus.REAUTH_REQUIRED) {
                state.setIntegrationStatus(CalendarIntegrationStatus.REAUTH_REQUIRED);
                state.setLastErrorMessage("Google session expired. Re-authorize Google to sync.");
                state.setLastSyncErrorAt(Instant.now());
                integrationStateRepository.save(state);
                log.info("[CalendarWatchLifecycleService] Integration status changed: userId={}, status=REAUTH_REQUIRED", user.getId());
            }
        });
    }
}

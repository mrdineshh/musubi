package com.econz.crm.meeting;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;

/**
 * Scheduler that proactively renews Google Calendar push notification watch channels
 * before they expire (max 30 days).
 *
 * Runs every 6 hours (configurable).
 * Renews all channels expiring within the next 48 hours.
 *
 * Flow for each expiring channel:
 *   1. Stop the old channel (Google side).
 *   2. Register a new watch on the same calendar.
 *   3. Update GoogleCalendarWatchState with the new channelId, resourceId, token, expiry.
 *
 * Mirrors the design of GmailWatchRenewalScheduler.
 */
@Component
@RequiredArgsConstructor
@Slf4j
public class CalendarWatchRenewalScheduler {

    private final GoogleCalendarWatchStateRepository watchStateRepository;
    private final GoogleCalendarIntegrationStateRepository integrationStateRepository;
    private final GoogleCalendarService calendarService;
    private final com.econz.crm.email.UserOAuthTokenRepository oauthTokenRepository;

    /** Renew channels expiring within this many hours. Default: 48h. */
    @Value("${app.calendar.watch.renewal-threshold-hours:48}")
    private int renewalThresholdHours;

    @Scheduled(fixedDelayString = "${app.calendar.watch.renewal-interval-ms:21600000}")
    public void renewExpiringChannels() {
        Instant threshold = Instant.now().plus(renewalThresholdHours, ChronoUnit.HOURS);
        List<GoogleCalendarWatchState> expiring = watchStateRepository.findChannelsExpiringSoon(threshold);

        if (expiring.isEmpty()) {
            log.debug("[CalendarWatchRenewalScheduler] No watch channels expiring soon.");
            return;
        }

        log.info("[CalendarWatchRenewalScheduler] Renewing {} expiring watch channel(s)", expiring.size());

        for (GoogleCalendarWatchState watchState : expiring) {
            try {
                renewChannel(watchState);
            } catch (Exception e) {
                log.error("[CalendarWatchRenewalScheduler] Failed to renew watch for user={}: {}",
                        watchState.getUser().getId(), e.getMessage(), e);
            }
        }
    }

    private void renewChannel(GoogleCalendarWatchState watchState) {
        String userId = watchState.getUser().getId().toString();
        String calendarId = watchState.getCalendarId();

        // Get stored access token
        String accessToken = oauthTokenRepository.findByUserId(watchState.getUser().getId())
                .map(com.econz.crm.email.UserOAuthToken::getAccessToken)
                .orElse(null);

        if (accessToken == null) {
            log.warn("[CalendarWatchRenewalScheduler] No OAuth token for user={} — marking watch inactive", userId);
            watchState.setWatchActive(false);
            watchStateRepository.save(watchState);
            // Also mark integration as REAUTH_REQUIRED
            integrationStateRepository.findByUserId(watchState.getUser().getId()).ifPresent(state -> {
                state.setIntegrationStatus(CalendarIntegrationStatus.REAUTH_REQUIRED);
                integrationStateRepository.save(state);
            });
            return;
        }

        // Stop the old channel (best effort)
        if (watchState.getResourceId() != null) {
            calendarService.stopWatch(accessToken, watchState.getChannelId(), watchState.getResourceId());
        }

        // Register new watch
        try {
            GoogleCalendarService.WatchResult result = calendarService.watchCalendar(accessToken, calendarId);
            watchState.setChannelId(result.channelId());
            watchState.setResourceId(result.resourceId());
            watchState.setToken(result.token());
            watchState.setWatchExpiry(result.expiry());
            watchState.setWatchActive(true);
            watchStateRepository.save(watchState);
            log.info("[CalendarWatchRenewalScheduler] Renewed watch for user={}, newChannelId={}",
                    userId, result.channelId());
        } catch (Exception e) {
            log.error("[CalendarWatchRenewalScheduler] Watch renewal API call failed for user={}: {}", userId, e.getMessage());
            watchState.setWatchActive(false);
            watchStateRepository.save(watchState);
        }
    }
}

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
 * before they expire (max 30 days from registration).
 *
 * Runs every 6 hours (configurable via {@code app.calendar.watch.renewal-interval-ms}).
 * Renews all channels expiring within the next 48 hours (configurable via
 * {@code app.calendar.watch.renewal-threshold-hours}).
 *
 * <p>Delegates all watch state mutations to {@link CalendarWatchLifecycleService}, which is the
 * single authority for channel state transitions. After each successful renewal, triggers
 * a safety incremental sync via {@link CalendarSyncService} so any events missed during
 * the channel gap are caught up immediately.
 *
 * <p>Mirrors the design of {@code GmailWatchRenewalScheduler}.
 */
@Component
@RequiredArgsConstructor
@Slf4j
public class CalendarWatchRenewalScheduler {

    private final GoogleCalendarWatchStateRepository watchStateRepository;
    private final CalendarWatchLifecycleService watchLifecycleService;
    private final CalendarSyncService calendarSyncService;

    /** Renew channels expiring within this many hours. Default: 48h. */
    @Value("${app.calendar.watch.renewal-threshold-hours:48}")
    private int renewalThresholdHours;

    /**
     * Scans for watch channels expiring within the renewal window and renews each one.
     * Runs every 6 hours (21 600 000 ms) by default.
     */
    @Scheduled(fixedDelayString = "${app.calendar.watch.renewal-interval-ms:21600000}")
    public void renewExpiringChannels() {
        Instant threshold = Instant.now().plus(renewalThresholdHours, ChronoUnit.HOURS);
        List<GoogleCalendarWatchState> expiring = watchStateRepository.findChannelsExpiringSoon(threshold);

        if (expiring.isEmpty()) {
            log.debug("[CalendarWatchRenewalScheduler] No watch channels expiring within {}h.", renewalThresholdHours);
            return;
        }

        log.info("[CalendarWatchRenewalScheduler] Renewing {} expiring watch channel(s) (threshold={}h)",
                expiring.size(), renewalThresholdHours);

        int renewed = 0;
        int failed = 0;

        for (GoogleCalendarWatchState watchState : expiring) {
            try {
                WatchStatus newStatus = watchLifecycleService.renewWatch(watchState);

                if (newStatus == WatchStatus.ACTIVE) {
                    renewed++;
                    // Safety incremental sync to pick up events missed during the channel gap
                    triggerSafetySync(watchState);
                } else {
                    failed++;
                }
            } catch (Exception e) {
                failed++;
                log.error("[CalendarWatchRenewalScheduler] Unexpected error renewing watch for user={}: {}",
                        watchState.getUser() != null ? watchState.getUser().getId() : "unknown",
                        e.getMessage(), e);
            }
        }

        log.info("[CalendarWatchRenewalScheduler] Renewal complete: renewed={}, failed={}", renewed, failed);
    }

    /**
     * Triggers a safety incremental sync after watch renewal to close any event gaps
     * that occurred while the old channel was expiring and before the new one activated.
     */
    private void triggerSafetySync(GoogleCalendarWatchState watchState) {
        if (watchState.getUser() == null) return;
        try {
            CalendarSyncService.SyncOutcome outcome = calendarSyncService.syncForUser(
                    watchState.getUser(), CalendarSyncTriggerType.RECONNECT);
            if (outcome.ok()) {
                log.info("[CalendarWatchRenewalScheduler] Safety sync after renewal: userId={}, processed={}",
                        watchState.getUser().getId(), outcome.processed());
            } else {
                log.warn("[CalendarWatchRenewalScheduler] Safety sync after renewal returned error for userId={}: {}",
                        watchState.getUser().getId(), outcome.error());
            }
        } catch (Exception e) {
            log.warn("[CalendarWatchRenewalScheduler] Safety sync failed after renewal for userId={}: {}",
                    watchState.getUser().getId(), e.getMessage());
        }
    }
}

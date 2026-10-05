package com.econz.crm.meeting;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.util.List;

/**
 * Periodic safety-net scheduler that reconciles Google Calendar state for every connected CRM user.
 *
 * <p>This scheduler serves as a drift-correction mechanism, ensuring that any events missed due to:
 * <ul>
 *   <li>Pub/Sub delivery failures</li>
 *   <li>Watch channel gaps during renewal</li>
 *   <li>Google's guaranteed-delivery failures on push notifications</li>
 *   <li>Backend downtime or restarts</li>
 * </ul>
 * are eventually picked up and applied to CRM meetings.</p>
 *
 * <p>Flow per execution:</p>
 * <ol>
 *   <li>Fetch all users whose integration status is {@code CONNECTED}.</li>
 *   <li>For each user, check whether their watch channel needs renewal (delegate to
 *       {@link CalendarWatchLifecycleService}).</li>
 *   <li>Trigger a {@link CalendarSyncTriggerType#SCHEDULED} incremental sync via
 *       {@link CalendarSyncService}.</li>
 *   <li>Log per-user outcomes at INFO level (observability).</li>
 * </ol>
 *
 * <p>Only active when {@code app.calendar.reconciliation.enabled=true} (default: {@code false}).
 * In Cloud Run, set the environment variable {@code CALENDAR_RECONCILIATION_ENABLED=true}.</p>
 *
 * <p>Default schedule: every 24 hours (configurable via
 * {@code app.calendar.reconciliation.interval-ms}).</p>
 */
@Component
@ConditionalOnProperty(name = "app.calendar.reconciliation.enabled", havingValue = "true")
@RequiredArgsConstructor
@Slf4j
public class CalendarReconciliationScheduler {

    private final GoogleCalendarIntegrationStateRepository integrationStateRepository;
    private final CalendarWatchLifecycleService watchLifecycleService;
    private final CalendarSyncService calendarSyncService;

    @Value("${app.calendar.reconciliation.interval-ms:86400000}")
    private long reconciliationIntervalMs;

    /**
     * Runs reconciliation for all connected users.
     * Default: every 24 hours (86 400 000 ms). Configurable via
     * {@code app.calendar.reconciliation.interval-ms}.
     */
    @Scheduled(fixedDelayString = "${app.calendar.reconciliation.interval-ms:86400000}")
    public void reconcileAllConnectedUsers() {
        List<GoogleCalendarIntegrationState> connectedStates =
                integrationStateRepository.findAllByIntegrationStatus(CalendarIntegrationStatus.CONNECTED);

        if (connectedStates.isEmpty()) {
            log.info("[CalendarReconciliationScheduler] No connected users to reconcile.");
            return;
        }

        log.info("[CalendarReconciliationScheduler] Starting reconciliation for {} connected user(s).", connectedStates.size());

        int synced = 0;
        int watchRenewed = 0;
        int syncFailed = 0;
        int watchFailed = 0;

        for (GoogleCalendarIntegrationState state : connectedStates) {
            if (state.getUser() == null) continue;

            try {
                reconcileUser(state);
                synced++;
            } catch (Exception e) {
                syncFailed++;
                log.error("[CalendarReconciliationScheduler] Unexpected error reconciling userId={}: {}",
                        state.getUser().getId(), e.getMessage(), e);
            }
        }

        log.info("[CalendarReconciliationScheduler] Reconciliation complete: synced={}, watchRenewed={}, syncFailed={}, watchFailed={}",
                synced, watchRenewed, syncFailed, watchFailed);
    }

    // ─── Per-user reconciliation ──────────────────────────────────────────────

    private void reconcileUser(GoogleCalendarIntegrationState state) {
        var user = state.getUser();

        // 1. Check watch health and renew if needed
        boolean watchFixed = false;
        if (watchLifecycleService.needsWatch(user)) {
            try {
                String calendarId = state.getCalendarId() != null ? state.getCalendarId() : "primary";
                WatchStatus newStatus = watchLifecycleService.startWatch(user, calendarId);
                watchFixed = (newStatus == WatchStatus.ACTIVE);
                if (watchFixed) {
                    log.info("[CalendarReconciliationScheduler] Watch refreshed during reconciliation: userId={}", user.getId());
                } else {
                    log.warn("[CalendarReconciliationScheduler] Watch refresh failed during reconciliation: userId={}", user.getId());
                }
            } catch (Exception e) {
                log.warn("[CalendarReconciliationScheduler] Watch refresh error for userId={}: {}", user.getId(), e.getMessage());
            }
        }

        // 2. Trigger a scheduled incremental sync for drift correction
        try {
            CalendarSyncService.SyncOutcome outcome = calendarSyncService.syncForUser(user, CalendarSyncTriggerType.SCHEDULED);
            if (outcome.ok()) {
                log.info("[CalendarReconciliationScheduler] Reconciliation sync OK: userId={}, processed={}",
                        user.getId(), outcome.processed());
            } else {
                log.warn("[CalendarReconciliationScheduler] Reconciliation sync failed for userId={}: {}",
                        user.getId(), outcome.error());
            }
        } catch (Exception e) {
            log.warn("[CalendarReconciliationScheduler] Sync error for userId={}: {}", user.getId(), e.getMessage());
            throw e;  // Rethrow so caller counts as syncFailed
        }
    }
}

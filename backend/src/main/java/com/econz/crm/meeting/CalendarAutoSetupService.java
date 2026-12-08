package com.econz.crm.meeting;

import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;

/**
 * Automatically activates and maintains Google Calendar integration for CRM users
 * when their Google OAuth token is saved or refreshed (e.g. upon sign-in or Gmail auto-sync).
 *
 * <p>This service orchestrates three steps:</p>
 * <ol>
 *   <li>Ensure {@link GoogleCalendarIntegrationState} exists and is {@code CONNECTED}.</li>
 *   <li>Delegate watch channel setup to {@link CalendarWatchLifecycleService} (idempotent).</li>
 *   <li>Trigger initial or incremental sync via {@link CalendarSyncService}.</li>
 * </ol>
 *
 * Safe to call on every token save — all steps are idempotent.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class CalendarAutoSetupService {

    private final GoogleCalendarIntegrationStateRepository integrationStateRepository;
    private final CalendarWatchLifecycleService watchLifecycleService;
    private final CalendarSyncService calendarSyncService;

    /**
     * Auto-activates or refreshes Google Calendar integration for the user.
     * Safe to call on every token save (idempotent).
     */
    @Transactional
    public void autoSetupCalendar(User user) {
        autoSetupCalendar(user, true);
    }

    /**
     * @param importNow run the first calendar import now. The Google connect callback passes false so the person is
     *                  sent back to Musubi at once: the Profile page then starts the import as its own request, and
     *                  otherwise the first change Google reports runs it (with no sync bookmark it is a full sync).
     */
    public void autoSetupCalendar(User user, boolean importNow) {
        if (user == null || user.getId() == null) {
            return;
        }

        String calendarId = "primary";
        String calendarEmail = user.getEmail();

        try {
            // 1. Check or create integration state
            GoogleCalendarIntegrationState state = integrationStateRepository.findByUserId(user.getId())
                    .orElse(null);

            boolean isNew = (state == null);
            if (isNew) {
                Instant now = Instant.now();
                state = GoogleCalendarIntegrationState.builder()
                        .user(user)
                        .calendarEmail(calendarEmail)
                        .calendarId(calendarId)
                        .integrationStatus(CalendarIntegrationStatus.CONNECTED)
                        .trackingStartedAt(now)
                        .connectedAt(now)
                        .build();
                integrationStateRepository.save(state);
                log.info("[CalendarAutoSetupService] Auto-connected Calendar for user={} (trackingStartedAt={})", user.getEmail(), now);
            } else {
                if (state.getTrackingStartedAt() == null) {
                    state.setTrackingStartedAt(state.getConnectedAt() != null ? state.getConnectedAt() : Instant.now());
                }
                if (state.getIntegrationStatus() != CalendarIntegrationStatus.CONNECTED) {
                    state.setCalendarEmail(calendarEmail);
                    state.setCalendarId(calendarId);
                    state.setIntegrationStatus(CalendarIntegrationStatus.CONNECTED);
                    if (state.getConnectedAt() == null) state.setConnectedAt(Instant.now());
                    integrationStateRepository.save(state);
                    log.info("[CalendarAutoSetupService] Reconnected Calendar for user={} (preserved trackingStartedAt={})",
                            user.getEmail(), state.getTrackingStartedAt());
                }
            }

            // 2. Setup or renew watch channel if needed (delegated to CalendarWatchLifecycleService)
            if (watchLifecycleService.needsWatch(user)) {
                try {
                    WatchStatus status = watchLifecycleService.startWatch(user, calendarId);
                    log.info("[CalendarAutoSetupService] Watch setup result for user={}: {}", user.getEmail(), status);
                } catch (Exception ex) {
                    log.warn("[CalendarAutoSetupService] Watch registration failed (non-fatal): {}", ex.getMessage());
                }
            } else {
                log.debug("[CalendarAutoSetupService] Watch already healthy for user={} — skipping setup", user.getEmail());
            }

            // 3. Trigger initial or incremental sync
            if (!importNow) return;
            try {
                CalendarSyncTriggerType triggerType = isNew
                        ? CalendarSyncTriggerType.INITIAL_SYNC
                        : CalendarSyncTriggerType.RECONNECT;
                calendarSyncService.syncForUser(user, triggerType);
            } catch (Exception ex) {
                log.warn("[CalendarAutoSetupService] Calendar sync failed (non-fatal): {}", ex.getMessage());
            }

        } catch (Exception e) {
            log.warn("[CalendarAutoSetupService] Auto-setup calendar failed for user={}: {}", user.getEmail(), e.getMessage());
        }
    }
}

package com.econz.crm.meeting;

import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.temporal.ChronoUnit;

/**
 * Automatically activates and maintains Google Calendar integration for CRM users
 * when their Google OAuth token is saved or refreshed (e.g. upon sign-in or Gmail auto-sync).
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class CalendarAutoSetupService {

    private final GoogleCalendarIntegrationStateRepository integrationStateRepository;
    private final GoogleCalendarWatchStateRepository watchStateRepository;
    private final GoogleCalendarService calendarService;
    private final CalendarSyncService calendarSyncService;

    /**
     * Auto-activates or refreshes Google Calendar integration for the user.
     * Safe to call on every token save (idempotent).
     */
    @Transactional
    public void autoSetupCalendar(User user, String accessToken) {
        if (user == null || accessToken == null || accessToken.isBlank()) {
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
                state = GoogleCalendarIntegrationState.builder()
                        .user(user)
                        .calendarEmail(calendarEmail)
                        .calendarId(calendarId)
                        .integrationStatus(CalendarIntegrationStatus.CONNECTED)
                        .connectedAt(Instant.now())
                        .build();
                integrationStateRepository.save(state);
                log.info("[CalendarAutoSetupService] Auto-connected Calendar for user={}", user.getEmail());
            } else if (state.getIntegrationStatus() != CalendarIntegrationStatus.CONNECTED) {
                state.setCalendarEmail(calendarEmail);
                state.setCalendarId(calendarId);
                state.setIntegrationStatus(CalendarIntegrationStatus.CONNECTED);
                if (state.getConnectedAt() == null) state.setConnectedAt(Instant.now());
                integrationStateRepository.save(state);
                log.info("[CalendarAutoSetupService] Reconnected Calendar for user={}", user.getEmail());
            }

            // 2. Setup or renew watch channel if needed
            GoogleCalendarWatchState watchState = watchStateRepository.findByUserId(user.getId())
                    .orElse(null);

            boolean needsWatch = (watchState == null || !watchState.isWatchActive()
                    || watchState.getWatchExpiry() == null
                    || watchState.getWatchExpiry().isBefore(Instant.now().plus(48, ChronoUnit.HOURS)));

            if (needsWatch) {
                try {
                    GoogleCalendarService.WatchResult watchResult = calendarService.watchCalendar(accessToken, calendarId);
                    if (watchState == null) {
                        watchState = GoogleCalendarWatchState.builder().user(user).build();
                    }
                    watchState.setCalendarId(calendarId);
                    watchState.setChannelId(watchResult.channelId());
                    watchState.setResourceId(watchResult.resourceId());
                    watchState.setToken(watchResult.token());
                    watchState.setWatchExpiry(watchResult.expiry());
                    watchState.setWatchActive(true);
                    watchStateRepository.save(watchState);
                    log.info("[CalendarAutoSetupService] Push watch registered for user={}", user.getEmail());
                } catch (Exception ex) {
                    log.warn("[CalendarAutoSetupService] Watch registration failed (non-fatal): {}", ex.getMessage());
                }
            }

            // 3. Trigger initial or incremental sync
            try {
                calendarSyncService.syncForUser(user);
            } catch (Exception ex) {
                log.warn("[CalendarAutoSetupService] Calendar sync failed (non-fatal): {}", ex.getMessage());
            }

        } catch (Exception e) {
            log.warn("[CalendarAutoSetupService] Auto-setup calendar failed for user={}: {}", user.getEmail(), e.getMessage());
        }
    }
}

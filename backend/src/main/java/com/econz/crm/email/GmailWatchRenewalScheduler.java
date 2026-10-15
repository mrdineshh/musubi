package com.econz.crm.email;

import com.econz.crm.communication.GmailService;
import com.econz.crm.googleauth.GoogleReauthRequiredException;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.List;

/**
 * Renews Gmail Watch subscriptions before they expire (Gmail watches last 7 days).
 *
 * Runs every 24 hours and renews any watch that will expire within 48 hours (or already has).
 * Access tokens come from the server-side Google connection (refreshed automatically), so renewal
 * does not depend on the user being signed in to the CRM.
 *
 * If a user's connection can no longer be used they are flagged REAUTH_REQUIRED; the watch row and
 * the Gmail history cursor are left untouched so that nothing is skipped once they reconnect.
 *
 * Only active when app.gmail.watch.enabled=true (Cloud Run).
 */
@Component
@ConditionalOnProperty(name = "app.gmail.watch.enabled", havingValue = "true")
@RequiredArgsConstructor
@Slf4j
public class GmailWatchRenewalScheduler {

    private final GmailWatchStateRepository gmailWatchStateRepository;
    private final GmailService gmailService;
    private final EmailSyncService emailSyncService;
    private final com.econz.crm.user.UserRepository userRepository;

    /** Runs every 24 hours. Renews watches expiring within 48 hours. */
    @Scheduled(fixedDelayString = "${app.gmail.watch.renewal-interval-ms:86400000}",
               initialDelayString = "300000") // 5 min initial delay
    public void renewExpiringWatches() {
        LocalDateTime renewalThreshold = LocalDateTime.now(ZoneOffset.UTC).plusHours(48);

        List<GmailWatchState> expiringWatches = gmailWatchStateRepository.findByWatchActiveTrue()
                .stream()
                .filter(w -> w.getWatchExpiry() == null || w.getWatchExpiry().isBefore(renewalThreshold))
                .toList();

        log.info("[GmailWatchRenewal] Found {} watches expiring within 48h", expiringWatches.size());

        for (GmailWatchState watchState : expiringWatches) {
            // A full User entity: this job runs without a transaction/session, so lazy proxies cannot be used.
            com.econz.crm.user.User user = userRepository.findById(watchState.getUser().getId()).orElse(null);
            if (user == null) continue;
            try {
                gmailService.setupWatch(user);
                log.info("[GmailWatchRenewal] Renewed watch for userId={}", user.getId());
            } catch (GoogleReauthRequiredException ex) {
                log.warn("[GmailWatchRenewal] Google connection needs renewing for userId={}: {}",
                        user.getId(), ex.getMessage());
                emailSyncService.recordReauthRequired(user, ex.getMessage());
            } catch (Exception ex) {
                log.error("[GmailWatchRenewal] Failed to renew watch for userId={}: {}",
                        watchState.getUser().getId(), ex.getMessage(), ex);
            }
        }
    }
}

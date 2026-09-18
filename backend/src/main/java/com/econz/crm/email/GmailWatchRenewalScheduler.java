package com.econz.crm.email;

import com.econz.crm.communication.GmailService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.LocalDateTime;
import java.util.List;

/**
 * Renews Gmail Watch subscriptions before they expire (Gmail watches last 7 days).
 *
 * Runs every 24 hours and renews any watch that will expire within 48 hours.
 * If a user's access token has expired and no refresh token is available,
 * the watch is marked inactive. It will be re-established on the user's
 * next CRM email send (which always provides a fresh token via the frontend).
 *
 * Note: Watch renewal requires a valid access token. The scheduler uses the
 * stored token from user_oauth_tokens. If the token has expired (<55 min age),
 * and a refresh_token is present, it attempts a token refresh first.
 *
 * Only active when app.gmail.watch.enabled=true (Cloud Run).
 */
@Component
@ConditionalOnProperty(name = "app.gmail.watch.enabled", havingValue = "true")
@RequiredArgsConstructor
@Slf4j
public class GmailWatchRenewalScheduler {

    private final GmailWatchStateRepository gmailWatchStateRepository;
    private final UserOAuthTokenRepository userOAuthTokenRepository;
    private final GmailService gmailService;

    /** Runs every 24 hours. Renews watches expiring within 48 hours. */
    @Scheduled(fixedDelayString = "${app.gmail.watch.renewal-interval-ms:86400000}",
               initialDelayString = "300000") // 5 min initial delay
    public void renewExpiringWatches() {
        LocalDateTime renewalThreshold = LocalDateTime.now().plusHours(48);

        List<GmailWatchState> expiringWatches = gmailWatchStateRepository.findByWatchActiveTrue()
                .stream()
                .filter(w -> w.getWatchExpiry().isBefore(renewalThreshold))
                .toList();

        log.info("[GmailWatchRenewal] Found {} watches expiring within 48h", expiringWatches.size());

        for (GmailWatchState watchState : expiringWatches) {
            try {
                String accessToken = gmailService.resolveAccessToken(watchState.getUser());
                if (accessToken == null) {
                    log.warn("[GmailWatchRenewal] No token for userId={} — marking watch inactive",
                            watchState.getUser().getId());
                    watchState.setWatchActive(false);
                    gmailWatchStateRepository.save(watchState);
                    continue;
                }

                // Check if stored token is still likely valid
                UserOAuthToken storedToken = userOAuthTokenRepository
                        .findByUserId(watchState.getUser().getId())
                        .orElse(null);
                if (storedToken != null && storedToken.getTokenExpiry() != null
                        && storedToken.getTokenExpiry().isBefore(LocalDateTime.now())) {
                    log.warn("[GmailWatchRenewal] Access token expired for userId={} — marking watch inactive. " +
                             "Watch will be renewed on next user email send.",
                            watchState.getUser().getId());
                    watchState.setWatchActive(false);
                    gmailWatchStateRepository.save(watchState);
                    continue;
                }

                gmailService.setupWatch(watchState.getUser(), accessToken);
                log.info("[GmailWatchRenewal] Renewed watch for userId={}", watchState.getUser().getId());

            } catch (Exception ex) {
                log.error("[GmailWatchRenewal] Failed to renew watch for userId={}: {}",
                        watchState.getUser().getId(), ex.getMessage(), ex);
            }
        }
    }
}

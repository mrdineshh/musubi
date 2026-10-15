package com.econz.crm.email;

import com.econz.crm.communication.GmailService;
import com.google.api.services.gmail.Gmail;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.util.List;

/**
 * Daily scheduler that reconciles all tracked CRM email threads against
 * their current Gmail thread state.
 *
 * Catches any inbound replies that were missed due to:
 *  - Dropped push notifications
 *  - Watch renewal gaps
 *  - Temporary webhook failures
 *
 * Scope is strictly bounded to threads already in email_threads —
 * it never creates new threads or imports unsolicited emails.
 *
 * Only active when app.gmail.reconciliation.enabled=true (Cloud Run).
 */
@Component
@ConditionalOnProperty(name = "app.gmail.reconciliation.enabled", havingValue = "true")
@RequiredArgsConstructor
@Slf4j
public class GmailReconciliationScheduler {

    private final GmailWatchStateRepository gmailWatchStateRepository;
    private final EmailThreadRepository emailThreadRepository;
    private final EmailThreadMailboxRepository threadMailboxRepository;
    private final GmailService gmailService;
    private final com.econz.crm.user.UserRepository userRepository;

    /** Runs once every 24 hours, offset 30 min from renewal scheduler. */
    @Scheduled(fixedDelayString = "${app.gmail.reconciliation.interval-ms:86400000}",
               initialDelayString = "1800000")
    public void reconcileAllTrackedThreads() {
        log.info("[GmailReconciliation] Starting daily reconciliation run");

        List<GmailWatchState> activeWatches = gmailWatchStateRepository.findByWatchActiveTrue();
        log.info("[GmailReconciliation] Found {} active Gmail watches to reconcile", activeWatches.size());

        int threadsReconciled = 0;
        int usersSkipped = 0;

        for (GmailWatchState watchState : activeWatches) {
            try {
                // A full User entity: this job runs without a transaction/session, so lazy proxies cannot be used.
                com.econz.crm.user.User user = userRepository.findById(watchState.getUser().getId()).orElse(null);
                if (user == null) continue;
                String accessToken = gmailService.resolveAccessToken(user);
                if (accessToken == null) {
                    log.warn("[GmailReconciliation] No access token for userId={} — skipping",
                            watchState.getUser().getId());
                    usersSkipped++;
                    continue;
                }

                // Close any gap left by missed push notifications before reconciling individual threads.
                gmailService.catchUpHistory(user);

                Gmail gmail = gmailService.buildGmailClient(accessToken);

                // Every conversation this user's own mailbox holds (not only the ones they started)
                List<EmailThread> threads = threadMailboxRepository.findByUserId(user.getId())
                        .stream().map(EmailThreadMailbox::getThread).distinct().toList();

                for (EmailThread thread : threads) {
                    gmailService.reconcileThread(thread, gmail, user);
                    threadsReconciled++;
                }

            } catch (Exception ex) {
                log.error("[GmailReconciliation] Failed for userId={}: {}",
                        watchState.getUser().getId(), ex.getMessage(), ex);
                // Continue with other users — one failure must not abort the full run
            }
        }

        log.info("[GmailReconciliation] Completed. threadsReconciled={} usersSkipped={}",
                threadsReconciled, usersSkipped);
    }
}

package com.econz.crm.email;

import com.econz.crm.communication.GmailService;
import com.econz.crm.googleauth.GoogleReauthRequiredException;
import com.econz.crm.googleauth.GoogleTokenService;
import com.econz.crm.user.User;
import com.econz.crm.user.UserRepository;
import com.google.api.services.gmail.Gmail;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Retries mailbox changes that failed earlier (see {@link EmailSyncRetry}). Runs every 2 minutes; items back off
 * exponentially. Has no surrounding transaction: it talks to Google, so every DB step opens its own short one.
 */
@Component
@ConditionalOnProperty(name = "app.gmail.watch.enabled", havingValue = "true")
@RequiredArgsConstructor
@Slf4j
public class EmailSyncRetryScheduler {

    private final EmailSyncRetryService retryService;
    private final GmailService gmailService;
    private final EmailSyncService emailSyncService;
    private final GoogleTokenService tokenService;
    private final UserRepository userRepository;

    @Scheduled(fixedDelay = 120_000, initialDelay = 90_000)
    public void retryDueItems() {
        List<EmailSyncRetry> due = retryService.due();
        if (due.isEmpty()) return;

        Map<UUID, List<EmailSyncRetry>> byUser = new LinkedHashMap<>();
        for (EmailSyncRetry r : due) {
            byUser.computeIfAbsent(r.getUserId(), k -> new ArrayList<>()).add(r);
        }

        for (Map.Entry<UUID, List<EmailSyncRetry>> e : byUser.entrySet()) {
            User user = userRepository.findById(e.getKey()).orElse(null);
            if (user == null) continue;
            Gmail gmail;
            try {
                gmail = gmailService.buildGmailClient(tokenService.getAccessToken(user));
            } catch (GoogleReauthRequiredException ex) {
                continue; // nothing can be retried until the user reconnects; items stay pending, attempts not consumed
            } catch (Exception ex) {
                log.warn("[EmailSyncRetry] Could not get a Google token for userId={}: {}", user.getId(), ex.getMessage());
                continue;
            }
            for (EmailSyncRetry r : e.getValue()) {
                try {
                    boolean ok;
                    if (EmailSyncRetry.DELETED.equals(r.getKind())) {
                        emailSyncService.syncMessageDeletion(r.getGmailMessageId(), user);
                        ok = true;
                    } else {
                        ok = gmailService.processMailboxMessage(gmail, user, r.getGmailMessageId());
                    }
                    if (ok) retryService.recordSuccess(r);
                    else retryService.recordFailure(r, "processing failed again (see logs)");
                } catch (Exception ex) {
                    retryService.recordFailure(r, ex.getMessage());
                }
            }
        }
    }
}

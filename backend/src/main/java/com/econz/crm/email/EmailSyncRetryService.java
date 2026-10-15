package com.econz.crm.email;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;

/** Durable retry queue for mailbox changes that could not be processed (see {@link EmailSyncRetry}). */
@Service
@RequiredArgsConstructor
@Slf4j
public class EmailSyncRetryService {

    /** After this many attempts an item is parked as GAVE_UP (kept, visible, no longer retried automatically). */
    static final int MAX_ATTEMPTS = 12;
    private static final long MAX_BACKOFF_MINUTES = 360;

    private final EmailSyncRetryRepository repository;

    /** Parks a failed change for retry. Idempotent per (user, kind, message). */
    @Transactional
    public void enqueue(UUID userId, String kind, String gmailMessageId, String error) {
        EmailSyncRetry existing = repository.findByUserIdAndKindAndGmailMessageId(userId, kind, gmailMessageId).orElse(null);
        if (existing != null) {
            existing.setLastError(truncate(error));
            repository.save(existing);
            return;
        }
        repository.save(EmailSyncRetry.builder()
                .userId(userId).kind(kind).gmailMessageId(gmailMessageId)
                .lastError(truncate(error))
                .nextAttemptAt(LocalDateTime.now(ZoneOffset.UTC).plusMinutes(1))
                .build());
        log.warn("[EmailSyncRetry] Parked failed {} for gmailMessageId={} userId={} - will be retried", kind, gmailMessageId, userId);
    }

    public List<EmailSyncRetry> due() {
        return repository.findTop50ByStatusAndNextAttemptAtLessThanEqualOrderByNextAttemptAt(
                EmailSyncRetry.PENDING, LocalDateTime.now(ZoneOffset.UTC));
    }

    @Transactional
    public void recordSuccess(EmailSyncRetry retry) {
        repository.deleteById(retry.getId());
    }

    @Transactional
    public void recordFailure(EmailSyncRetry retry, String error) {
        EmailSyncRetry r = repository.findById(retry.getId()).orElse(null);
        if (r == null) return;
        r.setAttempts(r.getAttempts() + 1);
        r.setLastError(truncate(error));
        r.setLastAttemptAt(LocalDateTime.now(ZoneOffset.UTC));
        if (r.getAttempts() >= MAX_ATTEMPTS) {
            r.setStatus(EmailSyncRetry.GAVE_UP);
            log.error("[EmailSyncRetry] Giving up on {} gmailMessageId={} userId={} after {} attempts: {}",
                    r.getKind(), r.getGmailMessageId(), r.getUserId(), r.getAttempts(), error);
        } else {
            r.setNextAttemptAt(LocalDateTime.now(ZoneOffset.UTC).plusMinutes(backoffMinutes(r.getAttempts())));
        }
        repository.save(r);
    }

    public long pendingCount(UUID userId) {
        return repository.countByUserIdAndStatus(userId, EmailSyncRetry.PENDING);
    }

    public long gaveUpCount(UUID userId) {
        return repository.countByUserIdAndStatus(userId, EmailSyncRetry.GAVE_UP);
    }

    /** 2, 4, 8 ... minutes, capped at 6 hours. */
    static long backoffMinutes(int attempts) {
        return Math.min(MAX_BACKOFF_MINUTES, 1L << Math.min(attempts, 10));
    }

    private static String truncate(String s) {
        return s == null ? null : (s.length() > 1000 ? s.substring(0, 1000) : s);
    }
}

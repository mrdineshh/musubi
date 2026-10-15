package com.econz.crm.communication;

import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.Base64;
import java.util.Map;

/**
 * Receives Gmail Watch push notifications from the Pub/Sub push subscription
 * (gmail-watch-push-notifications-sub).
 *
 * Security: the push subscription sends an OIDC token (service account + audience). Cloud Run is public,
 * so this controller verifies the token itself via {@link PubSubPushVerifier}; unauthenticated callers get 401.
 *
 * Acknowledgment model:
 *  - Returns 200 ONLY after GmailService.processHistoryUpdate() completes successfully.
 *  - Returns 500 on any exception → Pub/Sub retries with backoff.
 *  - Does NOT use @Async / fire-and-forget — the 200 must reflect successful DB writes.
 *
 * Pub/Sub push message format:
 * {
 *   "message": {
 *     "data": "<base64-encoded JSON>",
 *     "messageId": "...",
 *     "publishTime": "..."
 *   },
 *   "subscription": "..."
 * }
 *
 * Decoded data format (from Gmail Watch):
 * {
 *   "emailAddress": "user@example.com",
 *   "historyId": "12345"
 * }
 */
@RestController
@RequestMapping("/api/v1/gmail")
@RequiredArgsConstructor
@Slf4j
public class GmailWebhookController {

    private final GmailService gmailService;
    private final ObjectMapper objectMapper;
    private final PubSubPushVerifier pushVerifier;

    /**
     * Limits how many Gmail pushes are processed at the same time on this instance, so a burst of notifications can
     * never use up the database connection pool and starve the rest of the CRM. Surplus pushes get a 503 and are
     * retried by Pub/Sub.
     */
    @org.springframework.beans.factory.annotation.Value("${app.gmail.push.max-concurrency:4}")
    private int maxConcurrency;
    private volatile java.util.concurrent.Semaphore permits;

    private java.util.concurrent.Semaphore permits() {
        if (permits == null) {
            synchronized (this) {
                if (permits == null) permits = new java.util.concurrent.Semaphore(Math.max(1, maxConcurrency));
            }
        }
        return permits;
    }

    @PostMapping("/webhook")
    public ResponseEntity<Void> handlePushNotification(
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestBody Map<String, Object> payload) {
        // Cloud Run is publicly reachable, so verify the Pub/Sub OIDC token here instead of trusting the caller.
        if (!pushVerifier.isAuthentic(authorization)) {
            log.warn("[GmailWebhook] Rejected push request with missing/invalid Pub/Sub token");
            return ResponseEntity.status(401).build();
        }
        String pubsubMessageId = "unknown";
        try {
            // Extract the Pub/Sub message
            @SuppressWarnings("unchecked")
            Map<String, Object> message = (Map<String, Object>) payload.get("message");
            if (message == null) {
                log.warn("[GmailWebhook] Received push with no message field — ignoring");
                return ResponseEntity.ok().build(); // Return 200 to stop Pub/Sub retrying a malformed notification
            }

            pubsubMessageId = (String) message.getOrDefault("messageId", "unknown");
            String encodedData = (String) message.get("data");
            if (encodedData == null || encodedData.isBlank()) {
                log.warn("[GmailWebhook] Pub/Sub message {} has no data — ignoring", pubsubMessageId);
                return ResponseEntity.ok().build();
            }

            // Decode base64 → JSON
            byte[] decodedBytes = Base64.getDecoder().decode(encodedData);
            @SuppressWarnings("unchecked")
            Map<String, Object> gmailData = objectMapper.readValue(decodedBytes, Map.class);

            String emailAddress = (String) gmailData.get("emailAddress");
            String historyId = gmailData.get("historyId") != null
                    ? gmailData.get("historyId").toString() : null;

            if (emailAddress == null || emailAddress.isBlank()) {
                log.warn("[GmailWebhook] Missing emailAddress in Gmail notification messageId={}", pubsubMessageId);
                return ResponseEntity.ok().build(); // ACK — malformed Gmail notification won't become valid on retry
            }

            log.info("[GmailWebhook] Received push messageId={} emailAddress={} historyId={}",
                    pubsubMessageId, emailAddress, historyId);

            // Process synchronously — 200 returned ONLY after successful DB writes
            boolean acquired = permits().tryAcquire(30, java.util.concurrent.TimeUnit.SECONDS);
            if (!acquired) {
                log.warn("[GmailWebhook] Too many Gmail pushes in progress - asking Pub/Sub to retry messageId={}", pubsubMessageId);
                return ResponseEntity.status(503).build();
            }
            try {
                gmailService.processHistoryUpdate(emailAddress, historyId);
            } finally {
                permits().release();
            }

            return ResponseEntity.ok().build();

        } catch (Exception ex) {
            log.error("[GmailWebhook] Processing failed for pubsubMessageId={}: {}",
                    pubsubMessageId, ex.getMessage(), ex);
            // Return 500 → Pub/Sub will retry with exponential backoff
            return ResponseEntity.internalServerError().build();
        }
    }
}

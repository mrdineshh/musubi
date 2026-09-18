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
 * Security: the push subscription is configured with OIDC authentication
 * using the crm-gmail-pubsub-invoker service account. Cloud Run validates
 * the OIDC token automatically before the request reaches this controller.
 * No additional token validation is required here.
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

    @PostMapping("/webhook")
    public ResponseEntity<Void> handlePushNotification(@RequestBody Map<String, Object> payload) {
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
            gmailService.processHistoryUpdate(emailAddress, historyId);

            return ResponseEntity.ok().build();

        } catch (Exception ex) {
            log.error("[GmailWebhook] Processing failed for pubsubMessageId={}: {}",
                    pubsubMessageId, ex.getMessage(), ex);
            // Return 500 → Pub/Sub will retry with exponential backoff
            return ResponseEntity.internalServerError().build();
        }
    }
}

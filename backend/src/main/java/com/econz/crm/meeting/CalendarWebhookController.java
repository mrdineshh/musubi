package com.econz.crm.meeting;

import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.UUID;

/**
 * Receives push notification webhooks from Google Calendar events.watch().
 *
 * Google sends a POST to this endpoint when any event changes in a watched calendar.
 *
 * Pipeline:
 *   1. Accept Google notification headers.
 *   2. Ignore initial sync ping (resourceState="sync").
 *   3. Validate channel_id and verification token against GoogleCalendarWatchState.
 *   4. Update GoogleCalendarWatchState.lastNotificationReceivedAt.
 *   5. Publish a lightweight CalendarNotificationEvent to the Pub/Sub topic.
 *   6. Immediately return 200 OK (does NOT perform event synchronization synchronously).
 *
 * Security:
 *   - Public endpoint (Google pushes without user JWT).
 *   - Verified via channel_id + token stored in GoogleCalendarWatchState.
 *   - No OAuth tokens or user credentials logged or exposed in responses.
 *   - Always returns 200 OK on invalid/unknown channels to prevent Google retry flood.
 */
@RestController
@RequestMapping("/api/v1/integrations/google/calendar")
@RequiredArgsConstructor
@Slf4j
public class CalendarWebhookController {

    private final GoogleCalendarWatchStateRepository watchStateRepository;
    private final CalendarNotificationPublisher notificationPublisher;

    @PostMapping("/webhook")
    public ResponseEntity<Void> handleWebhook(
            @RequestHeader(value = "X-Goog-Channel-ID", required = false) String channelId,
            @RequestHeader(value = "X-Goog-Channel-Token", required = false) String token,
            @RequestHeader(value = "X-Goog-Resource-State", required = false) String resourceState,
            @RequestHeader(value = "X-Goog-Resource-ID", required = false) String resourceId,
            @RequestHeader(value = "X-Goog-Message-Number", required = false) String messageNumber) {

        log.info("[CalendarWebhookController] Push notification received: channelId={}, resourceState={}, messageNumber={}",
                channelId, resourceState, messageNumber);

        // 1. Ignore initial sync ping (resourceState="sync") from events.watch()
        if ("sync".equalsIgnoreCase(resourceState)) {
            log.info("[CalendarWebhookController] Received sync ping for channel: {}", channelId);
            return ResponseEntity.ok().build();
        }

        // 2. Validate channel ID header
        if (channelId == null || channelId.isBlank()) {
            log.warn("[CalendarWebhookController] Webhook received without X-Goog-Channel-ID — rejecting safely");
            return ResponseEntity.ok().build();
        }

        try {
            // 3. Find watch state by channel ID
            GoogleCalendarWatchState watchState = watchStateRepository.findByChannelId(channelId).orElse(null);
            if (watchState == null) {
                log.warn("[CalendarWebhookController] Unknown channelId={} — no matching watch state found", channelId);
                return ResponseEntity.ok().build();
            }

            // 4. Verify token - mandatory. Google echoes the token we registered on the channel in every
            //    notification, so a request without it (or with a different one) is not from Google.
            if (token == null || watchState.getToken() == null
                    || !java.security.MessageDigest.isEqual(
                            token.getBytes(java.nio.charset.StandardCharsets.UTF_8),
                            watchState.getToken().getBytes(java.nio.charset.StandardCharsets.UTF_8))) {
                log.warn("[CalendarWebhookController] Missing or mismatching token for channelId={}. Possible spoofing attempt.", channelId);
                return ResponseEntity.ok().build();
            }

            // 5. Update lastNotificationReceivedAt
            Instant now = Instant.now();
            watchState.setLastNotificationReceivedAt(now);
            watchStateRepository.save(watchState);

            User user = watchState.getUser();
            if (user == null) {
                log.warn("[CalendarWebhookController] No user attached to watchState channelId={}", channelId);
                return ResponseEntity.ok().build();
            }

            // 6. Construct lightweight notification event
            CalendarNotificationEvent notificationEvent = CalendarNotificationEvent.builder()
                    .notificationId(UUID.randomUUID())
                    .userId(user.getId())
                    .calendarId(watchState.getCalendarId() != null ? watchState.getCalendarId() : "primary")
                    .channelId(channelId)
                    .resourceId(resourceId != null ? resourceId : watchState.getResourceId())
                    .resourceState(resourceState)
                    .messageNumber(messageNumber)
                    .receivedAt(now)
                    .build();

            // 7. Publish to Pub/Sub asynchronous pipeline
            notificationPublisher.publishNotification(notificationEvent);

            log.info("[CalendarWebhookController] Notification accepted and published: notificationId={}, userId={}, channelId={}",
                    notificationEvent.getNotificationId(), user.getId(), channelId);

        } catch (Exception e) {
            log.error("[CalendarWebhookController] Error handling webhook for channelId={}: {}",
                    channelId, e.getMessage(), e);
        }

        // Always return 200 to acknowledge receipt to Google
        return ResponseEntity.ok().build();
    }
}

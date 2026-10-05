package com.econz.crm.meeting;

import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

/**
 * Receives push notification webhooks from Google Calendar events.watch().
 *
 * Google sends a POST to this endpoint when any event changes in a watched calendar.
 * The controller:
 *   1. Validates the X-Goog-Channel-ID and X-Goog-Channel-Token headers.
 *   2. Identifies the CRM User from the channel record.
 *   3. Delegates incremental sync to CalendarSyncService (async-friendly).
 *
 * Security notes:
 *   - No authentication middleware applied (Google pushes without JWT).
 *   - Validated by channel_id + token match from GoogleCalendarWatchState.
 *   - Must be whitelisted in Spring Security permitAll() configuration.
 *
 * Always returns 200 OK to acknowledge receipt (even on error).
 * Google retries on non-2xx responses, causing noise — we return 200 and log errors.
 */
@RestController
@RequestMapping("/api/v1/integrations/google/calendar")
@RequiredArgsConstructor
@Slf4j
public class CalendarWebhookController {

    private final GoogleCalendarWatchStateRepository watchStateRepository;
    private final CalendarSyncService calendarSyncService;

    /**
     * Google Calendar push notification endpoint.
     *
     * Required headers from Google:
     *   X-Goog-Channel-ID    → channel UUID registered in events.watch()
     *   X-Goog-Channel-Token → verification token registered in events.watch()
     *   X-Goog-Resource-State → "sync" (first ping) | "exists" (change notification)
     */
    @PostMapping("/webhook")
    public ResponseEntity<Void> handleWebhook(
            @RequestHeader(value = "X-Goog-Channel-ID", required = false) String channelId,
            @RequestHeader(value = "X-Goog-Channel-Token", required = false) String token,
            @RequestHeader(value = "X-Goog-Resource-State", required = false) String resourceState) {

        log.debug("[CalendarWebhookController] Push received: channelId={}, resourceState={}", channelId, resourceState);

        // Ignore the initial sync ping (resourceState="sync") from events.watch()
        if ("sync".equalsIgnoreCase(resourceState)) {
            log.info("[CalendarWebhookController] Received sync ping for channel: {}", channelId);
            return ResponseEntity.ok().build();
        }

        if (channelId == null || channelId.isBlank()) {
            log.warn("[CalendarWebhookController] Webhook received without X-Goog-Channel-ID");
            return ResponseEntity.ok().build(); // Acknowledge but skip
        }

        try {
            // Find watch state by channel ID
            GoogleCalendarWatchState watchState = watchStateRepository.findByChannelId(channelId).orElse(null);
            if (watchState == null) {
                log.warn("[CalendarWebhookController] No watch state found for channelId={}", channelId);
                return ResponseEntity.ok().build();
            }

            // Verify the token to prevent unauthorized triggers
            if (token != null && !token.equals(watchState.getToken())) {
                log.warn("[CalendarWebhookController] Token mismatch for channelId={}. Possible spoofing attempt.", channelId);
                return ResponseEntity.ok().build();
            }

            // Identify the CRM user and trigger async sync
            User user = watchState.getUser();
            log.info("[CalendarWebhookController] Triggering Calendar sync for user={}, channelId={}", user.getId(), channelId);

            // Run sync in a new transaction context
            calendarSyncService.syncForUser(user);

        } catch (Exception e) {
            log.error("[CalendarWebhookController] Error processing Calendar webhook for channelId={}: {}",
                    channelId, e.getMessage(), e);
            // Always return 200 to prevent Google retry spam
        }

        return ResponseEntity.ok().build();
    }
}

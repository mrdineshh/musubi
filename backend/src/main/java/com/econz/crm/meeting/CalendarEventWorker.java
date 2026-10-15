package com.econz.crm.meeting;

import com.econz.crm.user.User;
import com.econz.crm.user.UserRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.google.cloud.spring.pubsub.core.PubSubTemplate;
import com.google.cloud.spring.pubsub.support.BasicAcknowledgeablePubsubMessage;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.event.ContextRefreshedEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.util.UUID;

/**
 * Pub/Sub Worker for Google Calendar push notifications.
 *
 * Pipeline flow:
 *   Pub/Sub message
 *     → Parse CalendarNotificationEvent
 *     → Resolve target User & GoogleCalendarWatchState
 *     → Update WatchState.lastNotificationProcessedAt
 *     → Invoke CalendarSyncService.syncForUser(user, CalendarSyncTriggerType.WEBHOOK)
 *     → Phase 3 Incremental Sync fetches changed events from Google Calendar using syncToken
 *     → MeetingService reconciles events, attendees, and CRM associations
 *     → Persist updated sync state and CalendarSyncJob
 *     → Acknowledge (ACK) Pub/Sub message on success
 *
 * Retry & Failure Handling:
 *   - On transient failure: NACKs the message → Pub/Sub redelivers with backoff → DLQ after max attempts.
 *   - On permanent auth error (e.g. session expired): logs warning without retrying endlessly.
 *   - Idempotent: repeated deliveries of the same notification safely invoke incremental sync without duplicates.
 */
@Component
@RequiredArgsConstructor
@Slf4j
public class CalendarEventWorker {

    private final CalendarSyncService calendarSyncService;
    private final GoogleCalendarWatchStateRepository watchStateRepository;
    private final UserRepository userRepository;
    private final ObjectMapper objectMapper;
    private final ObjectProvider<PubSubTemplate> pubSubTemplateProvider;

    @Value("${app.pubsub.enabled:false}")
    private boolean pubsubEnabled;

    @Value("${app.pubsub.pull-enabled:true}")
    private boolean pullEnabled;

    @Value("${app.pubsub.subscription.calendar-processing:calendar-processing-sub}")
    private String subscriptionName;

    /**
     * Subscribe to the Pub/Sub subscription on application startup when Pub/Sub is enabled.
     */
    @EventListener(ContextRefreshedEvent.class)
    public void startSubscriber() {
        if (pubsubEnabled && !pullEnabled) {
            log.info("[CalendarEventWorker] Pull subscriber disabled (app.pubsub.pull-enabled=false) - messages arrive by push");
        } else if (pubsubEnabled) {
            PubSubTemplate template = pubSubTemplateProvider.getIfAvailable();
            if (template != null) {
                log.info("[CalendarEventWorker] Subscribing to Pub/Sub subscription: {}", subscriptionName);
                template.subscribe(subscriptionName, this::handleMessage);
            } else {
                log.warn("[CalendarEventWorker] PubSubTemplate not available despite app.pubsub.enabled=true");
            }
        } else {
            log.debug("[CalendarEventWorker] Pub/Sub subscriber inactive (app.pubsub.enabled=false)");
        }
    }

    /**
     * Handles an incoming Pub/Sub message.
     */
    public void handleMessage(BasicAcknowledgeablePubsubMessage raw) {
        String messageId = raw.getPubsubMessage().getMessageId();
        String data = raw.getPubsubMessage().getData().toStringUtf8();

        log.info("[CalendarEventWorker] Received Pub/Sub calendar notification messageId={}", messageId);

        try {
            processMessageData(data);
            raw.ack();
            log.info("[CalendarEventWorker] Successfully processed and ACKed messageId={}", messageId);
        } catch (Exception ex) {
            log.error("[CalendarEventWorker] Failed to process messageId={}: {}", messageId, ex.getMessage(), ex);
            raw.nack(); // NACK triggers Pub/Sub redelivery with exponential backoff
        }
    }

    /**
     * Parses JSON string and processes the calendar notification.
     */
    public void processMessageData(String json) throws Exception {
        CalendarNotificationEvent event = objectMapper.readValue(json, CalendarNotificationEvent.class);
        processNotification(event);
    }

    /**
     * Core notification processing method.
     * Resolves target user and executes Phase 3 incremental synchronization.
     */
    public void processNotification(CalendarNotificationEvent event) {
        if (event == null || event.getUserId() == null) {
            log.warn("[CalendarEventWorker] Dropping malformed calendar notification: {}", event);
            return;
        }

        UUID userId = event.getUserId();
        log.info("[CalendarEventWorker] Processing notification: notificationId={}, userId={}, channelId={}, resourceState={}",
                event.getNotificationId(), userId, event.getChannelId(), event.getResourceState());

        User user = userRepository.findById(userId).orElse(null);
        if (user == null) {
            log.warn("[CalendarEventWorker] User not found for userId={}. Dropping notification.", userId);
            return;
        }

        // Update watch state lastNotificationProcessedAt
        if (event.getChannelId() != null) {
            watchStateRepository.findByChannelId(event.getChannelId()).ifPresent(watchState -> {
                watchState.setLastNotificationProcessedAt(Instant.now());
                watchStateRepository.save(watchState);
                log.debug("[CalendarEventWorker] Updated lastNotificationProcessedAt for channelId={}", event.getChannelId());
            });
        }

        // Invoke existing Phase 3 incremental synchronization logic
        CalendarSyncService.SyncOutcome outcome = calendarSyncService.syncForUser(user, CalendarSyncTriggerType.WEBHOOK);

        if (!outcome.ok()) {
            if (outcome.error() != null && outcome.error().contains("Re-authorize")) {
                log.warn("[CalendarEventWorker] Sync for userId={} requires re-authorization. Notification completed without retry: {}",
                        userId, outcome.error());
                return; // Permanent auth problem — do not NACK/retry indefinitely
            }
            throw new RuntimeException("Calendar synchronization failed for userId=" + userId + ": " + outcome.error());
        }

        log.info("[CalendarEventWorker] Incremental sync succeeded for userId={}, processed={}",
                userId, outcome.processed());
    }
}

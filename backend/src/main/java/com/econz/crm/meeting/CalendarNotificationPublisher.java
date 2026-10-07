package com.econz.crm.meeting;

import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * Publishes lightweight Calendar push notification events to Google Cloud Pub/Sub.
 *
 * In Cloud Run (app.pubsub.enabled=true):
 *   Publishes JSON payload to the calendar-events Pub/Sub topic asynchronously.
 *
 * In Local Development (app.pubsub.enabled=false):
 *   Dispatches directly to CalendarEventWorker to allow end-to-end local testing without GCP dependencies.
 */
@Component
@RequiredArgsConstructor
@Slf4j
public class CalendarNotificationPublisher {

    private final ObjectMapper objectMapper;
    private final ObjectProvider<CalendarEventWorker> workerProvider;

    @Value("${app.pubsub.enabled:false}")
    private boolean pubsubEnabled;

    @Value("${app.pubsub.project-id:testing-pardhesh}")
    private String projectId;

    @Value("${app.pubsub.topic.calendar-events:calendar-events}")
    private String calendarEventsTopic;

    /**
     * Publishes a CalendarNotificationEvent to the Pub/Sub pipeline.
     */
    public void publishNotification(CalendarNotificationEvent event) {
        if (event == null) return;

        log.info("[CalendarNotificationPublisher] Publishing calendar notification: notificationId={}, userId={}, channelId={}, resourceState={}",
                event.getNotificationId(), event.getUserId(), event.getChannelId(), event.getResourceState());

        if (!pubsubEnabled) {
            log.info("[CalendarNotificationPublisher] Pub/Sub disabled (app.pubsub.enabled=false). Dispatching notification directly to CalendarEventWorker.");
            CalendarEventWorker worker = workerProvider.getIfAvailable();
            if (worker != null) {
                worker.processNotification(event);
            } else {
                log.warn("[CalendarNotificationPublisher] CalendarEventWorker not available for local dispatch.");
            }
            return;
        }

        try {
            String json = objectMapper.writeValueAsString(event);
            Class<?> templateClass = Class.forName("com.google.cloud.spring.pubsub.core.PubSubTemplate");
            Object template = com.econz.crm.outbox.SpringContextHolder.getBean(templateClass);
            String fullTopic = String.format("projects/%s/topics/%s", projectId, calendarEventsTopic);

            var method = templateClass.getMethod("publish", String.class, Object.class);
            var future = method.invoke(template, fullTopic, json);

            var getMethod = future.getClass().getMethod("get");
            String messageId = (String) getMethod.invoke(future);

            log.info("[CalendarNotificationPublisher] Successfully published to Pub/Sub: messageId={} notificationId={}",
                    messageId, event.getNotificationId());
        } catch (Exception ex) {
            log.error("[CalendarNotificationPublisher] Failed to publish calendar notificationId={} to Pub/Sub: {}. Falling back to direct asynchronous worker dispatch.",
                    event.getNotificationId(), ex.getMessage());
            CalendarEventWorker worker = workerProvider.getIfAvailable();
            if (worker != null) {
                java.util.concurrent.CompletableFuture.runAsync(() -> {
                    try {
                        worker.processNotification(event);
                    } catch (Exception workerEx) {
                        log.error("[CalendarNotificationPublisher] Fallback worker dispatch failed for notificationId={}: {}",
                                event.getNotificationId(), workerEx.getMessage(), workerEx);
                    }
                });
            } else {
                log.warn("[CalendarNotificationPublisher] CalendarEventWorker not available for fallback execution.");
            }
        }
    }
}

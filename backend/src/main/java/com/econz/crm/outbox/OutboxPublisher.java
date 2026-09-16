package com.econz.crm.outbox;

import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;

/**
 * Scheduled Outbox Publisher — reads PENDING outbox events and publishes them
 * to Google Pub/Sub asynchronously, outside the original business transaction.
 *
 * Design decisions:
 *  - Runs every 5 seconds (fixedDelay ensures no overlap between invocations).
 *  - Uses {@code FOR UPDATE SKIP LOCKED} via the repository to support
 *    concurrent Cloud Run replicas without double-publishing.
 *  - Only marks an event PUBLISHED after the Pub/Sub publish confirms.
 *  - Records attempts and last_error on failure.
 *  - Applies exponential back-off: next retry = now + min(attempts² × 10s, 600s).
 *  - After {@code maxAttempts}, marks the event DEAD (traceable; not deleted).
 *  - Guarded by {@code app.pubsub.enabled} — safe to run locally with it false.
 */
@Component
@RequiredArgsConstructor
@Slf4j
public class OutboxPublisher {

    private final OutboxEventRepository outboxEventRepository;
    private final ObjectMapper objectMapper;

    @Value("${app.pubsub.enabled:false}")
    private boolean pubsubEnabled;

    @Value("${app.pubsub.project-id:testing-pardhesh}")
    private String projectId;

    @Value("${app.pubsub.topic.crm-events:crm-events}")
    private String crmEventsTopic;

    @Value("${app.pubsub.publisher.batch-size:100}")
    private int batchSize;

    @Value("${app.pubsub.publisher.max-attempts:10}")
    private int maxAttempts;

    /**
     * Poll and publish pending outbox events every 5 seconds.
     * fixedDelay (not fixedRate) ensures no concurrent invocations within one instance.
     */
    @Scheduled(fixedDelayString = "${app.pubsub.publisher.poll-delay-ms:5000}")
    @Transactional
    public void publishPendingEvents() {
        if (!pubsubEnabled) {
            // Pub/Sub disabled locally — events accumulate in outbox_events
            // and will be published once PUBSUB_ENABLED=true in Cloud Run.
            return;
        }

        List<OutboxEvent> batch = outboxEventRepository.findPendingForPublishing(
                LocalDateTime.now(), batchSize);

        if (batch.isEmpty()) return;

        log.debug("[OutboxPublisher] Processing batch of {} pending event(s)", batch.size());

        for (OutboxEvent event : batch) {
            publishOne(event);
        }
    }

    // ── Publisher helpers ──────────────────────────────────────────────────────
    public void publishOne(OutboxEvent event) {
        try {
            String messageJson = objectMapper.writeValueAsString(event.getPayload());
            doPublish(messageJson, event);

            event.setStatus(OutboxEventStatus.PUBLISHED);
            event.setPublishedAt(LocalDateTime.now());
            outboxEventRepository.save(event);

            log.info("[OutboxPublisher] Published eventId={} type={} aggregateId={}",
                    event.getEventId(), event.getEventType(), event.getAggregateId());

        } catch (Exception ex) {
            handlePublishFailure(event, ex);
        }
    }

    /**
     * Publish one JSON message to the crm-events topic using the Spring Cloud GCP
     * PubSubTemplate. The template bean is conditionally created only when
     * app.pubsub.enabled=true (see PubSubConfig).
     *
     * This method is invoked reflectively via the Spring context to avoid a hard
     * compile-time dependency on PubSubTemplate when running locally.
     */
    private void doPublish(String messageJson, OutboxEvent event) throws Exception {
        // Obtain the PubSubTemplate from the application context at runtime.
        // This avoids a hard dependency when pubsubEnabled=false (local dev).
        try {
            Class<?> templateClass = Class.forName(
                    "com.google.cloud.spring.pubsub.core.PubSubTemplate");
            Object template = SpringContextHolder.getBean(templateClass);
            String fullTopic = String.format("projects/%s/topics/%s", projectId, crmEventsTopic);

            // PubSubTemplate.publish(topic, payload) returns a ListenableFuture<String>
            var method = templateClass.getMethod("publish", String.class, Object.class);
            var future = method.invoke(template, fullTopic, messageJson);

            // Block on the future to get confirmation before marking PUBLISHED
            var getMethod = future.getClass().getMethod("get");
            String messageId = (String) getMethod.invoke(future);

            log.debug("[OutboxPublisher] Pub/Sub messageId={} for eventId={}", messageId, event.getEventId());
        } catch (ClassNotFoundException e) {
            throw new IllegalStateException(
                    "PubSubTemplate not on classpath — is spring-cloud-gcp-starter-pubsub included?", e);
        }
    }

    private void handlePublishFailure(OutboxEvent event, Exception ex) {
        int newAttempts = event.getAttempts() + 1;
        event.setAttempts(newAttempts);

        Throwable root = ex;
        while (root.getCause() != null && root.getCause() != root) {
            root = root.getCause();
        }
        String errorMsg = root.getMessage() != null ? root.getMessage() : root.getClass().getSimpleName();
        event.setLastError(truncate(errorMsg, 1000));

        if (newAttempts >= maxAttempts) {
            event.setStatus(OutboxEventStatus.DEAD);
            log.error("[OutboxPublisher] Event reached DEAD state after {} attempts. " +
                            "eventId={} type={} aggregateId={} lastError={}",
                    newAttempts, event.getEventId(), event.getEventType(),
                    event.getAggregateId(), errorMsg);
        } else {
            // Exponential back-off: min(attempts² × 10s, 600s)
            long backoffSeconds = Math.min((long) newAttempts * newAttempts * 10L, 600L);
            event.setStatus(OutboxEventStatus.FAILED);
            event.setAvailableAt(LocalDateTime.now().plusSeconds(backoffSeconds));
            log.warn("[OutboxPublisher] Publish failed (attempt {}/{}). " +
                            "eventId={} type={} nextRetry=+{}s error={}",
                    newAttempts, maxAttempts, event.getEventId(),
                    event.getEventType(), backoffSeconds, errorMsg);
        }

        outboxEventRepository.save(event);
    }

    private String truncate(String s, int max) {
        if (s == null) return null;
        return s.length() <= max ? s : s.substring(0, max);
    }
}

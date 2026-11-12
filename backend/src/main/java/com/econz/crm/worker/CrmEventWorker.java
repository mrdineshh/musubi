package com.econz.crm.worker;

import com.econz.crm.event.CrmEventEnvelope;
import com.econz.crm.event.CrmEventType;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.google.cloud.spring.pubsub.core.PubSubTemplate;
import com.google.cloud.spring.pubsub.support.BasicAcknowledgeablePubsubMessage;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.event.ContextRefreshedEvent;
import org.springframework.context.event.EventListener;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.util.UUID;

/**
 * Pull-based Pub/Sub worker for the {@code activity-processing-sub} subscription.
 *
 * Only instantiated when {@code app.pubsub.enabled=true} (Cloud Run).
 * In local development (default: false) this bean is skipped entirely.
 *
 * Worker flow per message:
 *  1. Deserialise JSON → CrmEventEnvelope
 *  2. Validate envelope fields
 *  3. Check idempotency (processed_events table)
 *  4. Process event (log + dispatch to handlers — real handlers added in Phase 7+)
 *  5. Insert processed_events row
 *  6. ACK message
 *
 * On any unhandled exception:
 *  - Do NOT insert processed_events (event is not marked done)
 *  - NACK the message → Pub/Sub will redeliver
 *  - After maxDeliveryAttempts (configured on the subscription) → DLQ
 */
@Component
@ConditionalOnProperty(name = "app.pubsub.enabled", havingValue = "true")
@RequiredArgsConstructor
@Slf4j
public class CrmEventWorker {

    private static final String CONSUMER_NAME = "activity-processing-sub";

    private final PubSubTemplate pubSubTemplate;
    private final ProcessedEventRepository processedEventRepository;
    private final ObjectMapper objectMapper;
    private final com.econz.crm.meeting.CalendarCommandWorker calendarCommandWorker;

    @Value("${app.pubsub.pull-enabled:true}")
    private boolean pullEnabled;

    @Value("${app.pubsub.subscription.activity-processing:activity-processing-sub}")
    private String subscriptionName;

    /**
     * Register the pull subscriber once the application context is fully ready.
     * Using ContextRefreshedEvent avoids startup ordering issues with other beans.
     */
    @EventListener(ContextRefreshedEvent.class)
    public void startSubscriber() {
        if (!pullEnabled) {
            log.info("[CrmEventWorker] Pull subscriber disabled (app.pubsub.pull-enabled=false) - messages arrive by push");
            return;
        }
        log.info("[CrmEventWorker] Subscribing to Pub/Sub subscription: {}", subscriptionName);
        pubSubTemplate.subscribe(subscriptionName, this::handleMessage);
    }

    // ── Message handler ────────────────────────────────────────────────────────

    private void handleMessage(BasicAcknowledgeablePubsubMessage raw) {
        String messageId = raw.getPubsubMessage().getMessageId();
        String data = raw.getPubsubMessage().getData().toStringUtf8();

        log.debug("[CrmEventWorker] Received Pub/Sub message messageId={}", messageId);

        try {
            processMessage(data);
            raw.ack();
            log.debug("[CrmEventWorker] ACKed messageId={}", messageId);
        } catch (Exception ex) {
            log.error("[CrmEventWorker] Failed to process messageId={}: {}", messageId, ex.getMessage(), ex);
            raw.nack();  // triggers Pub/Sub redelivery; eventually → DLQ
        }
    }

    @Transactional
    public void processMessage(String data) throws Exception {
        // 1. Deserialise
        CrmEventEnvelope envelope = objectMapper.readValue(data, CrmEventEnvelope.class);

        if (envelope.getEventId() == null || envelope.getEventType() == null) {
            log.warn("[CrmEventWorker] Dropping malformed event (missing eventId or eventType): {}", data);
            return;  // ACK malformed messages to avoid DLQ flooding
        }

        UUID eventId = envelope.getEventId();
        log.info("[CrmEventWorker] Processing eventId={} type={} aggregateId={}",
                eventId, envelope.getEventType(), envelope.getAggregateId());

        // 2. Idempotency check
        if (processedEventRepository.existsByEventIdAndConsumerName(eventId, CONSUMER_NAME)) {
            log.info("[CrmEventWorker] Duplicate event detected — skipping. eventId={} consumer={}",
                    eventId, CONSUMER_NAME);
            return;  // safe to ACK; no business effect
        }

        // 3. Dispatch to event-specific handler
        dispatch(envelope);

        // 4. Mark as processed (INSERT — unique constraint prevents duplicates)
        try {
            processedEventRepository.save(ProcessedEvent.builder()
                    .eventId(eventId)
                    .consumerName(CONSUMER_NAME)
                    .build());
        } catch (DataIntegrityViolationException ex) {
            // Another instance inserted the row between our check and insert (rare race).
            // Log and continue — idempotency is preserved.
            log.info("[CrmEventWorker] Race-condition duplicate on eventId={} — idempotency safe, continuing", eventId);
        }

        log.info("[CrmEventWorker] Successfully processed eventId={} type={}",
                eventId, envelope.getEventType());
    }

    // ── Event dispatcher ───────────────────────────────────────────────────────

    /**
     * Route each event type to its handler.
     *
     * Phase 6 foundation: all handlers log the event. Real business effects
     * (e.g. sending notifications, updating analytics) will be added in Phase 7+.
     */
    private void dispatch(CrmEventEnvelope envelope) {
        String type = envelope.getEventType();
        log.info("[CrmEventWorker] Dispatching event type={} aggregateType={} aggregateId={}",
                type, envelope.getAggregateType(), envelope.getAggregateId());

        switch (type) {
            case "COMPANY_CREATED", "COMPANY_UPDATED", "COMPANY_DELETED" ->
                    handleCompanyEvent(envelope);
            case "CONTACT_CREATED", "CONTACT_UPDATED", "CONTACT_DELETED" ->
                    handleContactEvent(envelope);
            case "DEAL_CREATED", "DEAL_UPDATED", "DEAL_DELETED" ->
                    handleDealEvent(envelope);
            case "ACTIVITY_CREATED", "ACTIVITY_UPDATED", "ACTIVITY_DELETED" ->
                    handleActivityEvent(envelope);
            case "ASSOCIATION_CREATED", "ASSOCIATION_DELETED" ->
                    handleAssociationEvent(envelope);
            case "CUSTOM_PROPERTY_CREATED", "CUSTOM_PROPERTY_UPDATED",
                    "CUSTOM_PROPERTY_DELETED", "CUSTOM_PROPERTY_VALUE_UPDATED" ->
                    handleCustomPropertyEvent(envelope);
            case "EMAIL_SENT" ->
                    handleEmailSentEvent(envelope);
            case "MEETING_CREATED", "MEETING_UPDATED", "MEETING_CANCELLED" ->
                    calendarCommandWorker.processMeetingCommand(envelope);
            default -> {
                // Most email events (received, thread created, stored, ...) are published for future consumers and nothing
                // reacts to them yet. That is normal, not a problem, so it is only noted at debug level. A type that is not
                // in CrmEventType at all is still worth a warning: it means a typo or a version mismatch.
                if (isKnownType(type)) {
                    log.debug("[CrmEventWorker] Event type='{}' has no consumer yet; nothing to do", type);
                } else {
                    log.warn("[CrmEventWorker] Unknown event type='{}' — not a CrmEventType", type);
                }
            }
        }
    }

    private static boolean isKnownType(String type) {
        for (CrmEventType t : CrmEventType.values()) {
            if (t.name().equals(type)) return true;
        }
        return false;
    }

    // ── Handlers (Phase 6 foundation — real effects added in future phases) ────

    private void handleCompanyEvent(CrmEventEnvelope e) {
        log.info("[CrmEventWorker][COMPANY] type={} companyId={}", e.getEventType(), e.getAggregateId());
    }

    private void handleContactEvent(CrmEventEnvelope e) {
        log.info("[CrmEventWorker][CONTACT] type={} contactId={}", e.getEventType(), e.getAggregateId());
    }

    private void handleDealEvent(CrmEventEnvelope e) {
        log.info("[CrmEventWorker][DEAL] type={} dealId={}", e.getEventType(), e.getAggregateId());
    }

    private void handleActivityEvent(CrmEventEnvelope e) {
        log.info("[CrmEventWorker][ACTIVITY] type={} activityId={}", e.getEventType(), e.getAggregateId());
    }

    private void handleAssociationEvent(CrmEventEnvelope e) {
        log.info("[CrmEventWorker][ASSOCIATION] type={} payload={}", e.getEventType(), e.getPayload());
    }

    private void handleCustomPropertyEvent(CrmEventEnvelope e) {
        log.info("[CrmEventWorker][CUSTOM_PROPERTY] type={} id={}", e.getEventType(), e.getAggregateId());
    }

    private void handleEmailSentEvent(CrmEventEnvelope e) {
        log.info("[CrmEventWorker][EMAIL_SENT] activityId={} to={}", e.getAggregateId(),
                e.getPayload() != null ? e.getPayload().get("emailTo") : "?");
    }
}

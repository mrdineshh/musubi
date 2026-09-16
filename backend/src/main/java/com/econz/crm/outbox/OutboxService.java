package com.econz.crm.outbox;

import com.econz.crm.event.CrmEventEnvelope;
import com.econz.crm.event.CrmEventFactory;
import com.econz.crm.event.CrmEventType;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.util.UUID;

/**
 * Appends an event to the transactional outbox.
 *
 * This service must always be called from within an active
 * {@code @Transactional} context (the caller's existing transaction).
 * The outbox row is committed atomically with the business data —
 * if the caller's transaction rolls back, the outbox row is also rolled back.
 *
 * IMPORTANT: Do NOT annotate this class or its methods with @Transactional.
 * It must participate in the caller's transaction, not start a new one.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class OutboxService {

    private final OutboxEventRepository outboxEventRepository;
    private final CrmEventFactory eventFactory;

    /**
     * Build a {@link CrmEventEnvelope} and write it to the outbox within the
     * caller's active transaction.
     *
     * @param eventType     the semantic event type
     * @param aggregateType the CRM object class (e.g. "COMPANY")
     * @param aggregateId   UUID of the affected domain record
     * @param actorUserId   UUID of the actor, or null for system events
     * @param payloadObject serialisable payload object (must not contain secrets)
     */
    public void appendEvent(
            CrmEventType eventType,
            String aggregateType,
            UUID aggregateId,
            UUID actorUserId,
            Object payloadObject) {

        CrmEventEnvelope envelope = eventFactory.build(
                eventType, aggregateType, aggregateId, actorUserId, payloadObject);

        OutboxEvent outboxEvent = OutboxEvent.builder()
                .eventId(envelope.getEventId())
                .eventType(envelope.getEventType())
                .aggregateType(aggregateType)
                .aggregateId(aggregateId)
                .payload(eventFactory.toMap(envelope))
                .status(OutboxEventStatus.PENDING)
                .build();

        outboxEventRepository.save(outboxEvent);

        log.debug("[Outbox] Appended event eventId={} type={} aggregateId={}",
                envelope.getEventId(), eventType, aggregateId);
    }
}

package com.econz.crm.event;

import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;

/**
 * Builds {@link CrmEventEnvelope} instances consistently across all service calls.
 *
 * Each envelope gets a newly generated eventId that is stored in the outbox row
 * and remains the same across all Pub/Sub publish retries. Consumers use this
 * eventId for idempotency checking.
 */
@Component
@Slf4j
public class CrmEventFactory {

    private final ObjectMapper objectMapper;

    public CrmEventFactory(ObjectMapper objectMapper) {
        this.objectMapper = (objectMapper != null ? objectMapper.copy() : new ObjectMapper())
                .findAndRegisterModules();
    }

    /**
     * Build a complete event envelope ready for serialisation into the outbox.
     *
     * @param eventType     the {@link CrmEventType} describing the operation
     * @param aggregateType the CRM object class (e.g. "COMPANY")
     * @param aggregateId   the UUID of the affected record
     * @param actorUserId   UUID of the authenticated user, or null for system events
     * @param payloadObject any serialisable object containing domain-specific data
     * @return a fully-populated {@link CrmEventEnvelope}
     */
    public CrmEventEnvelope build(
            CrmEventType eventType,
            String aggregateType,
            UUID aggregateId,
            UUID actorUserId,
            Object payloadObject) {

        @SuppressWarnings("unchecked")
        Map<String, Object> payloadMap = objectMapper.convertValue(payloadObject, Map.class);

        return CrmEventEnvelope.builder()
                .eventId(UUID.randomUUID())
                .eventType(eventType.name())
                .version(1)
                .occurredAt(Instant.now())
                .aggregateType(aggregateType)
                .aggregateId(aggregateId)
                .actorUserId(actorUserId)
                .payload(payloadMap)
                .build();
    }

    /**
     * Convert a {@link CrmEventEnvelope} to a {@code Map<String, Object>}
     * suitable for JSONB storage in the outbox.
     */
    @SuppressWarnings("unchecked")
    public Map<String, Object> toMap(CrmEventEnvelope envelope) {
        return objectMapper.convertValue(envelope, Map.class);
    }
}

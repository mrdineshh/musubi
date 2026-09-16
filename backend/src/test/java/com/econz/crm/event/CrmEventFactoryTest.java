package com.econz.crm.event;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

class CrmEventFactoryTest {

    private CrmEventFactory factory;

    @BeforeEach
    void setUp() {
        factory = new CrmEventFactory(new ObjectMapper());
    }

    @Test
    void testBuildEnvelope() {
        UUID aggregateId = UUID.randomUUID();
        UUID actorUserId = UUID.randomUUID();
        Map<String, Object> payload = Map.of("companyName", "Econz Tech");

        CrmEventEnvelope envelope = factory.build(
                CrmEventType.COMPANY_CREATED,
                "COMPANY",
                aggregateId,
                actorUserId,
                payload
        );

        assertNotNull(envelope);
        assertNotNull(envelope.getEventId());
        assertEquals(CrmEventType.COMPANY_CREATED.name(), envelope.getEventType());
        assertEquals(1, envelope.getVersion());
        assertEquals("COMPANY", envelope.getAggregateType());
        assertEquals(aggregateId, envelope.getAggregateId());
        assertEquals(actorUserId, envelope.getActorUserId());
        assertNotNull(envelope.getOccurredAt());
        assertEquals(payload, envelope.getPayload());
    }

    @Test
    void testToMap() {
        UUID aggregateId = UUID.randomUUID();
        CrmEventEnvelope envelope = factory.build(
                CrmEventType.DEAL_CREATED,
                "DEAL",
                aggregateId,
                null,
                Map.of("dealName", "Big Enterprise Deal")
        );

        Map<String, Object> map = factory.toMap(envelope);
        assertNotNull(map);
        assertEquals(envelope.getEventId().toString(), map.get("eventId"));
        assertEquals("DEAL_CREATED", map.get("eventType"));
        assertEquals("DEAL", map.get("aggregateType"));
    }
}

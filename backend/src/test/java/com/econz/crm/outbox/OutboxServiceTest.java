package com.econz.crm.outbox;

import com.econz.crm.event.CrmEventFactory;
import com.econz.crm.event.CrmEventType;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class OutboxServiceTest {

    @Mock
    private OutboxEventRepository outboxEventRepository;

    private CrmEventFactory eventFactory;
    private OutboxService outboxService;

    @BeforeEach
    void setUp() {
        eventFactory = new CrmEventFactory(new ObjectMapper());
        outboxService = new OutboxService(outboxEventRepository, eventFactory);
    }

    @Test
    void testAppendEvent() {
        UUID aggregateId = UUID.randomUUID();
        UUID actorUserId = UUID.randomUUID();
        Map<String, Object> payload = Map.of("name", "Test Item");

        outboxService.appendEvent(
                CrmEventType.ACTIVITY_CREATED,
                "ACTIVITY",
                aggregateId,
                actorUserId,
                payload
        );

        ArgumentCaptor<OutboxEvent> captor = ArgumentCaptor.forClass(OutboxEvent.class);
        verify(outboxEventRepository, times(1)).save(captor.capture());

        OutboxEvent saved = captor.getValue();
        assertNotNull(saved);
        assertNotNull(saved.getEventId());
        assertEquals("ACTIVITY_CREATED", saved.getEventType());
        assertEquals("ACTIVITY", saved.getAggregateType());
        assertEquals(aggregateId, saved.getAggregateId());
        assertEquals(OutboxEventStatus.PENDING, saved.getStatus());
        assertNotNull(saved.getPayload());
    }
}

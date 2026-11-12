package com.econz.crm.worker;

import com.econz.crm.event.CrmEventEnvelope;
import com.econz.crm.event.CrmEventType;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.google.cloud.spring.pubsub.core.PubSubTemplate;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class CrmEventWorkerTest {

    @Mock
    private PubSubTemplate pubSubTemplate;

    @Mock
    private ProcessedEventRepository processedEventRepository;

    @Mock
    private com.econz.crm.meeting.CalendarCommandWorker calendarCommandWorker;

    private ObjectMapper objectMapper;
    private CrmEventWorker worker;

    @BeforeEach
    void setUp() {
        objectMapper = new ObjectMapper().findAndRegisterModules();
        worker = new CrmEventWorker(pubSubTemplate, processedEventRepository, objectMapper, calendarCommandWorker);
    }

    @Test
    void testProcessMessage_FirstTime_Success() throws Exception {
        UUID eventId = UUID.randomUUID();
        UUID companyId = UUID.randomUUID();

        CrmEventEnvelope envelope = CrmEventEnvelope.builder()
                .eventId(eventId)
                .eventType(CrmEventType.COMPANY_CREATED.name())
                .version(1)
                .occurredAt(Instant.now())
                .aggregateType("COMPANY")
                .aggregateId(companyId)
                .payload(Map.of("companyName", "Econz Tech"))
                .build();

        String json = objectMapper.writeValueAsString(envelope);

        when(processedEventRepository.existsByEventIdAndConsumerName(eventId, "activity-processing-sub"))
                .thenReturn(false);

        worker.processMessage(json);

        ArgumentCaptor<ProcessedEvent> captor = ArgumentCaptor.forClass(ProcessedEvent.class);
        verify(processedEventRepository, times(1)).save(captor.capture());

        ProcessedEvent saved = captor.getValue();
        assertEquals(eventId, saved.getEventId());
        assertEquals("activity-processing-sub", saved.getConsumerName());
    }

    @Test
    void testProcessMessage_Duplicate_Skipped() throws Exception {
        UUID eventId = UUID.randomUUID();

        CrmEventEnvelope envelope = CrmEventEnvelope.builder()
                .eventId(eventId)
                .eventType(CrmEventType.COMPANY_CREATED.name())
                .version(1)
                .occurredAt(Instant.now())
                .aggregateType("COMPANY")
                .aggregateId(UUID.randomUUID())
                .payload(Map.of())
                .build();

        String json = objectMapper.writeValueAsString(envelope);

        when(processedEventRepository.existsByEventIdAndConsumerName(eventId, "activity-processing-sub"))
                .thenReturn(true);

        worker.processMessage(json);

        // Should NOT call save when already processed (idempotency guard)
        verify(processedEventRepository, never()).save(any(ProcessedEvent.class));
        verify(calendarCommandWorker, never()).processMeetingCommand(any());
    }

    @Test
    void testProcessMessage_MeetingCreated_DispatchesToCalendarWorker() throws Exception {
        UUID eventId = UUID.randomUUID();
        UUID meetingId = UUID.randomUUID();

        CrmEventEnvelope envelope = CrmEventEnvelope.builder()
                .eventId(eventId)
                .eventType("MEETING_CREATED")
                .version(1)
                .occurredAt(Instant.now())
                .aggregateType("MEETING")
                .aggregateId(meetingId)
                .payload(Map.of("title", "Demo Call", "source", "CRM"))
                .build();

        String json = objectMapper.writeValueAsString(envelope);

        when(processedEventRepository.existsByEventIdAndConsumerName(eventId, "activity-processing-sub"))
                .thenReturn(false);

        worker.processMessage(json);

        verify(calendarCommandWorker, times(1)).processMeetingCommand(any(CrmEventEnvelope.class));
        verify(processedEventRepository, times(1)).save(any(ProcessedEvent.class));
    }

    @Test
    void anEventNobodyReactsToYetIsStillMarkedAsProcessed() throws Exception {
        for (CrmEventType type : new CrmEventType[] {CrmEventType.EMAIL_RECEIVED, CrmEventType.EMAIL_THREAD_CREATED}) {
            UUID eventId = UUID.randomUUID();
            CrmEventEnvelope envelope = CrmEventEnvelope.builder()
                    .eventId(eventId).eventType(type.name()).version(1).occurredAt(Instant.now())
                    .aggregateType("ACTIVITY").aggregateId(UUID.randomUUID()).payload(Map.of()).build();
            when(processedEventRepository.existsByEventIdAndConsumerName(eventId, "activity-processing-sub")).thenReturn(false);

            worker.processMessage(objectMapper.writeValueAsString(envelope));

            verify(processedEventRepository).save(org.mockito.ArgumentMatchers.argThat(p -> p.getEventId().equals(eventId)));
        }
    }
}

package com.econz.crm.meeting;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.Spy;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.Instant;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
public class CalendarNotificationPublisherTest {

    @Mock
    private ObjectProvider<CalendarEventWorker> workerProvider;

    @Mock
    private CalendarEventWorker worker;

    @Spy
    private ObjectMapper objectMapper = new ObjectMapper().findAndRegisterModules();

    @InjectMocks
    private CalendarNotificationPublisher publisher;

    private CalendarNotificationEvent sampleEvent;

    @BeforeEach
    void setUp() {
        sampleEvent = CalendarNotificationEvent.builder()
                .notificationId(UUID.randomUUID())
                .userId(UUID.randomUUID())
                .calendarId("primary")
                .channelId("channel-123")
                .resourceId("res-456")
                .resourceState("exists")
                .messageNumber("99")
                .receivedAt(Instant.now())
                .build();
    }

    @Test
    @DisplayName("publishNotification - null event is safely ignored")
    void testPublishNotificationNull() {
        assertDoesNotThrow(() -> publisher.publishNotification(null));
        verifyNoInteractions(workerProvider);
    }

    @Test
    @DisplayName("publishNotification - dispatches directly to worker when Pub/Sub is disabled locally")
    void testPublishNotificationLocalFallback() {
        ReflectionTestUtils.setField(publisher, "pubsubEnabled", false);
        when(workerProvider.getIfAvailable()).thenReturn(worker);

        publisher.publishNotification(sampleEvent);

        verify(worker).processNotification(sampleEvent);
    }
}

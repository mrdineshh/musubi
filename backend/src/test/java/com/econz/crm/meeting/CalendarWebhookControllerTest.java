package com.econz.crm.meeting;

import com.econz.crm.user.User;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.ResponseEntity;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
public class CalendarWebhookControllerTest {

    @Mock
    private GoogleCalendarWatchStateRepository watchStateRepository;

    @Mock
    private CalendarNotificationPublisher notificationPublisher;

    @InjectMocks
    private CalendarWebhookController controller;

    private User testUser;
    private GoogleCalendarWatchState watchState;

    @BeforeEach
    void setUp() {
        testUser = User.builder()
                .id(UUID.randomUUID())
                .name("Test User")
                .email("test@econz.net")
                .build();

        watchState = GoogleCalendarWatchState.builder()
                .id(UUID.randomUUID())
                .user(testUser)
                .calendarId("primary")
                .channelId("channel-uuid-123")
                .resourceId("resource-123")
                .token("verification-token-xyz")
                .watchExpiry(Instant.now().plusSeconds(3600))
                .watchActive(true)
                .watchStatus(WatchStatus.ACTIVE)
                .build();
    }

    @Test
    @DisplayName("handleWebhook - ignores sync ping")
    void testHandleWebhookSyncPing() {
        ResponseEntity<Void> resp = controller.handleWebhook(
                "channel-uuid-123", "verification-token-xyz", "sync", "resource-123", "1");

        assertEquals(200, resp.getStatusCode().value());
        verifyNoInteractions(watchStateRepository, notificationPublisher);
    }

    @Test
    @DisplayName("handleWebhook - skips safely when channelId is missing")
    void testHandleWebhookMissingChannelId() {
        ResponseEntity<Void> resp = controller.handleWebhook(
                null, "token", "exists", "resource-123", "2");

        assertEquals(200, resp.getStatusCode().value());
        verifyNoInteractions(watchStateRepository, notificationPublisher);
    }

    @Test
    @DisplayName("handleWebhook - skips safely when channel is unknown")
    void testHandleWebhookUnknownChannel() {
        when(watchStateRepository.findByChannelId("unknown-channel")).thenReturn(Optional.empty());

        ResponseEntity<Void> resp = controller.handleWebhook(
                "unknown-channel", "token", "exists", "resource-123", "3");

        assertEquals(200, resp.getStatusCode().value());
        verify(watchStateRepository).findByChannelId("unknown-channel");
        verifyNoInteractions(notificationPublisher);
    }

    @Test
    @DisplayName("handleWebhook - rejects token mismatch without publishing message")
    void testHandleWebhookTokenMismatch() {
        when(watchStateRepository.findByChannelId("channel-uuid-123")).thenReturn(Optional.of(watchState));

        ResponseEntity<Void> resp = controller.handleWebhook(
                "channel-uuid-123", "wrong-token", "exists", "resource-123", "4");

        assertEquals(200, resp.getStatusCode().value());
        verify(watchStateRepository).findByChannelId("channel-uuid-123");
        verifyNoInteractions(notificationPublisher);
    }

    @Test
    @DisplayName("handleWebhook - a request WITHOUT the channel token is rejected (token is mandatory)")
    void testHandleWebhookMissingToken() {
        when(watchStateRepository.findByChannelId("channel-uuid-123")).thenReturn(Optional.of(watchState));

        ResponseEntity<Void> resp = controller.handleWebhook(
                "channel-uuid-123", null, "exists", "resource-123", "5");

        assertEquals(200, resp.getStatusCode().value());
        verify(watchStateRepository, never()).save(any());
        verifyNoInteractions(notificationPublisher);
    }

    @Test
    @DisplayName("handleWebhook - validates token, updates received timestamp, and publishes to Pub/Sub")
    void testHandleWebhookValidPush() {
        when(watchStateRepository.findByChannelId("channel-uuid-123")).thenReturn(Optional.of(watchState));

        ResponseEntity<Void> resp = controller.handleWebhook(
                "channel-uuid-123", "verification-token-xyz", "exists", "resource-123", "42");

        assertEquals(200, resp.getStatusCode().value());
        verify(watchStateRepository).save(watchState);
        assertNotNull(watchState.getLastNotificationReceivedAt());

        ArgumentCaptor<CalendarNotificationEvent> eventCaptor = ArgumentCaptor.forClass(CalendarNotificationEvent.class);
        verify(notificationPublisher).publishNotification(eventCaptor.capture());

        CalendarNotificationEvent event = eventCaptor.getValue();
        assertNotNull(event.getNotificationId());
        assertEquals(testUser.getId(), event.getUserId());
        assertEquals("primary", event.getCalendarId());
        assertEquals("channel-uuid-123", event.getChannelId());
        assertEquals("resource-123", event.getResourceId());
        assertEquals("exists", event.getResourceState());
        assertEquals("42", event.getMessageNumber());
        assertNotNull(event.getReceivedAt());
    }
}

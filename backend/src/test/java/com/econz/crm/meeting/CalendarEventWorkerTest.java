package com.econz.crm.meeting;

import com.econz.crm.user.User;
import com.econz.crm.user.UserRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.google.cloud.spring.pubsub.support.BasicAcknowledgeablePubsubMessage;
import com.google.pubsub.v1.PubsubMessage;
import com.google.protobuf.ByteString;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.Spy;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
public class CalendarEventWorkerTest {

    @Mock
    private CalendarSyncService calendarSyncService;

    @Mock
    private GoogleCalendarWatchStateRepository watchStateRepository;

    @Mock
    private UserRepository userRepository;

    @Spy
    private ObjectMapper objectMapper = new ObjectMapper().findAndRegisterModules();

    @InjectMocks
    private CalendarEventWorker worker;

    private User testUser;
    private GoogleCalendarWatchState watchState;
    private CalendarNotificationEvent notificationEvent;

    @BeforeEach
    void setUp() {
        testUser = User.builder()
                .id(UUID.randomUUID())
                .name("Worker Test User")
                .email("worker@econz.net")
                .isActive(true)
                .build();

        watchState = GoogleCalendarWatchState.builder()
                .id(UUID.randomUUID())
                .user(testUser)
                .calendarId("primary")
                .channelId("channel-abc-123")
                .watchActive(true)
                .watchStatus(WatchStatus.ACTIVE)
                .build();

        notificationEvent = CalendarNotificationEvent.builder()
                .notificationId(UUID.randomUUID())
                .userId(testUser.getId())
                .calendarId("primary")
                .channelId("channel-abc-123")
                .resourceId("res-xyz-789")
                .resourceState("exists")
                .messageNumber("101")
                .receivedAt(Instant.now())
                .build();
    }

    @Test
    @DisplayName("processNotification - resolves user, updates watchState timestamp, and invokes Phase 3 incremental sync")
    void testProcessNotificationSuccess() {
        when(userRepository.findById(testUser.getId())).thenReturn(Optional.of(testUser));
        when(watchStateRepository.findByChannelId("channel-abc-123")).thenReturn(Optional.of(watchState));
        when(calendarSyncService.syncForUser(testUser, CalendarSyncTriggerType.WEBHOOK))
                .thenReturn(CalendarSyncService.SyncOutcome.success(4));

        worker.processNotification(notificationEvent);

        verify(watchStateRepository).save(watchState);
        assertNotNull(watchState.getLastNotificationProcessedAt());
        verify(calendarSyncService).syncForUser(testUser, CalendarSyncTriggerType.WEBHOOK);
    }

    @Test
    @DisplayName("processNotification - skips gracefully when user is not found in CRM")
    void testProcessNotificationUserNotFound() {
        when(userRepository.findById(testUser.getId())).thenReturn(Optional.empty());

        worker.processNotification(notificationEvent);

        verify(calendarSyncService, never()).syncForUser(any(), any());
    }

    @Test
    @DisplayName("processNotification - handles reauth error without throwing exception to avoid endless retries")
    void testProcessNotificationReauthRequired() {
        when(userRepository.findById(testUser.getId())).thenReturn(Optional.of(testUser));
        when(watchStateRepository.findByChannelId("channel-abc-123")).thenReturn(Optional.of(watchState));
        when(calendarSyncService.syncForUser(testUser, CalendarSyncTriggerType.WEBHOOK))
                .thenReturn(CalendarSyncService.SyncOutcome.failure("Google session expired. Re-authorize Google to sync."));

        // Must complete without throwing
        assertDoesNotThrow(() -> worker.processNotification(notificationEvent));
        verify(calendarSyncService).syncForUser(testUser, CalendarSyncTriggerType.WEBHOOK);
    }

    @Test
    @DisplayName("processNotification - throws exception on transient sync error to trigger Pub/Sub NACK")
    void testProcessNotificationTransientError() {
        when(userRepository.findById(testUser.getId())).thenReturn(Optional.of(testUser));
        when(watchStateRepository.findByChannelId("channel-abc-123")).thenReturn(Optional.of(watchState));
        when(calendarSyncService.syncForUser(testUser, CalendarSyncTriggerType.WEBHOOK))
                .thenReturn(CalendarSyncService.SyncOutcome.failure("Connection timed out"));

        RuntimeException ex = assertThrows(RuntimeException.class, () -> worker.processNotification(notificationEvent));
        assertTrue(ex.getMessage().contains("Connection timed out"));
    }

    @Test
    @DisplayName("handleMessage - acks message on successful processing")
    void testHandleMessageAck() throws Exception {
        BasicAcknowledgeablePubsubMessage message = mock(BasicAcknowledgeablePubsubMessage.class);
        PubsubMessage pubsubMessage = mock(PubsubMessage.class);
        String json = objectMapper.writeValueAsString(notificationEvent);

        when(message.getPubsubMessage()).thenReturn(pubsubMessage);
        when(pubsubMessage.getMessageId()).thenReturn("msg-1001");
        when(pubsubMessage.getData()).thenReturn(ByteString.copyFromUtf8(json));

        when(userRepository.findById(testUser.getId())).thenReturn(Optional.of(testUser));
        when(watchStateRepository.findByChannelId("channel-abc-123")).thenReturn(Optional.of(watchState));
        when(calendarSyncService.syncForUser(testUser, CalendarSyncTriggerType.WEBHOOK))
                .thenReturn(CalendarSyncService.SyncOutcome.success(2));

        worker.handleMessage(message);

        verify(message).ack();
        verify(message, never()).nack();
    }

    @Test
    @DisplayName("handleMessage - nacks message on processing failure to trigger Pub/Sub retry")
    void testHandleMessageNack() throws Exception {
        BasicAcknowledgeablePubsubMessage message = mock(BasicAcknowledgeablePubsubMessage.class);
        PubsubMessage pubsubMessage = mock(PubsubMessage.class);
        String json = objectMapper.writeValueAsString(notificationEvent);

        when(message.getPubsubMessage()).thenReturn(pubsubMessage);
        when(pubsubMessage.getMessageId()).thenReturn("msg-1002");
        when(pubsubMessage.getData()).thenReturn(ByteString.copyFromUtf8(json));

        when(userRepository.findById(testUser.getId())).thenReturn(Optional.of(testUser));
        when(watchStateRepository.findByChannelId("channel-abc-123")).thenReturn(Optional.of(watchState));
        when(calendarSyncService.syncForUser(testUser, CalendarSyncTriggerType.WEBHOOK))
                .thenReturn(CalendarSyncService.SyncOutcome.failure("Transient 503 error"));

        worker.handleMessage(message);

        verify(message).nack();
        verify(message, never()).ack();
    }
}

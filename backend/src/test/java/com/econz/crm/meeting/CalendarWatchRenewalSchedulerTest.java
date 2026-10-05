package com.econz.crm.meeting;

import com.econz.crm.user.User;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
public class CalendarWatchRenewalSchedulerTest {

    @Mock
    private GoogleCalendarWatchStateRepository watchStateRepository;

    @Mock
    private CalendarWatchLifecycleService watchLifecycleService;

    @Mock
    private CalendarSyncService calendarSyncService;

    @InjectMocks
    private CalendarWatchRenewalScheduler scheduler;

    private User testUser;
    private GoogleCalendarWatchState expiringWatch;

    @BeforeEach
    void setUp() {
        ReflectionTestUtils.setField(scheduler, "renewalThresholdHours", 48);

        testUser = User.builder()
                .id(UUID.randomUUID())
                .name("Renewal Scheduler Test")
                .email("renewal@econz.test")
                .isActive(true)
                .build();

        expiringWatch = GoogleCalendarWatchState.builder()
                .id(UUID.randomUUID())
                .user(testUser)
                .calendarId("primary")
                .channelId("expiring-channel-001")
                .resourceId("expiring-resource-001")
                .token("expiring-token-001")
                .watchExpiry(Instant.now().plus(20, ChronoUnit.HOURS)) // within 48h window
                .watchActive(true)
                .watchStatus(WatchStatus.EXPIRING)
                .build();
    }

    @Test
    @DisplayName("renewExpiringChannels: no-op when no channels are expiring soon")
    void testRenewExpiringChannels_NoExpiring_NoOp() {
        when(watchStateRepository.findChannelsExpiringSoon(any())).thenReturn(List.of());

        scheduler.renewExpiringChannels();

        verifyNoInteractions(watchLifecycleService, calendarSyncService);
    }

    @Test
    @DisplayName("renewExpiringChannels: renews expiring channel and triggers safety sync on success")
    void testRenewExpiringChannels_Success_RenewsAndTriggersSync() {
        when(watchStateRepository.findChannelsExpiringSoon(any())).thenReturn(List.of(expiringWatch));
        when(watchLifecycleService.renewWatch(expiringWatch)).thenReturn(WatchStatus.ACTIVE);
        when(calendarSyncService.syncForUser(testUser, CalendarSyncTriggerType.RECONNECT))
                .thenReturn(CalendarSyncService.SyncOutcome.success(5));

        scheduler.renewExpiringChannels();

        verify(watchLifecycleService).renewWatch(expiringWatch);
        verify(calendarSyncService).syncForUser(testUser, CalendarSyncTriggerType.RECONNECT);
    }

    @Test
    @DisplayName("renewExpiringChannels: does NOT trigger sync when renewal returns FAILED")
    void testRenewExpiringChannels_RenewalFailed_NoSync() {
        when(watchStateRepository.findChannelsExpiringSoon(any())).thenReturn(List.of(expiringWatch));
        when(watchLifecycleService.renewWatch(expiringWatch)).thenReturn(WatchStatus.FAILED);

        scheduler.renewExpiringChannels();

        verify(watchLifecycleService).renewWatch(expiringWatch);
        verifyNoInteractions(calendarSyncService);
    }

    @Test
    @DisplayName("renewExpiringChannels: continues processing remaining channels after one failure")
    void testRenewExpiringChannels_OneFailure_ContinuesOthers() {
        User user2 = User.builder()
                .id(UUID.randomUUID())
                .name("User Two")
                .email("user2@econz.test")
                .isActive(true)
                .build();

        GoogleCalendarWatchState watch2 = GoogleCalendarWatchState.builder()
                .id(UUID.randomUUID())
                .user(user2)
                .calendarId("primary")
                .channelId("channel-002")
                .resourceId("resource-002")
                .watchExpiry(Instant.now().plus(10, ChronoUnit.HOURS))
                .watchActive(true)
                .watchStatus(WatchStatus.EXPIRING)
                .build();

        when(watchStateRepository.findChannelsExpiringSoon(any())).thenReturn(List.of(expiringWatch, watch2));
        when(watchLifecycleService.renewWatch(expiringWatch)).thenThrow(new RuntimeException("Unexpected error"));
        when(watchLifecycleService.renewWatch(watch2)).thenReturn(WatchStatus.ACTIVE);
        when(calendarSyncService.syncForUser(user2, CalendarSyncTriggerType.RECONNECT))
                .thenReturn(CalendarSyncService.SyncOutcome.success(3));

        // Should not throw — scheduler must be resilient
        scheduler.renewExpiringChannels();

        verify(watchLifecycleService).renewWatch(expiringWatch);
        verify(watchLifecycleService).renewWatch(watch2);
        // Safety sync for watch2 only (watch1 failed)
        verify(calendarSyncService).syncForUser(user2, CalendarSyncTriggerType.RECONNECT);
        verify(calendarSyncService, never()).syncForUser(eq(testUser), any());
    }

    @Test
    @DisplayName("renewExpiringChannels: safety sync failure is swallowed, does not interrupt scheduler")
    void testRenewExpiringChannels_SafetySyncFails_IsSwallowed() {
        when(watchStateRepository.findChannelsExpiringSoon(any())).thenReturn(List.of(expiringWatch));
        when(watchLifecycleService.renewWatch(expiringWatch)).thenReturn(WatchStatus.ACTIVE);
        when(calendarSyncService.syncForUser(testUser, CalendarSyncTriggerType.RECONNECT))
                .thenThrow(new RuntimeException("Sync infrastructure unavailable"));

        // Should not throw
        scheduler.renewExpiringChannels();

        verify(watchLifecycleService).renewWatch(expiringWatch);
        verify(calendarSyncService).syncForUser(testUser, CalendarSyncTriggerType.RECONNECT);
    }

    @Test
    @DisplayName("renewExpiringChannels: renews multiple channels in one pass")
    void testRenewExpiringChannels_MultipleChannels_AllProcessed() {
        User user2 = User.builder().id(UUID.randomUUID()).name("User 2").email("u2@test.com").isActive(true).build();
        User user3 = User.builder().id(UUID.randomUUID()).name("User 3").email("u3@test.com").isActive(true).build();

        GoogleCalendarWatchState watch2 = GoogleCalendarWatchState.builder()
                .user(user2).calendarId("primary").channelId("ch2").resourceId("r2")
                .watchExpiry(Instant.now().plus(10, ChronoUnit.HOURS))
                .watchActive(true).watchStatus(WatchStatus.EXPIRING).build();
        GoogleCalendarWatchState watch3 = GoogleCalendarWatchState.builder()
                .user(user3).calendarId("primary").channelId("ch3").resourceId("r3")
                .watchExpiry(Instant.now().plus(5, ChronoUnit.HOURS))
                .watchActive(true).watchStatus(WatchStatus.EXPIRING).build();

        when(watchStateRepository.findChannelsExpiringSoon(any())).thenReturn(List.of(expiringWatch, watch2, watch3));
        when(watchLifecycleService.renewWatch(any())).thenReturn(WatchStatus.ACTIVE);
        when(calendarSyncService.syncForUser(any(), eq(CalendarSyncTriggerType.RECONNECT)))
                .thenReturn(CalendarSyncService.SyncOutcome.success(2));

        scheduler.renewExpiringChannels();

        verify(watchLifecycleService, times(3)).renewWatch(any());
        verify(calendarSyncService, times(3)).syncForUser(any(), eq(CalendarSyncTriggerType.RECONNECT));
    }
}

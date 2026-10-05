package com.econz.crm.meeting;

import com.econz.crm.user.User;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
public class CalendarReconciliationSchedulerTest {

    @Mock
    private GoogleCalendarIntegrationStateRepository integrationStateRepository;

    @Mock
    private CalendarWatchLifecycleService watchLifecycleService;

    @Mock
    private CalendarSyncService calendarSyncService;

    @InjectMocks
    private CalendarReconciliationScheduler scheduler;

    private User user1;
    private User user2;
    private GoogleCalendarIntegrationState state1;
    private GoogleCalendarIntegrationState state2;

    @BeforeEach
    void setUp() {
        user1 = User.builder()
                .id(UUID.randomUUID())
                .name("Reconciliation User 1")
                .email("recon1@econz.test")
                .isActive(true)
                .build();

        user2 = User.builder()
                .id(UUID.randomUUID())
                .name("Reconciliation User 2")
                .email("recon2@econz.test")
                .isActive(true)
                .build();

        state1 = GoogleCalendarIntegrationState.builder()
                .id(UUID.randomUUID())
                .user(user1)
                .calendarId("primary")
                .calendarEmail(user1.getEmail())
                .integrationStatus(CalendarIntegrationStatus.CONNECTED)
                .connectedAt(Instant.now())
                .build();

        state2 = GoogleCalendarIntegrationState.builder()
                .id(UUID.randomUUID())
                .user(user2)
                .calendarId("primary")
                .calendarEmail(user2.getEmail())
                .integrationStatus(CalendarIntegrationStatus.CONNECTED)
                .connectedAt(Instant.now())
                .build();
    }

    @Test
    @DisplayName("reconcileAllConnectedUsers: no-op when no connected users")
    void testReconcile_NoConnectedUsers_NoOp() {
        when(integrationStateRepository.findAllByIntegrationStatus(CalendarIntegrationStatus.CONNECTED))
                .thenReturn(List.of());

        scheduler.reconcileAllConnectedUsers();

        verifyNoInteractions(watchLifecycleService, calendarSyncService);
    }

    @Test
    @DisplayName("reconcileAllConnectedUsers: triggers incremental sync for connected users without watch issues")
    void testReconcile_HealthyWatch_TriggersSync() {
        when(integrationStateRepository.findAllByIntegrationStatus(CalendarIntegrationStatus.CONNECTED))
                .thenReturn(List.of(state1));
        when(watchLifecycleService.needsWatch(user1)).thenReturn(false); // watch is healthy
        when(calendarSyncService.syncForUser(user1, CalendarSyncTriggerType.SCHEDULED))
                .thenReturn(CalendarSyncService.SyncOutcome.success(8));

        scheduler.reconcileAllConnectedUsers();

        verify(watchLifecycleService, never()).startWatch(any(), any());
        verify(calendarSyncService).syncForUser(user1, CalendarSyncTriggerType.SCHEDULED);
    }

    @Test
    @DisplayName("reconcileAllConnectedUsers: refreshes watch then syncs when watch needs renewal")
    void testReconcile_WatchNeedsRenewal_RefreshesAndSyncs() {
        when(integrationStateRepository.findAllByIntegrationStatus(CalendarIntegrationStatus.CONNECTED))
                .thenReturn(List.of(state1));
        when(watchLifecycleService.needsWatch(user1)).thenReturn(true); // watch needs renewal
        when(watchLifecycleService.startWatch(user1, "primary")).thenReturn(WatchStatus.ACTIVE);
        when(calendarSyncService.syncForUser(user1, CalendarSyncTriggerType.SCHEDULED))
                .thenReturn(CalendarSyncService.SyncOutcome.success(4));

        scheduler.reconcileAllConnectedUsers();

        verify(watchLifecycleService).startWatch(user1, "primary");
        verify(calendarSyncService).syncForUser(user1, CalendarSyncTriggerType.SCHEDULED);
    }

    @Test
    @DisplayName("reconcileAllConnectedUsers: still runs sync even when watch refresh fails")
    void testReconcile_WatchRefreshFails_SyncStillRuns() {
        when(integrationStateRepository.findAllByIntegrationStatus(CalendarIntegrationStatus.CONNECTED))
                .thenReturn(List.of(state1));
        when(watchLifecycleService.needsWatch(user1)).thenReturn(true);
        when(watchLifecycleService.startWatch(user1, "primary")).thenReturn(WatchStatus.FAILED);
        when(calendarSyncService.syncForUser(user1, CalendarSyncTriggerType.SCHEDULED))
                .thenReturn(CalendarSyncService.SyncOutcome.success(0));

        scheduler.reconcileAllConnectedUsers();

        verify(watchLifecycleService).startWatch(user1, "primary");
        verify(calendarSyncService).syncForUser(user1, CalendarSyncTriggerType.SCHEDULED);
    }

    @Test
    @DisplayName("reconcileAllConnectedUsers: reconciles all users in a single pass")
    void testReconcile_MultipleUsers_AllReconciled() {
        when(integrationStateRepository.findAllByIntegrationStatus(CalendarIntegrationStatus.CONNECTED))
                .thenReturn(List.of(state1, state2));
        when(watchLifecycleService.needsWatch(any())).thenReturn(false);
        when(calendarSyncService.syncForUser(any(), eq(CalendarSyncTriggerType.SCHEDULED)))
                .thenReturn(CalendarSyncService.SyncOutcome.success(2));

        scheduler.reconcileAllConnectedUsers();

        verify(calendarSyncService).syncForUser(user1, CalendarSyncTriggerType.SCHEDULED);
        verify(calendarSyncService).syncForUser(user2, CalendarSyncTriggerType.SCHEDULED);
    }

    @Test
    @DisplayName("reconcileAllConnectedUsers: continues with other users when one user's sync throws")
    void testReconcile_OneSyncThrows_ContinuesOthers() {
        when(integrationStateRepository.findAllByIntegrationStatus(CalendarIntegrationStatus.CONNECTED))
                .thenReturn(List.of(state1, state2));
        when(watchLifecycleService.needsWatch(any())).thenReturn(false);
        when(calendarSyncService.syncForUser(user1, CalendarSyncTriggerType.SCHEDULED))
                .thenThrow(new RuntimeException("Sync infrastructure down"));
        when(calendarSyncService.syncForUser(user2, CalendarSyncTriggerType.SCHEDULED))
                .thenReturn(CalendarSyncService.SyncOutcome.success(3));

        // Must not propagate exception
        scheduler.reconcileAllConnectedUsers();

        verify(calendarSyncService).syncForUser(user1, CalendarSyncTriggerType.SCHEDULED);
        verify(calendarSyncService).syncForUser(user2, CalendarSyncTriggerType.SCHEDULED);
    }

    @Test
    @DisplayName("reconcileAllConnectedUsers: uses SCHEDULED trigger type (not MANUAL or RECONNECT)")
    void testReconcile_UsesSCHEDULEDTriggerType() {
        when(integrationStateRepository.findAllByIntegrationStatus(CalendarIntegrationStatus.CONNECTED))
                .thenReturn(List.of(state1));
        when(watchLifecycleService.needsWatch(user1)).thenReturn(false);
        when(calendarSyncService.syncForUser(any(), any())).thenReturn(CalendarSyncService.SyncOutcome.success(0));

        scheduler.reconcileAllConnectedUsers();

        verify(calendarSyncService).syncForUser(eq(user1), eq(CalendarSyncTriggerType.SCHEDULED));
        verify(calendarSyncService, never()).syncForUser(any(), eq(CalendarSyncTriggerType.MANUAL));
        verify(calendarSyncService, never()).syncForUser(any(), eq(CalendarSyncTriggerType.RECONNECT));
    }

    @Test
    @DisplayName("reconcileAllConnectedUsers: skips entry with null user gracefully")
    void testReconcile_NullUser_SkippedGracefully() {
        GoogleCalendarIntegrationState stateWithNullUser = GoogleCalendarIntegrationState.builder()
                .id(UUID.randomUUID())
                .calendarId("primary")
                .integrationStatus(CalendarIntegrationStatus.CONNECTED)
                .connectedAt(Instant.now())
                .build();  // user is null

        when(integrationStateRepository.findAllByIntegrationStatus(CalendarIntegrationStatus.CONNECTED))
                .thenReturn(List.of(stateWithNullUser, state1));
        when(watchLifecycleService.needsWatch(user1)).thenReturn(false);
        when(calendarSyncService.syncForUser(user1, CalendarSyncTriggerType.SCHEDULED))
                .thenReturn(CalendarSyncService.SyncOutcome.success(1));

        // Should not throw for null user
        scheduler.reconcileAllConnectedUsers();

        // user1 must still be processed
        verify(calendarSyncService).syncForUser(user1, CalendarSyncTriggerType.SCHEDULED);
    }
}

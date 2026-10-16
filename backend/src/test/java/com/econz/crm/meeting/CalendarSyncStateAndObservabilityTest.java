package com.econz.crm.meeting;

import com.econz.crm.user.User;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.ResponseEntity;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
public class CalendarSyncStateAndObservabilityTest {

    @Mock
    private GoogleCalendarIntegrationStateRepository integrationStateRepository;

    @Mock
    private GoogleCalendarWatchStateRepository watchStateRepository;

    @Mock
    private CalendarSyncJobRepository syncJobRepository;

    @Mock
    private CalendarSyncService calendarSyncService;

    @Mock
    private CalendarAutoSetupService calendarAutoSetupService;

    @Mock
    private com.econz.crm.email.UserOAuthTokenRepository userOAuthTokenRepository;

    @Mock
    private MeetingRepository meetingRepository;

    @Mock
    private MeetingAttendeeRepository meetingAttendeeRepository;

    @Mock
    private MeetingService meetingService;

    @Mock
    private MeetingContactMatcher contactMatcher;

    @Mock
    private com.econz.crm.audit.AuditLogService auditLogService;

    @InjectMocks
    private CalendarIntegrationController controller;

    private User testUser;
    private GoogleCalendarIntegrationState integrationState;
    private GoogleCalendarWatchState watchState;
    private CalendarSyncJob syncJob;

    @BeforeEach
    void setUp() {
        testUser = User.builder()
                .id(UUID.randomUUID())
                .name("Integration Tester")
                .email("tester@econz.net")
                .isActive(true)
                .build();

        Instant now = Instant.now();

        integrationState = GoogleCalendarIntegrationState.builder()
                .id(UUID.randomUUID())
                .user(testUser)
                .calendarId("primary")
                .calendarEmail("tester@econz.net")
                .integrationStatus(CalendarIntegrationStatus.CONNECTED)
                .lastSuccessfulSync(now.minus(1, ChronoUnit.HOURS))
                .lastSyncStartedAt(now.minus(1, ChronoUnit.HOURS))
                .lastSyncCompletedAt(now.minus(1, ChronoUnit.HOURS).plusSeconds(10))
                .lastFullSyncAt(now.minus(24, ChronoUnit.HOURS))
                .build();

        watchState = GoogleCalendarWatchState.builder()
                .id(UUID.randomUUID())
                .user(testUser)
                .calendarId("primary")
                .channelId("chan-12345")
                .resourceId("res-67890")
                .token("tok-abcde")
                .watchExpiry(now.plus(7, ChronoUnit.DAYS))
                .watchActive(true)
                .watchStatus(WatchStatus.ACTIVE)
                .lastNotificationReceivedAt(now.minus(30, ChronoUnit.MINUTES))
                .lastNotificationProcessedAt(now.minus(30, ChronoUnit.MINUTES).plusSeconds(2))
                .build();

        syncJob = CalendarSyncJob.builder()
                .id(UUID.randomUUID())
                .user(testUser)
                .calendarId("primary")
                .triggerType(CalendarSyncTriggerType.WEBHOOK)
                .status(CalendarSyncJobStatus.COMPLETED)
                .startedAt(now.minus(30, ChronoUnit.MINUTES))
                .completedAt(now.minus(30, ChronoUnit.MINUTES).plusSeconds(5))
                .eventsProcessed(15)
                .eventsCreated(10)
                .eventsUpdated(4)
                .eventsCancelled(1)
                .retryCount(0)
                .build();
    }

    @Test
    @DisplayName("getStatus - returns enriched Phase 2 response with sync timestamps, watch status, and latest job summary")
    void testGetStatusEnriched() {
        when(integrationStateRepository.findByUserId(testUser.getId())).thenReturn(Optional.of(integrationState));
        when(watchStateRepository.findByUserId(testUser.getId())).thenReturn(Optional.of(watchState));
        when(syncJobRepository.findTopByUserIdOrderByStartedAtDesc(testUser.getId())).thenReturn(Optional.of(syncJob));

        ResponseEntity<com.econz.crm.common.response.ApiResponse<CalendarIntegrationController.CalendarStatusResponse>> response =
                controller.getStatus(testUser);

        assertNotNull(response.getBody());
        CalendarIntegrationController.CalendarStatusResponse body = response.getBody().getData();
        assertTrue(body.isConnected());
        assertEquals("CONNECTED", body.getIntegrationStatus());
        assertEquals("tester@econz.net", body.getCalendarEmail());
        assertNotNull(body.getLastSuccessfulSync());
        assertNotNull(body.getLastSyncStartedAt());
        assertNotNull(body.getLastSyncCompletedAt());
        assertNotNull(body.getLastFullSyncAt());

        // Watch state assertions
        assertEquals("ACTIVE", body.getWatchStatus());
        assertNotNull(body.getWatchExpiry());
        assertNotNull(body.getLastNotificationReceivedAt());
        assertNotNull(body.getLastNotificationProcessedAt());

        // Latest sync job assertions
        assertNotNull(body.getLatestSyncJob());
        assertEquals(syncJob.getId(), body.getLatestSyncJob().getId());
        assertEquals("WEBHOOK", body.getLatestSyncJob().getTriggerType());
        assertEquals("COMPLETED", body.getLatestSyncJob().getStatus());
        assertEquals(15, body.getLatestSyncJob().getEventsProcessed());
        assertEquals(10, body.getLatestSyncJob().getEventsCreated());
        assertEquals(4, body.getLatestSyncJob().getEventsUpdated());
        assertEquals(1, body.getLatestSyncJob().getEventsCancelled());
    }

    @Test
    @DisplayName("getStatus - returns NOT_CONNECTED and NOT_CONFIGURED when no state exists")
    void testGetStatusNotConnected() {
        when(integrationStateRepository.findByUserId(testUser.getId())).thenReturn(Optional.empty());

        var response = controller.getStatus(testUser);

        assertNotNull(response.getBody());
        var body = response.getBody().getData();
        assertFalse(body.isConnected());
        assertEquals("NOT_CONNECTED", body.getIntegrationStatus());
        assertEquals("NOT_CONFIGURED", body.getWatchStatus());
        assertNull(body.getLatestSyncJob());
    }

    @Test
    @DisplayName("WatchStatus - determineEffectiveStatus correctly evaluates ACTIVE, EXPIRING, EXPIRED, and STOPPED")
    void testWatchLifecycleStatusEvaluation() {
        Instant now = Instant.now();

        // Active channel (> 48h remaining)
        GoogleCalendarWatchState activeWatch = GoogleCalendarWatchState.builder()
                .watchActive(true)
                .watchStatus(WatchStatus.ACTIVE)
                .watchExpiry(now.plus(5, ChronoUnit.DAYS))
                .build();
        assertEquals(WatchStatus.ACTIVE, activeWatch.determineEffectiveStatus(now));

        // Expiring channel (< 48h remaining)
        GoogleCalendarWatchState expiringWatch = GoogleCalendarWatchState.builder()
                .watchActive(true)
                .watchStatus(WatchStatus.ACTIVE)
                .watchExpiry(now.plus(12, ChronoUnit.HOURS))
                .build();
        assertEquals(WatchStatus.EXPIRING, expiringWatch.determineEffectiveStatus(now));

        // Expired channel (past expiry)
        GoogleCalendarWatchState expiredWatch = GoogleCalendarWatchState.builder()
                .watchActive(true)
                .watchStatus(WatchStatus.ACTIVE)
                .watchExpiry(now.minus(1, ChronoUnit.HOURS))
                .build();
        assertEquals(WatchStatus.EXPIRED, expiredWatch.determineEffectiveStatus(now));

        // Inactive / Stopped channel
        GoogleCalendarWatchState stoppedWatch = GoogleCalendarWatchState.builder()
                .watchActive(false)
                .watchStatus(WatchStatus.STOPPED)
                .watchExpiry(now.plus(5, ChronoUnit.DAYS))
                .build();
        assertEquals(WatchStatus.STOPPED, stoppedWatch.determineEffectiveStatus(now));

        // Failed channel
        GoogleCalendarWatchState failedWatch = GoogleCalendarWatchState.builder()
                .watchActive(true)
                .watchStatus(WatchStatus.FAILED)
                .watchExpiry(now.plus(5, ChronoUnit.DAYS))
                .build();
        assertEquals(WatchStatus.FAILED, failedWatch.determineEffectiveStatus(now));
    }

    @Test
    @DisplayName("disconnect - sets integration status to DISCONNECTED and watch status to STOPPED")
    void testDisconnectUpdatesWatchAndIntegrationState() {
        when(integrationStateRepository.findByUserId(testUser.getId())).thenReturn(Optional.of(integrationState));
        when(watchStateRepository.findByUserId(testUser.getId())).thenReturn(Optional.of(watchState));

        controller.disconnect(testUser);

        assertEquals(CalendarIntegrationStatus.DISCONNECTED, integrationState.getIntegrationStatus());
        assertFalse(watchState.isWatchActive());
        assertEquals(WatchStatus.STOPPED, watchState.getWatchStatus());

        verify(integrationStateRepository).save(integrationState);
        verify(watchStateRepository).save(watchState);
    }

    @Test
    @DisplayName("triggerInitialSync - invokes initialSync and returns outcome map")
    void testTriggerInitialSync() {
        when(calendarSyncService.initialSync(testUser)).thenReturn(CalendarSyncService.SyncOutcome.success(5));

        var response = controller.triggerInitialSync(null, testUser);

        assertNotNull(response.getBody());
        var body = response.getBody().getData();
        assertEquals("ok", body.get("status"));
        assertEquals(5, body.get("processed"));
        assertNull(body.get("error"));
        verify(calendarSyncService).initialSync(testUser);
    }

    @Test
    @DisplayName("triggerSync - stores token if provided and invokes syncForUser with MANUAL trigger")
    void testTriggerSyncWithToken() {
        when(calendarSyncService.syncForUser(testUser, CalendarSyncTriggerType.MANUAL))
                .thenReturn(CalendarSyncService.SyncOutcome.success(3));

        var response = controller.triggerSync("new_token_123", testUser);

        assertNotNull(response.getBody());
        var body = response.getBody().getData();
        assertEquals("ok", body.get("status"));
        assertEquals(3, body.get("processed"));
        verify(calendarSyncService).storeToken(testUser, "new_token_123");
        verify(calendarSyncService).syncForUser(testUser, CalendarSyncTriggerType.MANUAL);
    }

    @Test
    @DisplayName("getSyncJobs - returns list of mapped SyncJobSummary DTOs")
    void testGetSyncJobs() {
        when(calendarSyncService.getRecentJobs(testUser, 10)).thenReturn(java.util.List.of(syncJob));

        var response = controller.getSyncJobs(10, testUser);

        assertNotNull(response.getBody());
        var list = response.getBody().getData();
        assertEquals(1, list.size());
        assertEquals(syncJob.getId(), list.get(0).getId());
        assertEquals("WEBHOOK", list.get(0).getTriggerType());
        assertEquals("COMPLETED", list.get(0).getStatus());
        assertEquals(15, list.get(0).getEventsProcessed());
    }

    @Mock
    private MeetingEventRefRepository meetingEventRefRepository;

    @Test
    @DisplayName("syncEvent - the server pulls the event from the user's own calendar; the extension uploads nothing")
    void testSyncEvent() {
        var req = new CalendarIntegrationController.SyncEventRequest();
        req.setEventId("gcal_test_event_1");
        req.setTitle("Strategy Discussion");
        req.setOrganizerEmail("tester@econz.net");

        Meeting mockMeeting = Meeting.builder()
                .id(UUID.randomUUID())
                .googleEventId("gcal_test_event_1")
                .googleCalendarId("primary")
                .title("Strategy Discussion")
                .organizerEmail("tester@econz.net")
                .build();
        when(calendarSyncService.syncSingleEvent(testUser, "gcal_test_event_1"))
                .thenReturn(CalendarSyncService.SyncOutcome.success(1));
        when(meetingEventRefRepository.findByUserIdAndGoogleEventId(testUser.getId(), "gcal_test_event_1"))
                .thenReturn(Optional.of(MeetingEventRef.builder().meeting(mockMeeting).userId(testUser.getId())
                        .googleCalendarId("primary").googleEventId("gcal_test_event_1").build()));
        when(meetingService.getById(mockMeeting.getId(), testUser)).thenReturn(null);

        var response = controller.syncEvent(req, testUser);

        assertNotNull(response.getBody());
        assertTrue(response.getBody().getData().isTrackedInCrm());
        verify(calendarSyncService).syncSingleEvent(testUser, "gcal_test_event_1");
        verify(meetingService, never()).upsertFromCalendarSync(any(), any());
    }

    @Test
    @DisplayName("syncEvent - a failed pull is reported, not silently ignored")
    void testSyncEventFailure() {
        var req = new CalendarIntegrationController.SyncEventRequest();
        req.setEventId("missing");
        when(calendarSyncService.syncSingleEvent(testUser, "missing"))
                .thenReturn(CalendarSyncService.SyncOutcome.failure("The event was not found in your calendar yet."));

        assertThrows(IllegalArgumentException.class, () -> controller.syncEvent(req, testUser));
    }
}

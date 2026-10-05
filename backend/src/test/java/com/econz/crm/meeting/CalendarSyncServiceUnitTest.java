package com.econz.crm.meeting;

import com.econz.crm.email.UserOAuthToken;
import com.econz.crm.email.UserOAuthTokenRepository;
import com.econz.crm.user.User;
import com.google.api.client.googleapis.json.GoogleJsonError;
import com.google.api.client.googleapis.json.GoogleJsonResponseException;
import com.google.api.client.http.HttpHeaders;
import com.google.api.client.http.HttpResponseException;
import com.google.api.services.calendar.model.Event;
import com.google.api.services.calendar.model.EventDateTime;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.PageRequest;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
public class CalendarSyncServiceUnitTest {

    @Mock
    private GoogleCalendarService calendarService;

    @Mock
    private MeetingService meetingService;

    @Mock
    private MeetingRepository meetingRepository;

    @Mock
    private GoogleCalendarIntegrationStateRepository integrationStateRepository;

    @Mock
    private CalendarSyncJobRepository syncJobRepository;

    @Mock
    private UserOAuthTokenRepository oauthTokenRepository;

    @InjectMocks
    private CalendarSyncService calendarSyncService;

    private User testUser;

    @BeforeEach
    void setUp() {
        testUser = User.builder()
                .id(UUID.randomUUID())
                .name("Test User")
                .email("test@econz.net")
                .isActive(true)
                .build();
    }

    @Test
    @DisplayName("storeToken - stores OAuth token and sets integration status to CONNECTED")
    void testStoreToken() {
        when(oauthTokenRepository.findByUserId(testUser.getId())).thenReturn(Optional.empty());
        when(integrationStateRepository.findByUserId(testUser.getId())).thenReturn(Optional.empty());

        calendarSyncService.storeToken(testUser, "valid_access_token");

        ArgumentCaptor<UserOAuthToken> tokenCaptor = ArgumentCaptor.forClass(UserOAuthToken.class);
        verify(oauthTokenRepository).save(tokenCaptor.capture());
        assertEquals("valid_access_token", tokenCaptor.getValue().getAccessToken());

        ArgumentCaptor<GoogleCalendarIntegrationState> stateCaptor = ArgumentCaptor.forClass(GoogleCalendarIntegrationState.class);
        verify(integrationStateRepository).save(stateCaptor.capture());
        assertEquals(CalendarIntegrationStatus.CONNECTED, stateCaptor.getValue().getIntegrationStatus());
        assertEquals("primary", stateCaptor.getValue().getCalendarId());
        assertEquals("test@econz.net", stateCaptor.getValue().getCalendarEmail());
    }

    @Test
    @DisplayName("syncForUser - returns failure if integration state is disconnected")
    void testSyncForUserDisconnected() {
        GoogleCalendarIntegrationState state = GoogleCalendarIntegrationState.builder()
                .user(testUser)
                .integrationStatus(CalendarIntegrationStatus.DISCONNECTED)
                .build();
        when(integrationStateRepository.findByUserId(testUser.getId())).thenReturn(Optional.of(state));

        CalendarSyncService.SyncOutcome outcome = calendarSyncService.syncForUser(testUser);

        assertFalse(outcome.ok());
        assertTrue(outcome.error().contains("not connected"));
        verifyNoInteractions(calendarService, meetingService, syncJobRepository);
    }

    @Test
    @DisplayName("syncForUser - sets REAUTH_REQUIRED and records FAILED sync job if access token is missing")
    void testSyncForUserMissingToken() {
        GoogleCalendarIntegrationState state = GoogleCalendarIntegrationState.builder()
                .user(testUser)
                .calendarId("primary")
                .integrationStatus(CalendarIntegrationStatus.CONNECTED)
                .build();
        when(integrationStateRepository.findByUserId(testUser.getId())).thenReturn(Optional.of(state));
        when(oauthTokenRepository.findByUserId(testUser.getId())).thenReturn(Optional.empty());
        when(syncJobRepository.save(any(CalendarSyncJob.class))).thenAnswer(invocation -> invocation.getArgument(0));

        CalendarSyncService.SyncOutcome outcome = calendarSyncService.syncForUser(testUser);

        assertFalse(outcome.ok());
        assertEquals(CalendarIntegrationStatus.REAUTH_REQUIRED, state.getIntegrationStatus());
        assertNotNull(state.getLastSyncStartedAt());
        assertNotNull(state.getLastSyncErrorAt());
        assertNotNull(state.getLastSyncCompletedAt());

        ArgumentCaptor<CalendarSyncJob> jobCaptor = ArgumentCaptor.forClass(CalendarSyncJob.class);
        verify(syncJobRepository, times(2)).save(jobCaptor.capture());
        CalendarSyncJob finalJob = jobCaptor.getAllValues().get(1);
        assertEquals(CalendarSyncJobStatus.FAILED, finalJob.getStatus());
        assertNotNull(finalJob.getCompletedAt());
        assertNotNull(finalJob.getErrorMessage());
    }

    @Test
    @DisplayName("initialSync - performs full sync when no nextSyncToken exists, saves sync token and updates lastFullSyncAt")
    void testInitialSyncSuccess() throws Exception {
        GoogleCalendarIntegrationState state = GoogleCalendarIntegrationState.builder()
                .user(testUser)
                .calendarId("primary")
                .integrationStatus(CalendarIntegrationStatus.CONNECTED)
                .nextSyncToken(null)
                .build();
        when(integrationStateRepository.findByUserId(testUser.getId())).thenReturn(Optional.of(state));
        when(syncJobRepository.save(any(CalendarSyncJob.class))).thenAnswer(invocation -> invocation.getArgument(0));

        UserOAuthToken token = UserOAuthToken.builder().user(testUser).accessToken("access_token_abc").build();
        when(oauthTokenRepository.findByUserId(testUser.getId())).thenReturn(Optional.of(token));

        Event eventNew = new Event()
                .setId("g_evt_new")
                .setSummary("Sprint Planning")
                .setStatus("confirmed")
                .setStart(new EventDateTime().setDateTime(new com.google.api.client.util.DateTime(System.currentTimeMillis())))
                .setEnd(new EventDateTime().setDateTime(new com.google.api.client.util.DateTime(System.currentTimeMillis() + 3600000)));

        Event eventExisting = new Event()
                .setId("g_evt_existing")
                .setSummary("Architecture Review")
                .setStatus("confirmed")
                .setStart(new EventDateTime().setDateTime(new com.google.api.client.util.DateTime(System.currentTimeMillis())))
                .setEnd(new EventDateTime().setDateTime(new com.google.api.client.util.DateTime(System.currentTimeMillis() + 3600000)));

        when(calendarService.listFullSync(eq("access_token_abc"), eq("primary"), anyInt()))
                .thenReturn(new GoogleCalendarService.SyncResult(false, List.of(eventNew, eventExisting), "token_sync_123"));

        when(meetingRepository.findByGoogleCalendarIdAndGoogleEventId("primary", "g_evt_new"))
                .thenReturn(Optional.empty());
        when(meetingRepository.findByGoogleCalendarIdAndGoogleEventId("primary", "g_evt_existing"))
                .thenReturn(Optional.of(Meeting.builder().id(UUID.randomUUID()).build()));

        CalendarSyncService.SyncOutcome outcome = calendarSyncService.initialSync(testUser);

        assertTrue(outcome.ok());
        assertEquals(2, outcome.processed());
        assertNull(outcome.error());

        verify(meetingService, times(2)).upsertFromCalendarSync(any(CalendarSyncService.SyncedEvent.class), eq(testUser));
        assertNotNull(state.getLastSuccessfulSync());
        assertNotNull(state.getLastSyncStartedAt());
        assertNotNull(state.getLastSyncCompletedAt());
        assertNotNull(state.getLastFullSyncAt());
        assertEquals("token_sync_123", state.getNextSyncToken());
        assertNull(state.getLastErrorMessage());

        ArgumentCaptor<CalendarSyncJob> jobCaptor = ArgumentCaptor.forClass(CalendarSyncJob.class);
        verify(syncJobRepository, times(2)).save(jobCaptor.capture());
        CalendarSyncJob finalJob = jobCaptor.getAllValues().get(1);
        assertEquals(CalendarSyncJobStatus.COMPLETED, finalJob.getStatus());
        assertEquals(CalendarSyncTriggerType.INITIAL_SYNC, finalJob.getTriggerType());
        assertEquals(2, finalJob.getEventsProcessed());
        assertEquals(1, finalJob.getEventsCreated());
        assertEquals(1, finalJob.getEventsUpdated());
        assertEquals(0, finalJob.getEventsCancelled());
    }

    @Test
    @DisplayName("incrementalSync - uses existing syncToken, processes changed events, and updates nextSyncToken")
    void testIncrementalSyncSuccess() throws Exception {
        Instant pastFullSync = Instant.now().minusSeconds(86400);
        GoogleCalendarIntegrationState state = GoogleCalendarIntegrationState.builder()
                .user(testUser)
                .calendarId("primary")
                .integrationStatus(CalendarIntegrationStatus.CONNECTED)
                .nextSyncToken("existing_token_abc")
                .lastFullSyncAt(pastFullSync)
                .build();
        when(integrationStateRepository.findByUserId(testUser.getId())).thenReturn(Optional.of(state));
        when(syncJobRepository.save(any(CalendarSyncJob.class))).thenAnswer(invocation -> invocation.getArgument(0));

        UserOAuthToken token = UserOAuthToken.builder().user(testUser).accessToken("access_token_abc").build();
        when(oauthTokenRepository.findByUserId(testUser.getId())).thenReturn(Optional.of(token));

        Event eventUpdated = new Event()
                .setId("g_evt_updated")
                .setSummary("Updated Title")
                .setStatus("confirmed")
                .setStart(new EventDateTime().setDateTime(new com.google.api.client.util.DateTime(System.currentTimeMillis())))
                .setEnd(new EventDateTime().setDateTime(new com.google.api.client.util.DateTime(System.currentTimeMillis() + 3600000)));

        when(calendarService.listIncrementalEvents("access_token_abc", "primary", "existing_token_abc"))
                .thenReturn(new GoogleCalendarService.SyncResult(false, List.of(eventUpdated), "new_token_xyz"));

        when(meetingRepository.findByGoogleCalendarIdAndGoogleEventId("primary", "g_evt_updated"))
                .thenReturn(Optional.of(Meeting.builder().id(UUID.randomUUID()).build()));

        CalendarSyncService.SyncOutcome outcome = calendarSyncService.incrementalSync(testUser);

        assertTrue(outcome.ok());
        assertEquals(1, outcome.processed());
        assertEquals("new_token_xyz", state.getNextSyncToken());
        assertEquals(pastFullSync, state.getLastFullSyncAt()); // Preserves lastFullSyncAt on incremental sync

        verify(calendarService).listIncrementalEvents("access_token_abc", "primary", "existing_token_abc");
        verify(calendarService, never()).listFullSync(any(), any(), anyInt());

        ArgumentCaptor<CalendarSyncJob> jobCaptor = ArgumentCaptor.forClass(CalendarSyncJob.class);
        verify(syncJobRepository, times(2)).save(jobCaptor.capture());
        CalendarSyncJob finalJob = jobCaptor.getAllValues().get(1);
        assertEquals(CalendarSyncJobStatus.COMPLETED, finalJob.getStatus());
        assertEquals(CalendarSyncTriggerType.INCREMENTAL, finalJob.getTriggerType());
        assertEquals(1, finalJob.getEventsProcessed());
        assertEquals(0, finalJob.getEventsCreated());
        assertEquals(1, finalJob.getEventsUpdated());
    }

    @Test
    @DisplayName("incrementalSync - automatically recovers from 410 GONE by clearing token and running full sync")
    void testIncrementalSync410Recovery() throws Exception {
        GoogleCalendarIntegrationState state = GoogleCalendarIntegrationState.builder()
                .user(testUser)
                .calendarId("primary")
                .integrationStatus(CalendarIntegrationStatus.CONNECTED)
                .nextSyncToken("expired_token_123")
                .lastFullSyncAt(Instant.now().minusSeconds(86400))
                .build();
        when(integrationStateRepository.findByUserId(testUser.getId())).thenReturn(Optional.of(state));
        when(syncJobRepository.save(any(CalendarSyncJob.class))).thenAnswer(invocation -> invocation.getArgument(0));

        UserOAuthToken token = UserOAuthToken.builder().user(testUser).accessToken("access_token_abc").build();
        when(oauthTokenRepository.findByUserId(testUser.getId())).thenReturn(Optional.of(token));

        // Incremental sync returns 410 needs full sync
        when(calendarService.listIncrementalEvents("access_token_abc", "primary", "expired_token_123"))
                .thenReturn(GoogleCalendarService.SyncResult.needsFullSync());

        Event eventRecovered = new Event()
                .setId("g_evt_rec")
                .setSummary("Recovered Event")
                .setStatus("confirmed")
                .setStart(new EventDateTime().setDateTime(new com.google.api.client.util.DateTime(System.currentTimeMillis())))
                .setEnd(new EventDateTime().setDateTime(new com.google.api.client.util.DateTime(System.currentTimeMillis() + 3600000)));

        when(calendarService.listFullSync(eq("access_token_abc"), eq("primary"), anyInt()))
                .thenReturn(new GoogleCalendarService.SyncResult(false, List.of(eventRecovered), "fresh_recovery_token"));

        when(meetingRepository.findByGoogleCalendarIdAndGoogleEventId("primary", "g_evt_rec"))
                .thenReturn(Optional.empty());

        CalendarSyncService.SyncOutcome outcome = calendarSyncService.syncForUser(testUser, CalendarSyncTriggerType.MANUAL);

        assertTrue(outcome.ok());
        assertEquals(1, outcome.processed());
        assertEquals("fresh_recovery_token", state.getNextSyncToken());

        verify(calendarService).listIncrementalEvents("access_token_abc", "primary", "expired_token_123");
        verify(calendarService).listFullSync(eq("access_token_abc"), eq("primary"), anyInt());

        ArgumentCaptor<CalendarSyncJob> jobCaptor = ArgumentCaptor.forClass(CalendarSyncJob.class);
        verify(syncJobRepository, times(2)).save(jobCaptor.capture());
        CalendarSyncJob finalJob = jobCaptor.getAllValues().get(1);
        assertEquals(CalendarSyncJobStatus.COMPLETED, finalJob.getStatus());
        assertEquals(CalendarSyncTriggerType.RECOVERY, finalJob.getTriggerType());
        assertEquals(1, finalJob.getEventsProcessed());
        assertEquals(1, finalJob.getEventsCreated());
    }

    @Test
    @DisplayName("syncForUser - handles cancelled events via cancelFromCalendarSync and tracks count")
    void testSyncForUserCancelledEvent() throws Exception {
        GoogleCalendarIntegrationState state = GoogleCalendarIntegrationState.builder()
                .user(testUser)
                .calendarId("primary")
                .integrationStatus(CalendarIntegrationStatus.CONNECTED)
                .build();
        when(integrationStateRepository.findByUserId(testUser.getId())).thenReturn(Optional.of(state));
        when(syncJobRepository.save(any(CalendarSyncJob.class))).thenAnswer(invocation -> invocation.getArgument(0));

        UserOAuthToken token = UserOAuthToken.builder().user(testUser).accessToken("access_token_abc").build();
        when(oauthTokenRepository.findByUserId(testUser.getId())).thenReturn(Optional.of(token));

        Event cancelledEvent = new Event()
                .setId("g_evt_cancelled")
                .setStatus("cancelled");

        when(calendarService.listFullSync(eq("access_token_abc"), eq("primary"), anyInt()))
                .thenReturn(new GoogleCalendarService.SyncResult(false, List.of(cancelledEvent), "token_cancelled"));

        CalendarSyncService.SyncOutcome outcome = calendarSyncService.syncForUser(testUser, CalendarSyncTriggerType.WEBHOOK);

        assertTrue(outcome.ok());
        assertEquals(1, outcome.processed());
        verify(meetingService).cancelFromCalendarSync("g_evt_cancelled", "primary", testUser);

        ArgumentCaptor<CalendarSyncJob> jobCaptor = ArgumentCaptor.forClass(CalendarSyncJob.class);
        verify(syncJobRepository, times(2)).save(jobCaptor.capture());
        CalendarSyncJob finalJob = jobCaptor.getAllValues().get(1);
        assertEquals(CalendarSyncJobStatus.COMPLETED, finalJob.getStatus());
        assertEquals(CalendarSyncTriggerType.WEBHOOK, finalJob.getTriggerType());
        assertEquals(1, finalJob.getEventsProcessed());
        assertEquals(0, finalJob.getEventsCreated());
        assertEquals(0, finalJob.getEventsUpdated());
        assertEquals(1, finalJob.getEventsCancelled());
    }

    @Test
    @DisplayName("syncForUser - handles GoogleJsonResponseException 401/403 auth errors and marks REAUTH_REQUIRED")
    void testSyncForUserAuthError() throws Exception {
        GoogleCalendarIntegrationState state = GoogleCalendarIntegrationState.builder()
                .user(testUser)
                .calendarId("primary")
                .integrationStatus(CalendarIntegrationStatus.CONNECTED)
                .build();
        when(integrationStateRepository.findByUserId(testUser.getId())).thenReturn(Optional.of(state));
        when(syncJobRepository.save(any(CalendarSyncJob.class))).thenAnswer(invocation -> invocation.getArgument(0));

        UserOAuthToken token = UserOAuthToken.builder().user(testUser).accessToken("access_token_expired").build();
        when(oauthTokenRepository.findByUserId(testUser.getId())).thenReturn(Optional.of(token));

        GoogleJsonResponseException authEx = new GoogleJsonResponseException(
                new HttpResponseException.Builder(401, "Unauthorized", new HttpHeaders()),
                new GoogleJsonError()
        );
        when(calendarService.listFullSync(eq("access_token_expired"), eq("primary"), anyInt()))
                .thenThrow(new RuntimeException("API error", authEx));

        CalendarSyncService.SyncOutcome outcome = calendarSyncService.syncForUser(testUser, CalendarSyncTriggerType.MANUAL);

        assertFalse(outcome.ok());
        assertTrue(outcome.error().contains("Google session expired"));
        assertEquals(CalendarIntegrationStatus.REAUTH_REQUIRED, state.getIntegrationStatus());
        assertNotNull(state.getLastSyncErrorAt());
        assertNotNull(state.getLastSyncCompletedAt());

        ArgumentCaptor<CalendarSyncJob> jobCaptor = ArgumentCaptor.forClass(CalendarSyncJob.class);
        verify(syncJobRepository, times(2)).save(jobCaptor.capture());
        CalendarSyncJob finalJob = jobCaptor.getAllValues().get(1);
        assertEquals(CalendarSyncJobStatus.FAILED, finalJob.getStatus());
    }

    @Test
    @DisplayName("getRecentJobs - returns recent jobs for user using pagination")
    void testGetRecentJobs() {
        CalendarSyncJob job1 = CalendarSyncJob.builder().id(UUID.randomUUID()).user(testUser).build();
        CalendarSyncJob job2 = CalendarSyncJob.builder().id(UUID.randomUUID()).user(testUser).build();

        when(syncJobRepository.findRecentJobsByUserId(eq(testUser.getId()), any(PageRequest.class)))
                .thenReturn(List.of(job1, job2));

        List<CalendarSyncJob> jobs = calendarSyncService.getRecentJobs(testUser, 5);

        assertEquals(2, jobs.size());
        verify(syncJobRepository).findRecentJobsByUserId(eq(testUser.getId()), eq(PageRequest.of(0, 5)));
    }
}

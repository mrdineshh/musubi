package com.econz.crm.meeting;

import com.econz.crm.email.UserOAuthToken;
import com.econz.crm.googleauth.GoogleReauthRequiredException;
import com.econz.crm.googleauth.GoogleTokenService;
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
    private GoogleTokenService tokenService;

    @InjectMocks
    private CalendarSyncService calendarSyncService;

    private User testUser;

    @BeforeEach
    void setUp() {
        // The per-user sync lease is a database row; in unit tests it is always granted.
        lenient().when(integrationStateRepository.tryAcquireSyncLease(any(), any(), any())).thenReturn(1);
        lenient().when(meetingService.upsertFromCalendarSync(any(), any())).thenAnswer(inv -> Meeting.builder().id(UUID.randomUUID()).build());
        testUser = User.builder()
                .id(UUID.randomUUID())
                .name("Test User")
                .email("test@econz.net")
                .build();
    }

    @Test
    @DisplayName("ensureIntegrationState - creates the Calendar state as CONNECTED")
    void testEnsureIntegrationState() {
        when(integrationStateRepository.findByUserId(testUser.getId())).thenReturn(Optional.empty());

        calendarSyncService.ensureIntegrationState(testUser);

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
        when(tokenService.getAccessToken(testUser)).thenThrow(new GoogleReauthRequiredException("not connected"));
        when(syncJobRepository.save(any(CalendarSyncJob.class))).thenAnswer(invocation -> invocation.getArgument(0));

        CalendarSyncService.SyncOutcome outcome = calendarSyncService.syncForUser(testUser);

        assertFalse(outcome.ok());
        // "Re-authorize" marks the outcome as permanent so the Pub/Sub worker does not retry it forever.
        assertTrue(outcome.error().contains("Re-authorize"));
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
        Instant trackingStart = Instant.now().minusSeconds(3600);
        GoogleCalendarIntegrationState state = GoogleCalendarIntegrationState.builder()
                .user(testUser)
                .calendarId("primary")
                .calendarEmail("test@econz.net")
                .integrationStatus(CalendarIntegrationStatus.CONNECTED)
                .trackingStartedAt(trackingStart)
                .nextSyncToken(null)
                .build();
        when(integrationStateRepository.findByUserId(testUser.getId())).thenReturn(Optional.of(state));
        when(syncJobRepository.save(any(CalendarSyncJob.class))).thenAnswer(invocation -> invocation.getArgument(0));

        when(tokenService.getAccessToken(testUser)).thenReturn("access_token_abc");

        Event.Organizer organizer = new Event.Organizer().setEmail("test@econz.net");

        Event eventNew = new Event()
                .setId("g_evt_new")
                .setAttendees(List.of(new com.google.api.services.calendar.model.EventAttendee().setEmail("john@customer.com")))
                .setSummary("Sprint Planning")
                .setStatus("confirmed")
                .setOrganizer(organizer)
                .setStart(new EventDateTime().setDateTime(new com.google.api.client.util.DateTime(System.currentTimeMillis())))
                .setEnd(new EventDateTime().setDateTime(new com.google.api.client.util.DateTime(System.currentTimeMillis() + 3600000)));

        Event eventExisting = new Event()
                .setId("g_evt_existing")
                .setAttendees(List.of(new com.google.api.services.calendar.model.EventAttendee().setEmail("john@customer.com")))
                .setSummary("Architecture Review")
                .setStatus("confirmed")
                .setOrganizer(organizer)
                .setStart(new EventDateTime().setDateTime(new com.google.api.client.util.DateTime(System.currentTimeMillis())))
                .setEnd(new EventDateTime().setDateTime(new com.google.api.client.util.DateTime(System.currentTimeMillis() + 3600000)));

        when(calendarService.listFullSync(eq("access_token_abc"), eq("primary"), any(Instant.class)))
                .thenReturn(new GoogleCalendarService.SyncResult(false, List.of(eventNew, eventExisting), "token_sync_123"));

        when(meetingService.isTracked(argThat(e -> e != null && "g_evt_new".equals(e.eventId())), eq(testUser))).thenReturn(false);
        when(meetingService.isTracked(argThat(e -> e != null && "g_evt_existing".equals(e.eventId())), eq(testUser))).thenReturn(true);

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
                .calendarEmail("test@econz.net")
                .integrationStatus(CalendarIntegrationStatus.CONNECTED)
                .nextSyncToken("existing_token_abc")
                .lastFullSyncAt(pastFullSync)
                .trackingStartedAt(Instant.now().minusSeconds(86400 * 5))
                .build();
        when(integrationStateRepository.findByUserId(testUser.getId())).thenReturn(Optional.of(state));
        when(syncJobRepository.save(any(CalendarSyncJob.class))).thenAnswer(invocation -> invocation.getArgument(0));

        when(tokenService.getAccessToken(testUser)).thenReturn("access_token_abc");

        Event.Organizer organizer = new Event.Organizer().setEmail("test@econz.net");
        Event eventUpdated = new Event()
                .setId("g_evt_updated")
                .setSummary("Updated Title")
                .setStatus("confirmed")
                .setOrganizer(organizer)
                .setStart(new EventDateTime().setDateTime(new com.google.api.client.util.DateTime(System.currentTimeMillis())))
                .setEnd(new EventDateTime().setDateTime(new com.google.api.client.util.DateTime(System.currentTimeMillis() + 3600000)));

        when(calendarService.listIncrementalEvents("access_token_abc", "primary", "existing_token_abc"))
                .thenReturn(new GoogleCalendarService.SyncResult(false, List.of(eventUpdated), "new_token_xyz"));

        when(meetingService.isTracked(argThat(e -> e != null && "g_evt_updated".equals(e.eventId())), eq(testUser))).thenReturn(true);

        CalendarSyncService.SyncOutcome outcome = calendarSyncService.incrementalSync(testUser);

        assertTrue(outcome.ok());
        assertEquals(1, outcome.processed());
        assertEquals("new_token_xyz", state.getNextSyncToken());
        assertEquals(pastFullSync, state.getLastFullSyncAt()); // Preserves lastFullSyncAt on incremental sync

        verify(calendarService).listIncrementalEvents("access_token_abc", "primary", "existing_token_abc");
        verify(calendarService, never()).listFullSync(any(), any(), any(Instant.class));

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
        Instant originalTrackingStart = Instant.now().minusSeconds(86400 * 10);
        GoogleCalendarIntegrationState state = GoogleCalendarIntegrationState.builder()
                .user(testUser)
                .calendarId("primary")
                .calendarEmail("test@econz.net")
                .integrationStatus(CalendarIntegrationStatus.CONNECTED)
                .nextSyncToken("expired_token_123")
                .trackingStartedAt(originalTrackingStart)
                .lastFullSyncAt(Instant.now().minusSeconds(86400))
                .build();
        when(integrationStateRepository.findByUserId(testUser.getId())).thenReturn(Optional.of(state));
        when(syncJobRepository.save(any(CalendarSyncJob.class))).thenAnswer(invocation -> invocation.getArgument(0));

        when(tokenService.getAccessToken(testUser)).thenReturn("access_token_abc");

        // Incremental sync returns 410 needs full sync
        when(calendarService.listIncrementalEvents("access_token_abc", "primary", "expired_token_123"))
                .thenReturn(GoogleCalendarService.SyncResult.needsFullSync());

        Event.Organizer organizer = new Event.Organizer().setEmail("test@econz.net");
        Event eventRecovered = new Event()
                .setId("g_evt_rec")
                .setSummary("Recovered Event")
                .setStatus("confirmed")
                .setOrganizer(organizer)
                .setStart(new EventDateTime().setDateTime(new com.google.api.client.util.DateTime(System.currentTimeMillis())))
                .setEnd(new EventDateTime().setDateTime(new com.google.api.client.util.DateTime(System.currentTimeMillis() + 3600000)));

        when(calendarService.listFullSync(eq("access_token_abc"), eq("primary"), eq(originalTrackingStart)))
                .thenReturn(new GoogleCalendarService.SyncResult(false, List.of(eventRecovered), "fresh_recovery_token"));

        when(meetingService.isTracked(argThat(e -> e != null && "g_evt_rec".equals(e.eventId())), eq(testUser))).thenReturn(false);

        CalendarSyncService.SyncOutcome outcome = calendarSyncService.syncForUser(testUser, CalendarSyncTriggerType.MANUAL);

        assertTrue(outcome.ok());
        assertEquals(1, outcome.processed());
        assertEquals("fresh_recovery_token", state.getNextSyncToken());
        assertEquals(originalTrackingStart, state.getTrackingStartedAt());

        verify(calendarService).listIncrementalEvents("access_token_abc", "primary", "expired_token_123");
        verify(calendarService).listFullSync(eq("access_token_abc"), eq("primary"), eq(originalTrackingStart));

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
                .calendarEmail("test@econz.net")
                .integrationStatus(CalendarIntegrationStatus.CONNECTED)
                .build();
        when(integrationStateRepository.findByUserId(testUser.getId())).thenReturn(Optional.of(state));
        when(syncJobRepository.save(any(CalendarSyncJob.class))).thenAnswer(invocation -> invocation.getArgument(0));

        when(tokenService.getAccessToken(testUser)).thenReturn("access_token_abc");

        Event cancelledEvent = new Event()
                .setId("g_evt_cancelled")
                .setStatus("cancelled");

        when(calendarService.listFullSync(eq("access_token_abc"), eq("primary"), any(Instant.class)))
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
                .calendarEmail("test@econz.net")
                .integrationStatus(CalendarIntegrationStatus.CONNECTED)
                .build();
        when(integrationStateRepository.findByUserId(testUser.getId())).thenReturn(Optional.of(state));
        when(syncJobRepository.save(any(CalendarSyncJob.class))).thenAnswer(invocation -> invocation.getArgument(0));

        when(tokenService.getAccessToken(testUser)).thenReturn("access_token_expired");

        GoogleJsonResponseException authEx = new GoogleJsonResponseException(
                new HttpResponseException.Builder(401, "Unauthorized", new HttpHeaders()),
                new GoogleJsonError()
        );
        when(calendarService.listFullSync(eq("access_token_expired"), eq("primary"), any(Instant.class)))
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
    @DisplayName("Requirement 1: Initial sync skips events that occurred completely before trackingStartedAt")
    void testInitialSyncSkipsEventsBeforeTrackingStartedAt() throws Exception {
        Instant trackingStart = Instant.ofEpochMilli(1700000000000L);
        GoogleCalendarIntegrationState state = GoogleCalendarIntegrationState.builder()
                .user(testUser)
                .calendarId("primary")
                .calendarEmail("test@econz.net")
                .integrationStatus(CalendarIntegrationStatus.CONNECTED)
                .trackingStartedAt(trackingStart)
                .build();
        when(integrationStateRepository.findByUserId(testUser.getId())).thenReturn(Optional.of(state));
        when(syncJobRepository.save(any(CalendarSyncJob.class))).thenAnswer(invocation -> invocation.getArgument(0));

        when(tokenService.getAccessToken(testUser)).thenReturn("access_token_abc");

        Event.Organizer organizer = new Event.Organizer().setEmail("test@econz.net");

        // Event 1: Completely before trackingStart (ended before trackingStart)
        Event historicalEvent = new Event()
                .setId("g_hist_1")
                .setAttendees(List.of(new com.google.api.services.calendar.model.EventAttendee().setEmail("john@customer.com")))
                .setSummary("Old Meeting")
                .setStatus("confirmed")
                .setOrganizer(organizer)
                .setStart(new EventDateTime().setDateTime(new com.google.api.client.util.DateTime(1690000000000L)))
                .setEnd(new EventDateTime().setDateTime(new com.google.api.client.util.DateTime(1690003600000L)));

        // Event 2: After trackingStart
        Event validEvent = new Event()
                .setId("g_valid_1")
                .setAttendees(List.of(new com.google.api.services.calendar.model.EventAttendee().setEmail("john@customer.com")))
                .setSummary("New Meeting")
                .setStatus("confirmed")
                .setOrganizer(organizer)
                .setStart(new EventDateTime().setDateTime(new com.google.api.client.util.DateTime(1700003600000L)))
                .setEnd(new EventDateTime().setDateTime(new com.google.api.client.util.DateTime(1700007200000L)));

        when(calendarService.listFullSync(eq("access_token_abc"), eq("primary"), eq(trackingStart)))
                .thenReturn(new GoogleCalendarService.SyncResult(false, List.of(historicalEvent, validEvent), "token_sync_test"));

        when(meetingService.isTracked(argThat(e -> e != null && "g_valid_1".equals(e.eventId())), eq(testUser))).thenReturn(false);

        CalendarSyncService.SyncOutcome outcome = calendarSyncService.initialSync(testUser);

        assertTrue(outcome.ok());
        assertEquals(1, outcome.processed());
        verify(meetingService, times(1)).upsertFromCalendarSync(any(), eq(testUser));
        verify(meetingService, never()).isTracked(argThat(e -> e != null && "g_hist_1".equals(e.eventId())), any());
    }

    @Test
    @DisplayName("Requirement 2: Sync skips events where user is neither organizer nor attendee")
    void testSyncSkipsNonParticipantEvents() throws Exception {
        GoogleCalendarIntegrationState state = GoogleCalendarIntegrationState.builder()
                .user(testUser)
                .calendarId("primary")
                .calendarEmail("pardhesh@econz.net")
                .integrationStatus(CalendarIntegrationStatus.CONNECTED)
                .trackingStartedAt(Instant.now().minusSeconds(3600))
                .build();
        when(integrationStateRepository.findByUserId(testUser.getId())).thenReturn(Optional.of(state));
        when(syncJobRepository.save(any(CalendarSyncJob.class))).thenAnswer(invocation -> invocation.getArgument(0));

        when(tokenService.getAccessToken(testUser)).thenReturn("access_token_abc");

        // Event where Dinesh is organizer and Saleh is attendee, Pardhesh is NOT participant
        com.google.api.services.calendar.model.EventAttendee salehAttendee =
                new com.google.api.services.calendar.model.EventAttendee().setEmail("saleh@econz.net");
        Event viewedEvent = new Event()
                .setId("g_dinesh_meeting")
                .setSummary("Internal Team Discussion")
                .setStatus("confirmed")
                .setOrganizer(new Event.Organizer().setEmail("dinesh@econz.net"))
                .setAttendees(List.of(salehAttendee))
                .setStart(new EventDateTime().setDateTime(new com.google.api.client.util.DateTime(System.currentTimeMillis())))
                .setEnd(new EventDateTime().setDateTime(new com.google.api.client.util.DateTime(System.currentTimeMillis() + 3600000)));

        when(calendarService.listFullSync(eq("access_token_abc"), eq("primary"), any(Instant.class)))
                .thenReturn(new GoogleCalendarService.SyncResult(false, List.of(viewedEvent), "sync_token"));

        CalendarSyncService.SyncOutcome outcome = calendarSyncService.initialSync(testUser);

        assertTrue(outcome.ok());
        assertEquals(0, outcome.processed());
        verify(meetingService, never()).upsertFromCalendarSync(any(), any());
    }

    @Test
    @DisplayName("Requirement 2: Sync includes events where user is attendee even if not organizer")
    void testSyncIncludesAttendeeEvents() throws Exception {
        GoogleCalendarIntegrationState state = GoogleCalendarIntegrationState.builder()
                .user(testUser)
                .calendarId("primary")
                .calendarEmail("pardhesh@econz.net")
                .integrationStatus(CalendarIntegrationStatus.CONNECTED)
                .trackingStartedAt(Instant.now().minusSeconds(3600))
                .build();
        when(integrationStateRepository.findByUserId(testUser.getId())).thenReturn(Optional.of(state));
        when(syncJobRepository.save(any(CalendarSyncJob.class))).thenAnswer(invocation -> invocation.getArgument(0));

        when(tokenService.getAccessToken(testUser)).thenReturn("access_token_abc");

        com.google.api.services.calendar.model.EventAttendee pardheshAttendee =
                new com.google.api.services.calendar.model.EventAttendee().setEmail("  PARDHESH@econz.net ");
        Event attendeeEvent = new Event()
                .setId("g_team_meeting")
                .setSummary("Quarterly Planning")
                .setStatus("confirmed")
                .setOrganizer(new Event.Organizer().setEmail("dinesh@econz.net"))
                .setAttendees(List.of(pardheshAttendee))
                .setStart(new EventDateTime().setDateTime(new com.google.api.client.util.DateTime(System.currentTimeMillis())))
                .setEnd(new EventDateTime().setDateTime(new com.google.api.client.util.DateTime(System.currentTimeMillis() + 3600000)));

        when(calendarService.listFullSync(eq("access_token_abc"), eq("primary"), any(Instant.class)))
                .thenReturn(new GoogleCalendarService.SyncResult(false, List.of(attendeeEvent), "sync_token"));
        when(meetingService.isTracked(argThat(e -> e != null && "g_team_meeting".equals(e.eventId())), eq(testUser))).thenReturn(false);

        CalendarSyncService.SyncOutcome outcome = calendarSyncService.initialSync(testUser);

        assertTrue(outcome.ok());
        assertEquals(1, outcome.processed());
        verify(meetingService, times(1)).upsertFromCalendarSync(any(), eq(testUser));
    }

    @Test
    @DisplayName("Requirement 1: storeToken preserves trackingStartedAt if integration already exists")
    void testStoreTokenPreservesTrackingStartedAt() {
        Instant originalStartedAt = Instant.ofEpochMilli(1600000000000L);
        GoogleCalendarIntegrationState existingState = GoogleCalendarIntegrationState.builder()
                .user(testUser)
                .calendarId("primary")
                .calendarEmail("test@econz.net")
                .integrationStatus(CalendarIntegrationStatus.REAUTH_REQUIRED)
                .trackingStartedAt(originalStartedAt)
                .build();

        when(integrationStateRepository.findByUserId(testUser.getId())).thenReturn(Optional.of(existingState));

        calendarSyncService.ensureIntegrationState(testUser);

        assertEquals(originalStartedAt, existingState.getTrackingStartedAt());
        assertEquals(CalendarIntegrationStatus.CONNECTED, existingState.getIntegrationStatus());
        verify(integrationStateRepository).save(existingState);
    }

    @Test
    @DisplayName("isUserParticipant helper method tests")
    void testIsUserParticipantHelper() {
        // Organizer matches
        Event event1 = new Event().setOrganizer(new Event.Organizer().setEmail("user@example.com"));
        assertTrue(CalendarSyncService.isUserParticipant(event1, "user@example.com"));
        assertTrue(CalendarSyncService.isUserParticipant(event1, " USER@example.com "));

        // Organizer self = true
        Event eventSelfOrg = new Event().setOrganizer(new Event.Organizer().setSelf(true));
        assertTrue(CalendarSyncService.isUserParticipant(eventSelfOrg, "any@example.com"));

        // Attendee matches
        Event event2 = new Event()
                .setOrganizer(new Event.Organizer().setEmail("boss@example.com"))
                .setAttendees(List.of(new com.google.api.services.calendar.model.EventAttendee().setEmail("user@example.com")));
        assertTrue(CalendarSyncService.isUserParticipant(event2, "user@example.com"));

        // Attendee self = true
        Event eventSelfAtt = new Event()
                .setOrganizer(new Event.Organizer().setEmail("boss@example.com"))
                .setAttendees(List.of(new com.google.api.services.calendar.model.EventAttendee().setSelf(true)));
        assertTrue(CalendarSyncService.isUserParticipant(eventSelfAtt, "any@example.com"));

        // Neither organizer nor attendee
        Event event3 = new Event()
                .setOrganizer(new Event.Organizer().setEmail("boss@example.com"))
                .setAttendees(List.of(new com.google.api.services.calendar.model.EventAttendee().setEmail("colleague@example.com")));
        assertFalse(CalendarSyncService.isUserParticipant(event3, "user@example.com"));
        assertFalse(CalendarSyncService.isUserParticipant(null, "user@example.com"));
        assertFalse(CalendarSyncService.isUserParticipant(event3, null));
        assertFalse(CalendarSyncService.isUserParticipant(event3, ""));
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

    @Test
    @DisplayName("hasOtherAttendee - only another person counts, not the user, a room or an empty list")
    void hasOtherAttendee() {
        Event solo = new Event();
        assertFalse(CalendarSyncService.hasOtherAttendee(solo, "me@econz.net", "me@econz.net"));

        Event selfAndRoom = new Event().setAttendees(List.of(
                new com.google.api.services.calendar.model.EventAttendee().setEmail("me@econz.net").setSelf(true),
                new com.google.api.services.calendar.model.EventAttendee().setEmail("room@resource.calendar.google.com").setResource(true)));
        assertFalse(CalendarSyncService.hasOtherAttendee(selfAndRoom, "me@econz.net", "me@econz.net"));

        Event withCustomer = new Event().setAttendees(List.of(
                new com.google.api.services.calendar.model.EventAttendee().setEmail("ME@econz.net"),
                new com.google.api.services.calendar.model.EventAttendee().setEmail("john@customer.com")));
        assertTrue(CalendarSyncService.hasOtherAttendee(withCustomer, "me@econz.net", "me@econz.net"));
    }
}

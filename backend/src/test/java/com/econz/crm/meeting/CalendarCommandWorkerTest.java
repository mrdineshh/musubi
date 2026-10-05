package com.econz.crm.meeting;

import com.econz.crm.activity.Activity;
import com.econz.crm.activity.ActivityType;
import com.econz.crm.email.UserOAuthToken;
import com.econz.crm.email.UserOAuthTokenRepository;
import com.econz.crm.event.CrmEventEnvelope;
import com.econz.crm.user.User;
import com.econz.crm.user.UserRepository;
import com.google.api.client.googleapis.json.GoogleJsonError;
import com.google.api.client.googleapis.json.GoogleJsonResponseException;
import com.google.api.client.http.HttpHeaders;
import com.google.api.client.http.HttpResponseException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.io.IOException;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
public class CalendarCommandWorkerTest {

    @Mock
    private MeetingRepository meetingRepository;

    @Mock
    private MeetingAttendeeRepository attendeeRepository;

    @Mock
    private GoogleCalendarService googleCalendarService;

    @Mock
    private GoogleCalendarIntegrationStateRepository integrationStateRepository;

    @Mock
    private UserOAuthTokenRepository oauthTokenRepository;

    @Mock
    private UserRepository userRepository;

    @InjectMocks
    private CalendarCommandWorker worker;

    private User testUser;
    private Meeting testMeeting;
    private Activity testActivity;
    private UserOAuthToken testToken;
    private GoogleCalendarIntegrationState integrationState;

    @BeforeEach
    void setUp() {
        testUser = User.builder()
                .id(UUID.randomUUID())
                .name("Test Agent")
                .email("agent@econz.test")
                .isActive(true)
                .build();

        testActivity = Activity.builder()
                .id(UUID.randomUUID())
                .activityType(ActivityType.MEETING)
                .subject("Strategy Sync")
                .createdBy(testUser)
                .build();

        testMeeting = Meeting.builder()
                .id(UUID.randomUUID())
                .activity(testActivity)
                .title("Strategy Sync")
                .description("Q4 Planning")
                .startTime(Instant.now().plusSeconds(3600))
                .endTime(Instant.now().plusSeconds(7200))
                .timeZone("UTC")
                .location("Meeting Room A")
                .locationType(MeetingLocationType.PHYSICAL)
                .status(MeetingStatus.CONFIRMED)
                .outcome(MeetingOutcome.SCHEDULED)
                .source(MeetingSource.CRM)
                .build();

        testToken = UserOAuthToken.builder()
                .id(UUID.randomUUID())
                .user(testUser)
                .provider("GOOGLE")
                .accessToken("mock-google-access-token")
                .build();

        integrationState = GoogleCalendarIntegrationState.builder()
                .id(UUID.randomUUID())
                .user(testUser)
                .integrationStatus(CalendarIntegrationStatus.CONNECTED)
                .build();
    }

    @Test
    @DisplayName("Loop Prevention: Events originating from GOOGLE_CALENDAR are skipped")
    void testProcessMeetingCommand_GoogleCalendarSource_Skipped() {
        CrmEventEnvelope envelope = CrmEventEnvelope.builder()
                .eventId(UUID.randomUUID())
                .eventType("MEETING_CREATED")
                .aggregateId(testMeeting.getId())
                .payload(Map.of("source", "GOOGLE_CALENDAR", "title", "Calendar Meeting"))
                .build();

        worker.processMeetingCommand(envelope);

        verifyNoInteractions(meetingRepository);
        verifyNoInteractions(googleCalendarService);
    }

    @Test
    @DisplayName("Null or empty envelope / aggregateId is skipped gracefully")
    void testProcessMeetingCommand_NullEnvelope_Skipped() {
        worker.processMeetingCommand(null);
        worker.processMeetingCommand(CrmEventEnvelope.builder().build());

        verifyNoInteractions(meetingRepository);
        verifyNoInteractions(googleCalendarService);
    }

    @Test
    @DisplayName("Meeting not found in CRM is skipped gracefully")
    void testProcessMeetingCommand_MeetingNotFound_Skipped() {
        UUID meetingId = UUID.randomUUID();
        CrmEventEnvelope envelope = CrmEventEnvelope.builder()
                .eventId(UUID.randomUUID())
                .eventType("MEETING_CREATED")
                .aggregateId(meetingId)
                .actorUserId(testUser.getId())
                .payload(Map.of("source", "CRM"))
                .build();

        when(meetingRepository.findById(meetingId)).thenReturn(Optional.empty());

        worker.processMeetingCommand(envelope);

        verify(meetingRepository).findById(meetingId);
        verifyNoInteractions(googleCalendarService);
    }

    @Test
    @DisplayName("No OAuth token on file skips Google Calendar call without failure")
    void testProcessMeetingCommand_NoOAuthToken_Skipped() {
        CrmEventEnvelope envelope = CrmEventEnvelope.builder()
                .eventId(UUID.randomUUID())
                .eventType("MEETING_CREATED")
                .aggregateId(testMeeting.getId())
                .actorUserId(testUser.getId())
                .payload(Map.of("source", "CRM"))
                .build();

        when(meetingRepository.findById(testMeeting.getId())).thenReturn(Optional.of(testMeeting));
        when(userRepository.findById(testUser.getId())).thenReturn(Optional.of(testUser));
        when(oauthTokenRepository.findByUserId(testUser.getId())).thenReturn(Optional.empty());

        worker.processMeetingCommand(envelope);

        verifyNoInteractions(googleCalendarService);
    }

    @Test
    @DisplayName("MEETING_CREATED: Inserts event in Google Calendar and saves googleEventId on Meeting")
    void testProcessMeetingCommand_MeetingCreated_Success() throws Exception {
        CrmEventEnvelope envelope = CrmEventEnvelope.builder()
                .eventId(UUID.randomUUID())
                .eventType("MEETING_CREATED")
                .aggregateId(testMeeting.getId())
                .actorUserId(testUser.getId())
                .payload(Map.of("source", "CRM"))
                .build();

        when(meetingRepository.findById(testMeeting.getId())).thenReturn(Optional.of(testMeeting));
        when(userRepository.findById(testUser.getId())).thenReturn(Optional.of(testUser));
        when(oauthTokenRepository.findByUserId(testUser.getId())).thenReturn(Optional.of(testToken));
        when(attendeeRepository.findByMeetingId(testMeeting.getId())).thenReturn(List.of(
                MeetingAttendee.builder().email("client@acme.test").build()
        ));
        when(googleCalendarService.insertEvent(eq("mock-google-access-token"), eq("Strategy Sync"),
                eq("Q4 Planning"), eq(testMeeting.getStartTime()), eq(testMeeting.getEndTime()),
                eq("UTC"), eq("Meeting Room A"), eq(false), anyList()))
                .thenReturn(new GoogleCalendarService.CalendarEventResult("g-event-101", "primary", null));

        worker.processMeetingCommand(envelope);

        assertEquals("g-event-101", testMeeting.getGoogleEventId());
        assertEquals("primary", testMeeting.getGoogleCalendarId());
        verify(meetingRepository).save(testMeeting);
    }

    @Test
    @DisplayName("MEETING_CREATED: Already has googleEventId delegates to updateEvent")
    void testProcessMeetingCommand_MeetingCreated_AlreadyHasGoogleEventId_DelegatesToUpdate() throws Exception {
        testMeeting.setGoogleEventId("g-event-existing");
        testMeeting.setGoogleCalendarId("primary");

        CrmEventEnvelope envelope = CrmEventEnvelope.builder()
                .eventId(UUID.randomUUID())
                .eventType("MEETING_CREATED")
                .aggregateId(testMeeting.getId())
                .actorUserId(testUser.getId())
                .payload(Map.of("source", "CRM"))
                .build();

        when(meetingRepository.findById(testMeeting.getId())).thenReturn(Optional.of(testMeeting));
        when(userRepository.findById(testUser.getId())).thenReturn(Optional.of(testUser));
        when(oauthTokenRepository.findByUserId(testUser.getId())).thenReturn(Optional.of(testToken));
        when(attendeeRepository.findByMeetingId(testMeeting.getId())).thenReturn(List.of());

        worker.processMeetingCommand(envelope);

        verify(googleCalendarService).updateEvent(eq("mock-google-access-token"), eq("primary"),
                eq("g-event-existing"), eq("Strategy Sync"), eq("Q4 Planning"),
                eq(testMeeting.getStartTime()), eq(testMeeting.getEndTime()), eq("UTC"),
                eq("Meeting Room A"), anyList());
        verify(googleCalendarService, never()).insertEvent(any(), any(), any(), any(), any(), any(), any(), anyBoolean(), anyList());
    }

    @Test
    @DisplayName("MEETING_UPDATED: Propagates updates to Google Calendar")
    void testProcessMeetingCommand_MeetingUpdated_Success() throws Exception {
        testMeeting.setGoogleEventId("g-event-update-123");
        testMeeting.setGoogleCalendarId("primary");

        CrmEventEnvelope envelope = CrmEventEnvelope.builder()
                .eventId(UUID.randomUUID())
                .eventType("MEETING_UPDATED")
                .aggregateId(testMeeting.getId())
                .actorUserId(testUser.getId())
                .payload(Map.of("source", "CRM"))
                .build();

        when(meetingRepository.findById(testMeeting.getId())).thenReturn(Optional.of(testMeeting));
        when(userRepository.findById(testUser.getId())).thenReturn(Optional.of(testUser));
        when(oauthTokenRepository.findByUserId(testUser.getId())).thenReturn(Optional.of(testToken));
        when(attendeeRepository.findByMeetingId(testMeeting.getId())).thenReturn(List.of());

        worker.processMeetingCommand(envelope);

        verify(googleCalendarService).updateEvent(eq("mock-google-access-token"), eq("primary"),
                eq("g-event-update-123"), eq("Strategy Sync"), eq("Q4 Planning"),
                eq(testMeeting.getStartTime()), eq(testMeeting.getEndTime()), eq("UTC"),
                eq("Meeting Room A"), anyList());
    }

    @Test
    @DisplayName("MEETING_CANCELLED: Cancels event in Google Calendar")
    void testProcessMeetingCommand_MeetingCancelled_Success() throws Exception {
        testMeeting.setGoogleEventId("g-event-cancel-456");
        testMeeting.setGoogleCalendarId("primary");

        CrmEventEnvelope envelope = CrmEventEnvelope.builder()
                .eventId(UUID.randomUUID())
                .eventType("MEETING_CANCELLED")
                .aggregateId(testMeeting.getId())
                .actorUserId(testUser.getId())
                .payload(Map.of("source", "CRM"))
                .build();

        when(meetingRepository.findById(testMeeting.getId())).thenReturn(Optional.of(testMeeting));
        when(userRepository.findById(testUser.getId())).thenReturn(Optional.of(testUser));
        when(oauthTokenRepository.findByUserId(testUser.getId())).thenReturn(Optional.of(testToken));

        worker.processMeetingCommand(envelope);

        verify(googleCalendarService).cancelEvent("mock-google-access-token", "primary", "g-event-cancel-456");
    }

    @Test
    @DisplayName("MEETING_CANCELLED: Skips Google Calendar call if meeting has no googleEventId")
    void testProcessMeetingCommand_MeetingCancelled_NoGoogleEventId_Skipped() throws Exception {
        testMeeting.setGoogleEventId(null);

        CrmEventEnvelope envelope = CrmEventEnvelope.builder()
                .eventId(UUID.randomUUID())
                .eventType("MEETING_CANCELLED")
                .aggregateId(testMeeting.getId())
                .actorUserId(testUser.getId())
                .payload(Map.of("source", "CRM"))
                .build();

        when(meetingRepository.findById(testMeeting.getId())).thenReturn(Optional.of(testMeeting));
        when(userRepository.findById(testUser.getId())).thenReturn(Optional.of(testUser));
        when(oauthTokenRepository.findByUserId(testUser.getId())).thenReturn(Optional.of(testToken));

        worker.processMeetingCommand(envelope);

        verify(googleCalendarService, never()).cancelEvent(any(), any(), any());
    }

    @Test
    @DisplayName("Auth Failure: Marks REAUTH_REQUIRED and does not rethrow exception")
    void testProcessMeetingCommand_AuthError_MarksReauthRequired() throws Exception {
        testMeeting.setGoogleEventId("g-event-auth-fail");
        testMeeting.setGoogleCalendarId("primary");

        CrmEventEnvelope envelope = CrmEventEnvelope.builder()
                .eventId(UUID.randomUUID())
                .eventType("MEETING_CANCELLED")
                .aggregateId(testMeeting.getId())
                .actorUserId(testUser.getId())
                .payload(Map.of("source", "CRM"))
                .build();

        when(meetingRepository.findById(testMeeting.getId())).thenReturn(Optional.of(testMeeting));
        when(userRepository.findById(testUser.getId())).thenReturn(Optional.of(testUser));
        when(oauthTokenRepository.findByUserId(testUser.getId())).thenReturn(Optional.of(testToken));
        when(integrationStateRepository.findByUserId(testUser.getId())).thenReturn(Optional.of(integrationState));

        HttpResponseException.Builder httpBuilder = new HttpResponseException.Builder(401, "Unauthorized", new HttpHeaders());
        GoogleJsonResponseException authEx = new GoogleJsonResponseException(httpBuilder, new GoogleJsonError());
        doThrow(authEx).when(googleCalendarService).cancelEvent(any(), any(), any());

        assertDoesNotThrow(() -> worker.processMeetingCommand(envelope));

        verify(integrationStateRepository).save(integrationState);
        assertEquals(CalendarIntegrationStatus.REAUTH_REQUIRED, integrationState.getIntegrationStatus());
    }

    @Test
    @DisplayName("Transient Failure: Rethrows RuntimeException to trigger retry / DLQ")
    void testProcessMeetingCommand_TransientError_ThrowsRuntimeException() throws Exception {
        testMeeting.setGoogleEventId("g-event-transient-fail");
        testMeeting.setGoogleCalendarId("primary");

        CrmEventEnvelope envelope = CrmEventEnvelope.builder()
                .eventId(UUID.randomUUID())
                .eventType("MEETING_CANCELLED")
                .aggregateId(testMeeting.getId())
                .actorUserId(testUser.getId())
                .payload(Map.of("source", "CRM"))
                .build();

        when(meetingRepository.findById(testMeeting.getId())).thenReturn(Optional.of(testMeeting));
        when(userRepository.findById(testUser.getId())).thenReturn(Optional.of(testUser));
        when(oauthTokenRepository.findByUserId(testUser.getId())).thenReturn(Optional.of(testToken));

        doThrow(new IOException("Network timeout")).when(googleCalendarService).cancelEvent(any(), any(), any());

        RuntimeException ex = assertThrows(RuntimeException.class, () -> worker.processMeetingCommand(envelope));
        assertTrue(ex.getMessage().contains("Failed to push meeting change to Google Calendar"));
    }
}

package com.econz.crm.meeting;

import com.econz.crm.common.response.ApiResponse;
import com.econz.crm.contact.Contact;
import com.econz.crm.contact.ContactRepository;
import com.econz.crm.meeting.CalendarIntegrationController.CalendarEventContextResponse;
import com.econz.crm.meeting.MeetingContactMatcher.AttendeeResolution;
import com.econz.crm.user.User;
import com.econz.crm.user.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.ResponseEntity;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
public class CalendarIntegrationControllerTest {

    @Mock
    private MeetingRepository meetingRepository;
    @Mock
    private MeetingAttendeeRepository meetingAttendeeRepository;
    @Mock
    private MeetingService meetingService;
    @Mock
    private CalendarSyncService calendarSyncService;
    @Mock
    private MeetingContactMatcher contactMatcher;
    @Mock
    private ContactRepository contactRepository;
    @Mock
    private UserRepository userRepository;

    @InjectMocks
    private CalendarIntegrationController controller;

    private User testUser;

    @BeforeEach
    void setUp() {
        testUser = User.builder()
                .id(UUID.randomUUID())
                .name("Pardhesh Maddala")
                .email("pardhesh.m@econz.net")
                .build();
    }

    @Test
    @DisplayName("getEventContext - draft event with identical title to old meeting does NOT load old meeting or its contacts")
    void testGetEventContext_DraftEvent_IdenticalTitle_NeverLoadsOldMeeting() {
        // Given an old meeting exists with the same title in DB
        // But the request has no eventId (it is a new draft)
        String title = "test meeting";

        lenient().when(contactMatcher.resolve(eq(testUser.getEmail()), any()))
                .thenReturn(AttendeeResolution.forCrmUser(testUser, testUser.getEmail(), testUser.getName()));

        ResponseEntity<ApiResponse<CalendarEventContextResponse>> resp = controller.getEventContext(
                null, // eventId is null
                title,
                "primary",
                testUser.getEmail(),
                List.of(), // no attendees added yet
                testUser
        );

        assertNotNull(resp);
        assertEquals(200, resp.getStatusCode().value());
        assertNotNull(resp.getBody());
        CalendarEventContextResponse data = resp.getBody().getData();
        assertNotNull(data);

        // Verification: Must NOT be tracked in CRM and must NOT have any meeting or contacts attached
        assertFalse(data.isTrackedInCrm());
        assertNull(data.getMeeting());
        assertTrue(data.getCrmContactAttendees().isEmpty());
        assertTrue(data.getUnknownAttendees().isEmpty());

        // Verify meetingRepository was NEVER queried by title
        verify(meetingRepository, never()).findByTitleIgnoreCaseAndOrganizerEmailIgnoreCase(any(), any());
        verify(meetingRepository, never()).findByTitleIgnoreCase(any());
    }

    @Test
    @DisplayName("getEventContext - draft event resolves only currently typed attendee emails")
    void testGetEventContext_DraftEvent_ResolvesOnlyActiveAttendees() {
        String title = "test meeting";
        String contactEmail = "client@example.com";

        Contact mockContact = Contact.builder()
                .id(UUID.randomUUID())
                .firstName("Alice")
                .lastName("Smith")
                .email(contactEmail)
                .build();

        lenient().when(contactMatcher.resolve(eq(testUser.getEmail()), any()))
                .thenReturn(AttendeeResolution.forCrmUser(testUser, testUser.getEmail(), testUser.getName()));

        when(contactMatcher.resolve(eq(contactEmail), any()))
                .thenReturn(AttendeeResolution.forCrmContact(mockContact, contactEmail, "Alice Smith"));

        ResponseEntity<ApiResponse<CalendarEventContextResponse>> resp = controller.getEventContext(
                null,
                title,
                "primary",
                testUser.getEmail(),
                List.of(contactEmail),
                testUser
        );

        assertNotNull(resp);
        CalendarEventContextResponse data = resp.getBody().getData();
        assertNotNull(data);
        assertFalse(data.isTrackedInCrm());
        assertEquals(1, data.getCrmContactAttendees().size());
        assertEquals("client@example.com", data.getCrmContactAttendees().get(0).getEmail());
        assertEquals("Alice Smith", data.getCrmContactAttendees().get(0).getDisplayName());

        verify(meetingRepository, never()).findByTitleIgnoreCaseAndOrganizerEmailIgnoreCase(any(), any());
    }
}

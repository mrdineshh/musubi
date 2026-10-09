package com.econz.crm.meeting;

import com.econz.crm.access.RecordAccessService;
import com.econz.crm.activity.Activity;
import com.econz.crm.activity.ActivityRepository;
import com.econz.crm.activity.ActivityType;
import com.econz.crm.association.AssociationRepository;
import com.econz.crm.association.ObjectType;
import com.econz.crm.association.dto.AssociationRef;
import com.econz.crm.audit.AuditLogService;
import com.econz.crm.common.exception.ForbiddenException;
import com.econz.crm.company.Company;
import com.econz.crm.company.CompanyRepository;
import com.econz.crm.contact.Contact;
import com.econz.crm.contact.ContactRepository;
import com.econz.crm.contact.ContactService;
import com.econz.crm.contact.dto.ContactCreateRequest;
import com.econz.crm.contact.dto.ContactResponse;
import com.econz.crm.email.UserOAuthToken;
import com.econz.crm.email.UserOAuthTokenRepository;
import com.econz.crm.event.CrmEventType;
import com.econz.crm.meeting.MeetingContactMatcher.AttendeeResolution;
import com.econz.crm.meeting.dto.MeetingCreateRequest;
import com.econz.crm.meeting.dto.MeetingOutcomeUpdateRequest;
import com.econz.crm.meeting.dto.MeetingResponse;
import com.econz.crm.meeting.dto.MeetingUpdateRequest;
import com.econz.crm.outbox.OutboxService;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
public class MeetingServiceUnitTest {

    @Mock
    private MeetingRepository meetingRepository;
    @Mock
    private MeetingAttendeeRepository attendeeRepository;
    @Mock
    private ActivityRepository activityRepository;
    @Mock
    private AssociationRepository associationRepository;
    @Mock
    private MeetingContactMatcher contactMatcher;
    @Mock
    private ContactRepository contactRepository;
    @Mock
    private ContactService contactService;
    @Mock
    private CompanyRepository companyRepository;
    @Mock
    private UserOAuthTokenRepository oauthTokenRepository;
    @Mock
    private GoogleCalendarService googleCalendarService;
    @Mock
    private OutboxService outboxService;
    @Mock
    private AuditLogService auditLogService;
    @Mock
    private RbacService rbacService;
    @Mock
    private RecordAccessService recordAccessService;

    @InjectMocks
    private MeetingService meetingService;

    private User testUser;
    private Contact testContact;
    private User colleagueUser;
    private Company testCompany;

    @BeforeEach
    void setUp() {
        testUser = User.builder()
                .id(UUID.randomUUID())
                .name("Sarah Sales")
                .email("sarah@econz.net")
                .isActive(true)
                .build();

        colleagueUser = User.builder()
                .id(UUID.randomUUID())
                .name("Dan Engineer")
                .email("dan@econz.net")
                .isActive(true)
                .build();

        testCompany = Company.builder()
                .id(UUID.randomUUID())
                .companyName("Acme Corp")
                .domain("customer.com")
                .build();

        testContact = Contact.builder()
                .id(UUID.randomUUID())
                .firstName("John")
                .lastName("Doe")
                .email("john@customer.com")
                .company(testCompany)
                .build();
    }

    @Test
    @DisplayName("create - creates Activity, Meeting, resolves attendees, creates Contact association, and appends Outbox event")
    void testCreateMeeting() {
        UUID companyId = UUID.randomUUID();
        Instant now = Instant.now();
        Instant end = now.plus(1, ChronoUnit.HOURS);

        MeetingCreateRequest.AttendeeRequest attContact = new MeetingCreateRequest.AttendeeRequest("john@customer.com", "John Doe", AttendeeType.REQUIRED);
        MeetingCreateRequest.AttendeeRequest attUser = new MeetingCreateRequest.AttendeeRequest("dan@econz.net", "Dan Engineer", AttendeeType.OPTIONAL);

        MeetingCreateRequest req = MeetingCreateRequest.builder()
                .title("Product Demo")
                .description("Demo of Econz CRM features")
                .internalNote("Internal prep note: VIP customer")
                .startTime(now)
                .endTime(end)
                .timeZone("Asia/Kolkata")
                .location("Meeting Room 1")
                .locationType("PHYSICAL")
                .addGoogleMeet(false)
                .attendees(List.of(attContact, attUser))
                .associations(List.of(AssociationRef.builder().objectType(ObjectType.COMPANY).recordId(companyId).build()))
                .build();

        when(contactMatcher.resolve("john@customer.com", "John Doe"))
                .thenReturn(AttendeeResolution.forCrmContact(testContact, "john@customer.com", "John Doe"));
        when(contactMatcher.resolve("dan@econz.net", "Dan Engineer"))
                .thenReturn(AttendeeResolution.forCrmUser(colleagueUser, "dan@econz.net", "Dan Engineer"));

        when(activityRepository.saveAndFlush(any(Activity.class))).thenAnswer(inv -> {
            Activity a = inv.getArgument(0);
            a.setId(UUID.randomUUID());
            return a;
        });

        when(meetingRepository.save(any(Meeting.class))).thenAnswer(inv -> {
            Meeting m = inv.getArgument(0);
            if (m.getId() == null) m.setId(UUID.randomUUID());
            return m;
        });

        MeetingResponse resp = meetingService.create(req, testUser);

        assertNotNull(resp);
        assertEquals("Product Demo", resp.getTitle());
        assertEquals("SCHEDULED", resp.getOutcome());
        assertEquals("CONFIRMED", resp.getStatus());

        // Verify Activity created with internal note stored in body
        ArgumentCaptor<Activity> actCaptor = ArgumentCaptor.forClass(Activity.class);
        verify(activityRepository).saveAndFlush(actCaptor.capture());
        Activity savedActivity = actCaptor.getValue();
        assertEquals(ActivityType.MEETING, savedActivity.getActivityType());
        assertEquals("Product Demo", savedActivity.getSubject());
        assertEquals("Internal prep note: VIP customer", savedActivity.getBody());

        // Verify Meeting created with public description
        ArgumentCaptor<Meeting> meetCaptor = ArgumentCaptor.forClass(Meeting.class);
        verify(meetingRepository).save(meetCaptor.capture());
        Meeting savedMeeting = meetCaptor.getValue();
        assertEquals("Demo of Econz CRM features", savedMeeting.getDescription());
        assertEquals(MeetingSource.CRM, savedMeeting.getSource());

        // Verify attendees saved
        ArgumentCaptor<MeetingAttendee> attCaptor = ArgumentCaptor.forClass(MeetingAttendee.class);
        verify(attendeeRepository, atLeast(2)).save(attCaptor.capture());

        List<MeetingAttendee> capturedAttendees = attCaptor.getAllValues();
        assertTrue(capturedAttendees.stream().anyMatch(a -> a.isCrmContact() && a.getContact().equals(testContact)));
        assertTrue(capturedAttendees.stream().anyMatch(a -> a.isCrmUser() && a.getCrmUser().equals(colleagueUser)));

        // Verify automatic Association created for Contact (ACTIVITY -> CONTACT)
        verify(associationRepository).save(argThat(assoc ->
                assoc.getFromObjectType() == ObjectType.ACTIVITY &&
                assoc.getToObjectType() == ObjectType.CONTACT &&
                assoc.getToRecordId().equals(testContact.getId())
        ));

        // Verify manual association created for Company (ACTIVITY -> COMPANY)
        verify(associationRepository).save(argThat(assoc ->
                assoc.getFromObjectType() == ObjectType.ACTIVITY &&
                assoc.getToObjectType() == ObjectType.COMPANY &&
                assoc.getToRecordId().equals(companyId)
        ));

        // Verify outbox event appended
        verify(outboxService).appendEvent(eq(CrmEventType.MEETING_CREATED), eq("MEETING"), any(UUID.class), eq(testUser.getId()), anyMap());
    }

    @Test
    @DisplayName("update - updates fields and reconciles attendees")
    void testUpdateMeeting() {
        UUID meetingId = UUID.randomUUID();
        Activity activity = Activity.builder().id(UUID.randomUUID()).subject("Old Title").build();
        Meeting meeting = Meeting.builder()
                .id(meetingId)
                .title("Old Title")
                .organizerEmail(testUser.getEmail())
                .activity(activity)
                .googleEventId("g_event_123")
                .googleCalendarId("primary")
                .status(MeetingStatus.CONFIRMED)
                .outcome(MeetingOutcome.SCHEDULED)
                .build();

        when(meetingRepository.findById(meetingId)).thenReturn(Optional.of(meeting));
        when(recordAccessService.canAccessActivity(testUser, activity)).thenReturn(true);
        when(meetingRepository.save(any(Meeting.class))).thenAnswer(inv -> inv.getArgument(0));

        MeetingUpdateRequest req = MeetingUpdateRequest.builder()
                .title("Updated Title")
                .internalNote("New Note")
                .build();

        MeetingResponse resp = meetingService.update(meetingId, req, testUser);

        assertNotNull(resp);
        assertEquals("Updated Title", meeting.getTitle());
        assertEquals("Updated Title", activity.getSubject());
        assertEquals("New Note", activity.getBody());

        verify(outboxService).appendEvent(eq(CrmEventType.MEETING_UPDATED), eq("MEETING"), eq(meetingId), eq(testUser.getId()), anyMap());
    }

    @Test
    @DisplayName("cancel - sets CANCELLED status and outcome and pushes to Google Calendar")
    void testCancelMeeting() throws Exception {
        UUID meetingId = UUID.randomUUID();
        Activity activity = Activity.builder().id(UUID.randomUUID()).subject("Meeting").build();
        Meeting meeting = Meeting.builder()
                .id(meetingId)
                .organizerEmail(testUser.getEmail())
                .activity(activity)
                .googleEventId("g_event_123")
                .googleCalendarId("primary")
                .status(MeetingStatus.CONFIRMED)
                .outcome(MeetingOutcome.SCHEDULED)
                .build();

        when(meetingRepository.findById(meetingId)).thenReturn(Optional.of(meeting));
        when(recordAccessService.canAccessActivity(testUser, activity)).thenReturn(true);
        when(oauthTokenRepository.findByUserId(testUser.getId()))
                .thenReturn(Optional.of(UserOAuthToken.builder().accessToken("token123").build()));

        String status = meetingService.cancel(meetingId, null, testUser);

        assertEquals("SYNCED", status);
        assertEquals(MeetingStatus.CANCELLED, meeting.getStatus());
        assertEquals(MeetingOutcome.CANCELLED, meeting.getOutcome());
        verify(googleCalendarService).cancelEvent("token123", "primary", "g_event_123");
        verify(outboxService).appendEvent(eq(CrmEventType.MEETING_CANCELLED), eq("MEETING"), eq(meetingId), eq(testUser.getId()), anyMap());
    }

    @Test
    @DisplayName("updateOutcome - updates outcome in CRM without touching Google Calendar")
    void testUpdateOutcome() {
        UUID meetingId = UUID.randomUUID();
        Activity activity = Activity.builder().id(UUID.randomUUID()).build();
        Meeting meeting = Meeting.builder()
                .id(meetingId)
                .organizerEmail(testUser.getEmail())
                .activity(activity)
                .outcome(MeetingOutcome.SCHEDULED)
                .build();

        when(meetingRepository.findById(meetingId)).thenReturn(Optional.of(meeting));
        when(recordAccessService.canAccessActivity(testUser, activity)).thenReturn(true);
        when(meetingRepository.save(any(Meeting.class))).thenAnswer(inv -> inv.getArgument(0));

        MeetingOutcomeUpdateRequest req = new MeetingOutcomeUpdateRequest("COMPLETED");
        MeetingResponse resp = meetingService.updateOutcome(meetingId, req, testUser);

        assertNotNull(resp);
        assertEquals(MeetingOutcome.COMPLETED, meeting.getOutcome());
        verifyNoInteractions(googleCalendarService);
        verify(outboxService).appendEvent(eq(CrmEventType.MEETING_OUTCOME_UPDATED), eq("MEETING"), eq(meetingId), eq(testUser.getId()), anyMap());
    }

    @Test
    @DisplayName("createContactFromAttendee - creates Contact, links attendee, and creates Association")
    void testCreateContactFromAttendee() {
        UUID meetingId = UUID.randomUUID();
        UUID attendeeId = UUID.randomUUID();
        Activity activity = Activity.builder().id(UUID.randomUUID()).build();
        Meeting meeting = Meeting.builder()
                .id(meetingId)
                .activity(activity)
                .build();

        MeetingAttendee attendee = MeetingAttendee.builder()
                .id(attendeeId)
                .meeting(meeting)
                .email("newcontact@customer.com")
                .displayName("New Contact")
                .build();

        when(meetingRepository.findById(meetingId)).thenReturn(Optional.of(meeting));
        when(attendeeRepository.findById(attendeeId)).thenReturn(Optional.of(attendee));
        when(contactRepository.findByEmailIgnoreCase("newcontact@customer.com")).thenReturn(Optional.empty());

        UUID createdContactId = UUID.randomUUID();
        ContactResponse createdCr = ContactResponse.builder().id(createdContactId).email("newcontact@customer.com").build();
        when(contactService.create(any(ContactCreateRequest.class), eq(testUser))).thenReturn(createdCr);

        Contact createdContact = Contact.builder().id(createdContactId).email("newcontact@customer.com").company(testCompany).build();
        when(contactRepository.findById(createdContactId)).thenReturn(Optional.of(createdContact));

        ContactCreateRequest contactReq = new ContactCreateRequest();
        contactReq.setFirstName("New");
        contactReq.setLastName("Contact");
        contactReq.setEmail("newcontact@customer.com");

        meetingService.createContactFromAttendee(meetingId, attendeeId, contactReq, testUser);

        assertEquals(createdContact, attendee.getContact());
        verify(attendeeRepository).save(attendee);

        // Verify Association created
        verify(associationRepository).save(argThat(assoc ->
                assoc.getFromObjectType() == ObjectType.ACTIVITY &&
                assoc.getToObjectType() == ObjectType.CONTACT &&
                assoc.getToRecordId().equals(createdContactId)
        ));

        // Verify Outbox event
        verify(outboxService).appendEvent(eq(CrmEventType.CONTACT_CREATED_FROM_CALENDAR), eq("CONTACT"), eq(createdContactId), eq(testUser.getId()), anyMap());
    }

    @Test
    @DisplayName("createContactFromAttendee - idempotent if attendee is already linked to contact")
    void testCreateContactFromAttendeeAlreadyLinked() {
        UUID meetingId = UUID.randomUUID();
        UUID attendeeId = UUID.randomUUID();
        Activity activity = Activity.builder().id(UUID.randomUUID()).build();
        Meeting meeting = Meeting.builder().id(meetingId).activity(activity).build();

        MeetingAttendee attendee = MeetingAttendee.builder()
                .id(attendeeId)
                .meeting(meeting)
                .email("john@customer.com")
                .contact(testContact)
                .build();

        when(meetingRepository.findById(meetingId)).thenReturn(Optional.of(meeting));
        when(attendeeRepository.findById(attendeeId)).thenReturn(Optional.of(attendee));

        ContactCreateRequest contactReq = new ContactCreateRequest();
        contactReq.setEmail("john@customer.com");

        MeetingResponse resp = meetingService.createContactFromAttendee(meetingId, attendeeId, contactReq, testUser);

        assertNotNull(resp);
        verifyNoInteractions(contactService);
        verify(associationRepository).save(argThat(assoc ->
                assoc.getFromObjectType() == ObjectType.ACTIVITY &&
                assoc.getToObjectType() == ObjectType.CONTACT &&
                assoc.getToRecordId().equals(testContact.getId())
        ));
    }

    @Test
    @DisplayName("relinkUnknownAttendees - re-evaluates external attendees and links contacts created later")
    void testRelinkUnknownAttendees() {
        UUID meetingId = UUID.randomUUID();
        Activity activity = Activity.builder().id(UUID.randomUUID()).build();
        Meeting meeting = Meeting.builder()
                .id(meetingId)
                .activity(activity)
                .build();

        MeetingAttendee attendee = MeetingAttendee.builder()
                .id(UUID.randomUUID())
                .meeting(meeting)
                .email("john@customer.com")
                .displayName("John Doe")
                .build();

        when(attendeeRepository.findByMeetingId(meetingId)).thenReturn(List.of(attendee));
        when(contactMatcher.resolve("john@customer.com", "John Doe"))
                .thenReturn(AttendeeResolution.forCrmContact(testContact, "john@customer.com", "John Doe"));

        boolean changed = meetingService.relinkUnknownAttendees(meeting);

        assertTrue(changed);
        assertEquals(testContact, attendee.getContact());
        verify(attendeeRepository).save(attendee);
        verify(associationRepository).save(argThat(assoc ->
                assoc.getFromObjectType() == ObjectType.ACTIVITY &&
                assoc.getToObjectType() == ObjectType.CONTACT &&
                assoc.getToRecordId().equals(testContact.getId())
        ));
    }

    @Test
    @DisplayName("upsertFromCalendarSync - creates new Meeting and Activity with attendee resolution")
    void testUpsertFromCalendarSyncNewEvent() {
        CalendarSyncService.SyncedAttendee synAtt = new CalendarSyncService.SyncedAttendee("john@customer.com", "John Doe", "ACCEPTED", false);
        CalendarSyncService.SyncedEvent event = new CalendarSyncService.SyncedEvent(
                "g_evt_456", "primary", "ical_456", "sarah@econz.net", "Synced Meeting",
                "Cal Description", Instant.now(), Instant.now().plus(1, ChronoUnit.HOURS),
                "UTC", "Zoom", "https://meet.google.com/abc", "confirmed", List.of(synAtt)
        );

        when(meetingRepository.findByGoogleCalendarIdAndGoogleEventId("primary", "g_evt_456"))
                .thenReturn(Optional.empty());

        when(activityRepository.saveAndFlush(any(Activity.class))).thenAnswer(inv -> {
            Activity a = inv.getArgument(0);
            a.setId(UUID.randomUUID());
            return a;
        });

        when(meetingRepository.save(any(Meeting.class))).thenAnswer(inv -> {
            Meeting m = inv.getArgument(0);
            if (m.getId() == null) m.setId(UUID.randomUUID());
            return m;
        });

        when(contactMatcher.resolve("john@customer.com", "John Doe"))
                .thenReturn(AttendeeResolution.forCrmContact(testContact, "john@customer.com", "John Doe"));

        Meeting upserted = meetingService.upsertFromCalendarSync(event, testUser);

        assertNotNull(upserted);
        assertEquals("Synced Meeting", upserted.getTitle());
        assertEquals("g_evt_456", upserted.getGoogleEventId());
        assertEquals(MeetingSource.GOOGLE_CALENDAR, upserted.getSource());
        assertEquals(MeetingLocationType.GOOGLE_MEET, upserted.getLocationType());

        verify(outboxService).appendEvent(eq(CrmEventType.MEETING_CREATED), eq("MEETING"), any(UUID.class), eq(testUser.getId()), anyMap());
    }

    @Test
    @DisplayName("reconcileAttendees - preserves Association when one of multiple attendees referencing same contact is removed")
    void testReconcileAttendeesSharedContactRemoval() {
        UUID meetingId = UUID.randomUUID();
        Activity activity = Activity.builder().id(UUID.randomUUID()).build();
        Meeting meeting = Meeting.builder().id(meetingId).activity(activity).build();

        MeetingAttendee att1 = MeetingAttendee.builder()
                .id(UUID.randomUUID())
                .meeting(meeting)
                .email("john.primary@customer.com")
                .contact(testContact)
                .build();

        MeetingAttendee att2 = MeetingAttendee.builder()
                .id(UUID.randomUUID())
                .meeting(meeting)
                .email("john.alias@customer.com")
                .contact(testContact)
                .build();

        when(meetingRepository.findByGoogleCalendarIdAndGoogleEventId("primary", "g_evt_multi"))
                .thenReturn(Optional.of(meeting));
        when(meetingRepository.save(any(Meeting.class))).thenAnswer(inv -> inv.getArgument(0));
        when(attendeeRepository.findByMeetingId(meetingId)).thenReturn(new ArrayList<>(List.of(att1, att2)));
        when(attendeeRepository.findByMeetingIdAndEmail(meetingId, "john.primary@customer.com"))
                .thenReturn(Optional.of(att1));

        // Incoming only has att1 (att2 was removed in Google Calendar)
        CalendarSyncService.SyncedAttendee incomingAtt = new CalendarSyncService.SyncedAttendee("john.primary@customer.com", "John Doe", "ACCEPTED", false);
        CalendarSyncService.SyncedEvent event = new CalendarSyncService.SyncedEvent(
                "g_evt_multi", "primary", "ical_multi", "sarah@econz.net", "Multi Attendee",
                "Description", Instant.now(), Instant.now().plus(1, ChronoUnit.HOURS),
                "UTC", null, null, "confirmed", List.of(incomingAtt)
        );

        meetingService.upsertFromCalendarSync(event, testUser);

        // att2 should be deleted
        verify(attendeeRepository).delete(att2);
        // BUT the association to testContact MUST NOT be deleted because att1 still references testContact!
        verify(associationRepository, never()).deleteByFromObjectTypeAndFromRecordIdAndToObjectTypeAndToRecordId(
                eq(ObjectType.ACTIVITY), eq(activity.getId()), eq(ObjectType.CONTACT), eq(testContact.getId())
        );
    }

    @Test
    @DisplayName("cancelFromCalendarSync - cancels meeting without deleting Activity")
    void testCancelFromCalendarSync() {
        UUID meetingId = UUID.randomUUID();
        Meeting meeting = Meeting.builder()
                .id(meetingId)
                .googleCalendarId("primary")
                .googleEventId("g_evt_789")
                .status(MeetingStatus.CONFIRMED)
                .outcome(MeetingOutcome.SCHEDULED)
                .build();

        when(meetingRepository.findByGoogleCalendarIdAndGoogleEventId("primary", "g_evt_789"))
                .thenReturn(Optional.of(meeting));

        meetingService.cancelFromCalendarSync("g_evt_789", "primary", testUser);

        assertEquals(MeetingStatus.CANCELLED, meeting.getStatus());
        assertEquals(MeetingOutcome.CANCELLED, meeting.getOutcome());
        verify(meetingRepository).save(meeting);
        verify(outboxService).appendEvent(eq(CrmEventType.MEETING_CANCELLED), eq("MEETING"), eq(meetingId), eq(testUser.getId()), anyMap());
    }

    @Test
    @DisplayName("Phase 8 - update - saves newly provided associations for meeting activity")
    void testUpdateMeetingWithAssociations() {
        UUID meetingId = UUID.randomUUID();
        UUID activityId = UUID.randomUUID();
        Activity activity = Activity.builder().id(activityId).subject("Initial Subject").build();
        Meeting meeting = Meeting.builder()
                .id(meetingId)
                .organizerEmail(testUser.getEmail())
                .activity(activity)
                .title("Initial Subject")
                .status(MeetingStatus.CONFIRMED)
                .outcome(MeetingOutcome.SCHEDULED)
                .build();

        when(meetingRepository.findById(meetingId)).thenReturn(Optional.of(meeting));
        when(recordAccessService.canAccessActivity(testUser, activity)).thenReturn(true);
        when(meetingRepository.save(any(Meeting.class))).thenAnswer(inv -> inv.getArgument(0));

        UUID newContactId = UUID.randomUUID();
        UUID newCompanyId = UUID.randomUUID();
        AssociationRef assocContact = new AssociationRef(ObjectType.CONTACT, newContactId, "ACTIVITY_TO_CONTACT");
        AssociationRef assocCompany = new AssociationRef(ObjectType.COMPANY, newCompanyId, "ACTIVITY_TO_COMPANY");

        when(associationRepository.existsByFromObjectTypeAndFromRecordIdAndToObjectTypeAndToRecordId(
                ObjectType.ACTIVITY, activityId, ObjectType.CONTACT, newContactId)).thenReturn(false);
        when(associationRepository.existsByFromObjectTypeAndFromRecordIdAndToObjectTypeAndToRecordId(
                ObjectType.ACTIVITY, activityId, ObjectType.COMPANY, newCompanyId)).thenReturn(false);

        MeetingUpdateRequest req = MeetingUpdateRequest.builder()
                .title("Updated Subject")
                .associations(List.of(assocContact, assocCompany))
                .build();

        MeetingResponse response = meetingService.update(meetingId, req, testUser);

        assertNotNull(response);
        assertEquals("Updated Subject", response.getTitle());
        verify(associationRepository).save(argThat(a ->
                a.getFromObjectType() == ObjectType.ACTIVITY &&
                a.getFromRecordId().equals(activityId) &&
                a.getToObjectType() == ObjectType.CONTACT &&
                a.getToRecordId().equals(newContactId)
        ));
        verify(associationRepository).save(argThat(a ->
                a.getFromObjectType() == ObjectType.ACTIVITY &&
                a.getFromRecordId().equals(activityId) &&
                a.getToObjectType() == ObjectType.COMPANY &&
                a.getToRecordId().equals(newCompanyId)
        ));
    }

    @Test
    @DisplayName("update - non-host user is denied with ForbiddenException")
    void testUpdateMeeting_NonHost_ThrowsForbiddenException() {
        UUID meetingId = UUID.randomUUID();
        Activity activity = Activity.builder().id(UUID.randomUUID()).subject("Title").build();
        Meeting meeting = Meeting.builder()
                .id(meetingId)
                .organizerEmail("other.host@econz.net")
                .activity(activity)
                .build();

        when(meetingRepository.findById(meetingId)).thenReturn(Optional.of(meeting));
        when(recordAccessService.canAccessActivity(testUser, activity)).thenReturn(true);

        MeetingUpdateRequest req = MeetingUpdateRequest.builder().title("Hacked Title").build();
        assertThrows(ForbiddenException.class, () -> meetingService.update(meetingId, req, testUser));
    }

    @Test
    @DisplayName("cancel - non-host user is denied with ForbiddenException")
    void testCancelMeeting_NonHost_ThrowsForbiddenException() {
        UUID meetingId = UUID.randomUUID();
        Activity activity = Activity.builder().id(UUID.randomUUID()).subject("Title").build();
        Meeting meeting = Meeting.builder()
                .id(meetingId)
                .organizerEmail("other.host@econz.net")
                .activity(activity)
                .build();

        when(meetingRepository.findById(meetingId)).thenReturn(Optional.of(meeting));
        when(recordAccessService.canAccessActivity(testUser, activity)).thenReturn(true);

        assertThrows(ForbiddenException.class, () -> meetingService.cancel(meetingId, null, testUser));
    }

    @Test
    @DisplayName("upsertFromCalendarSync - two events with identical title remain completely independent")
    void testUpsertFromCalendarSync_IdenticalTitle_TreatedAsIndependentEvent() {
        // Event A already in CRM
        UUID meetingAId = UUID.randomUUID();
        Activity activityA = Activity.builder().id(UUID.randomUUID()).subject("Sprint Review").build();
        Meeting meetingA = Meeting.builder()
                .id(meetingAId)
                .googleCalendarId("primary")
                .googleEventId("evt_AAA")
                .title("Sprint Review")
                .activity(activityA)
                .build();

        // When searching for new Event B with same title
        when(meetingRepository.findByGoogleCalendarIdAndGoogleEventId("primary", "evt_BBB"))
                .thenReturn(Optional.empty());
        when(meetingRepository.findByGoogleEventId("evt_BBB"))
                .thenReturn(Optional.empty());

        when(activityRepository.saveAndFlush(any(Activity.class))).thenAnswer(inv -> {
            Activity a = inv.getArgument(0);
            a.setId(UUID.randomUUID());
            return a;
        });
        when(meetingRepository.save(any(Meeting.class))).thenAnswer(inv -> {
            Meeting m = inv.getArgument(0);
            m.setId(UUID.randomUUID());
            return m;
        });

        CalendarSyncService.SyncedEvent eventB = new CalendarSyncService.SyncedEvent(
                "evt_BBB", "primary", "ical_BBB", "sarah@econz.net", "Sprint Review",
                "Different Description", Instant.now(), Instant.now().plus(1, ChronoUnit.HOURS),
                "UTC", null, null, "confirmed", List.of()
        );

        Meeting savedMeetingB = meetingService.upsertFromCalendarSync(eventB, testUser);

        assertNotNull(savedMeetingB);
        assertEquals("evt_BBB", savedMeetingB.getGoogleEventId());
        assertEquals("Sprint Review", savedMeetingB.getTitle());
        // Verify meetingRepository was NEVER searched by title fallback
        verify(meetingRepository, never()).findByTitleIgnoreCaseAndOrganizerEmailIgnoreCase(any(), any());
        verify(meetingRepository, never()).findByTitleIgnoreCase(any());
    }
}

package com.econz.crm.meeting;

import com.econz.crm.contact.Contact;
import com.econz.crm.contact.ContactRepository;
import com.econz.crm.meeting.MeetingContactMatcher.AttendeeResolution;
import com.econz.crm.meeting.MeetingContactMatcher.ResolutionType;
import com.econz.crm.user.User;
import com.econz.crm.user.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
public class MeetingContactMatcherTest {

    @Mock
    private UserRepository userRepository;

    @Mock
    private ContactRepository contactRepository;

    @InjectMocks
    private MeetingContactMatcher contactMatcher;

    private User sampleUser;
    private Contact sampleContact;

    @BeforeEach
    void setUp() {
        sampleUser = User.builder()
                .id(UUID.randomUUID())
                .name("Alice Internal")
                .email("alice@econz.net")
                .isActive(true)
                .build();

        sampleContact = Contact.builder()
                .id(UUID.randomUUID())
                .firstName("Bob")
                .lastName("Client")
                .email("bob@externalclient.com")
                .build();
    }

    @Test
    @DisplayName("normalizeEmail handles display names, mixed case, and whitespace")
    void testNormalizeEmail() {
        assertEquals("bob@externalclient.com",
                MeetingContactMatcher.normalizeEmail("Bob Client <bob@externalclient.com>"));
        assertEquals("alice@econz.net",
                MeetingContactMatcher.normalizeEmail("  Alice@Econz.Net  "));
        assertEquals("user@test.org",
                MeetingContactMatcher.normalizeEmail("user@test.org"));
        assertNull(MeetingContactMatcher.normalizeEmail(""));
        assertNull(MeetingContactMatcher.normalizeEmail("   "));
        assertNull(MeetingContactMatcher.normalizeEmail(null));
    }

    @Test
    @DisplayName("resolve resolves internal CRM user first and does not treat as contact")
    void testResolveCrmUser() {
        when(userRepository.findByEmailIgnoreCase("alice@econz.net")).thenReturn(Optional.of(sampleUser));

        AttendeeResolution res = contactMatcher.resolve("Alice <alice@econz.net>", "Alice");

        assertNotNull(res);
        assertEquals(ResolutionType.CRM_USER, res.type());
        assertTrue(res.isCrmUser());
        assertFalse(res.isCrmContact());
        assertFalse(res.isExternalUnknown());
        assertEquals("alice@econz.net", res.normalizedEmail());
        assertEquals(sampleUser, res.crmUser());
        assertNull(res.contact());

        verify(contactRepository, never()).findByEmailIgnoreCase(any());
    }

    @Test
    @DisplayName("resolve resolves CRM contact when email matches contact and is not user")
    void testResolveCrmContact() {
        when(userRepository.findByEmailIgnoreCase("bob@externalclient.com")).thenReturn(Optional.empty());
        when(contactRepository.findByEmailIgnoreCase("bob@externalclient.com")).thenReturn(Optional.of(sampleContact));

        AttendeeResolution res = contactMatcher.resolve("bob@externalclient.com", "Bob Client");

        assertNotNull(res);
        assertEquals(ResolutionType.CRM_CONTACT, res.type());
        assertFalse(res.isCrmUser());
        assertTrue(res.isCrmContact());
        assertFalse(res.isExternalUnknown());
        assertEquals("bob@externalclient.com", res.normalizedEmail());
        assertEquals(sampleContact, res.contact());
        assertNull(res.crmUser());
    }

    @Test
    @DisplayName("resolve resolves unknown external attendee when neither user nor contact exists")
    void testResolveExternalUnknown() {
        when(userRepository.findByEmailIgnoreCase("stranger@unknown.com")).thenReturn(Optional.empty());
        when(contactRepository.findByEmailIgnoreCase("stranger@unknown.com")).thenReturn(Optional.empty());

        AttendeeResolution res = contactMatcher.resolve("Stranger <stranger@unknown.com>", "Stranger");

        assertNotNull(res);
        assertEquals(ResolutionType.EXTERNAL_UNKNOWN, res.type());
        assertFalse(res.isCrmUser());
        assertFalse(res.isCrmContact());
        assertTrue(res.isExternalUnknown());
        assertEquals("stranger@unknown.com", res.normalizedEmail());
        assertNull(res.crmUser());
        assertNull(res.contact());
    }

    @Test
    @DisplayName("cleanDisplayName removes Google Calendar action button garbage, email strings, and quotes")
    void testCleanDisplayName() {
        // String from user's live bug
        assertNull(MeetingContactMatcher.cleanDisplayName("m.pardhesh@gmail.com \"Mark requiredMark optionalcloseRemove\""));
        assertNull(MeetingContactMatcher.cleanDisplayName("Mark requiredMark optionalcloseRemove"));
        assertNull(MeetingContactMatcher.cleanDisplayName("Mark optional"));
        assertNull(MeetingContactMatcher.cleanDisplayName("Remove guest"));
        assertNull(MeetingContactMatcher.cleanDisplayName("john@doe.com"));
        assertNull(MeetingContactMatcher.cleanDisplayName("   "));
        assertNull(MeetingContactMatcher.cleanDisplayName(null));

        assertEquals("Pardhu M", MeetingContactMatcher.cleanDisplayName("Pardhu M"));
        assertEquals("Sarah Connor", MeetingContactMatcher.cleanDisplayName("Sarah Connor (Optional)"));
        assertEquals("John Doe", MeetingContactMatcher.cleanDisplayName("\"John Doe\" <john.doe@example.com>"));
    }
}

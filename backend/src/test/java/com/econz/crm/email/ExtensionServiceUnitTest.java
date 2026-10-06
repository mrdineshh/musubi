package com.econz.crm.email;

import com.econz.crm.company.Company;
import com.econz.crm.company.CompanyRepository;
import com.econz.crm.contact.Contact;
import com.econz.crm.contact.ContactRepository;
import com.econz.crm.email.extension.*;
import com.econz.crm.email.extension.dto.ExtensionAutoSyncRequest;
import com.econz.crm.email.extension.dto.ExtensionAutoSyncResponse;
import com.econz.crm.outbox.OutboxService;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import com.econz.crm.user.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
public class ExtensionServiceUnitTest {

    @Mock
    private EmailRoutingService emailRoutingService;
    @Mock
    private EmailThreadService emailThreadService;
    @Mock
    private ContactRepository contactRepository;
    @Mock
    private CompanyRepository companyRepository;
    @Mock
    private EmailThreadRepository emailThreadRepository;
    @Mock
    private EmailMessageRepository emailMessageRepository;
    @Mock
    private RbacService rbacService;
    @Mock
    private OutboxService outboxService;
    @Mock
    private UserRepository userRepository;

    @InjectMocks
    private ExtensionService extensionService;

    private User actor;
    private Contact contact;
    private User teamMember;

    @BeforeEach
    void setUp() {
        actor = User.builder()
                .id(UUID.randomUUID())
                .email("actor@econz.net")
                .name("Actor User")
                .build();

        contact = Contact.builder()
                .id(UUID.randomUUID())
                .firstName("Alice")
                .lastName("Client")
                .email("alice@client.com")
                .company(Company.builder().companyName("Client Corp").build())
                .jobTitle("Director")
                .build();

        teamMember = User.builder()
                .id(UUID.randomUUID())
                .email("bob@econz.net")
                .name("Bob Colleague")
                .build();
    }

    @Test
    void testAutoSync_CategorizesParticipants() {
        // Arrange
        when(emailRoutingService.resolve(anyString(), any(), anyString(), any(User.class)))
                .thenReturn(RoutingResult.builder()
                        .status(RoutingStatus.AUTO_LOG)
                        .contact(contact)
                        .build());

        when(emailThreadService.isThreadTracked("thread_123")).thenReturn(false);

        EmailThread thread = EmailThread.builder()
                .id(UUID.randomUUID())
                .gmailThreadId("thread_123")
                .primaryContact(contact)
                .build();
        when(emailThreadService.createThread(eq("thread_123"), any(), eq(contact), eq(actor)))
                .thenReturn(thread);

        // Participants lookup
        when(contactRepository.findByEmailIgnoreCase("alice@client.com")).thenReturn(Optional.of(contact));
        when(contactRepository.findByEmailIgnoreCase("bob@econz.net")).thenReturn(Optional.empty());
        when(contactRepository.findByEmailIgnoreCase("external@vendor.com")).thenReturn(Optional.empty());

        when(userRepository.findByEmailIgnoreCase("bob@econz.net")).thenReturn(Optional.of(teamMember));
        when(userRepository.findByEmailIgnoreCase("alice@client.com")).thenReturn(Optional.empty());
        when(userRepository.findByEmailIgnoreCase("external@vendor.com")).thenReturn(Optional.empty());

        ExtensionAutoSyncRequest req = ExtensionAutoSyncRequest.builder()
                .senderEmail("alice@client.com")
                .gmailThreadId("thread_123")
                .gmailMessageId("msg_123")
                .subject("Project Update")
                .toAddresses("bob@econz.net, external@vendor.com")
                .participantEmails(List.of("alice@client.com", "bob@econz.net", "external@vendor.com"))
                .build();

        // Act
        ExtensionAutoSyncResponse res = extensionService.autoSync(req, actor);

        // Assert
        assertNotNull(res);
        assertEquals("AUTO_LOG", res.getRoutingStatus());
        assertEquals("SYNCED", res.getSyncStatus());
        assertNotNull(res.getCrmContactParticipants());
        assertEquals(1, res.getCrmContactParticipants().size());
        assertEquals("alice@client.com", res.getCrmContactParticipants().get(0).getEmail());

        assertNotNull(res.getCrmUserParticipants());
        assertEquals(1, res.getCrmUserParticipants().size());
        assertEquals("bob@econz.net", res.getCrmUserParticipants().get(0).getEmail());

        assertNotNull(res.getExternalParticipants());
        assertEquals(1, res.getExternalParticipants().size());
        assertEquals("external@vendor.com", res.getExternalParticipants().get(0).getEmail());
    }

    @Test
    void testAutoSync_SentMail_MatchesRecipientContact() {
        // Arrange: actor sends an email from actor@econz.net to alice@client.com
        when(contactRepository.findByEmailIgnoreCase("alice@client.com")).thenReturn(Optional.of(contact));
        when(contactRepository.findByEmailIgnoreCase("actor@econz.net")).thenReturn(Optional.empty());
        when(userRepository.findByEmailIgnoreCase("actor@econz.net")).thenReturn(Optional.of(actor));
        when(userRepository.findByEmailIgnoreCase("alice@client.com")).thenReturn(Optional.empty());

        when(emailRoutingService.resolve(eq("alice@client.com"), any(), anyString(), any(User.class)))
                .thenReturn(RoutingResult.builder()
                        .status(RoutingStatus.AUTO_LOG)
                        .contact(contact)
                        .build());

        when(emailThreadService.isThreadTracked("thread_sent_456")).thenReturn(false);

        EmailThread thread = EmailThread.builder()
                .id(UUID.randomUUID())
                .gmailThreadId("thread_sent_456")
                .primaryContact(contact)
                .build();
        when(emailThreadService.createThread(eq("thread_sent_456"), any(), eq(contact), eq(actor)))
                .thenReturn(thread);

        ExtensionAutoSyncRequest req = ExtensionAutoSyncRequest.builder()
                .senderEmail("actor@econz.net")
                .gmailThreadId("thread_sent_456")
                .gmailMessageId("msg_sent_456")
                .subject("Proposal")
                .toAddresses("alice@client.com")
                .participantEmails(List.of("actor@econz.net", "alice@client.com"))
                .sentByActor(true)
                .build();

        // Act
        ExtensionAutoSyncResponse res = extensionService.autoSync(req, actor);

        // Assert
        assertNotNull(res);
        assertEquals("AUTO_LOG", res.getRoutingStatus());
        assertEquals("SYNCED", res.getSyncStatus());
        assertEquals(contact.getId(), res.getContactId());
        assertEquals("Alice Client", res.getContactName());
        assertEquals("alice@client.com", res.getContactEmail());
    }
}

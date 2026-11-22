package com.econz.crm.email;

import com.econz.crm.access.RecordAccessService;
import com.econz.crm.common.exception.ForbiddenException;
import com.econz.crm.communication.GmailService;
import com.econz.crm.company.Company;
import com.econz.crm.company.CompanyRepository;
import com.econz.crm.contact.Contact;
import com.econz.crm.contact.ContactRepository;
import com.econz.crm.email.extension.*;
import com.econz.crm.email.extension.dto.*;
import com.econz.crm.googleauth.GoogleReauthRequiredException;
import com.econz.crm.outbox.OutboxService;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import com.econz.crm.user.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.Spy;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.transaction.support.TransactionCallback;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/**
 * The extension supplies context only. Whenever a conversation must be logged, the server imports the WHOLE Gmail
 * thread from the user's mailbox (no mail content or tokens from the browser).
 */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class ExtensionServiceUnitTest {

    @Mock private EmailRoutingService emailRoutingService;
    @Mock private EmailThreadService emailThreadService;
    @Mock private ContactRepository contactRepository;
    @Mock private CompanyRepository companyRepository;
    @Mock private RbacService rbacService;
    @Mock private OutboxService outboxService;
    @Mock private UserRepository userRepository;
    @Mock private GmailService gmailService;
    @Mock private RecordAccessService recordAccessService;
    @Mock private EmailThreadAccess threadAccess;
    @Mock private TransactionTemplate tx;
    @Mock private com.econz.crm.audit.AuditLogService auditLogService;
    // the real rule, not a mock: the ground rule is part of what is being tested
    @Spy private com.econz.crm.contact.InternalContactPolicy internalContacts = new com.econz.crm.contact.InternalContactPolicy("econz.net");

    @InjectMocks private ExtensionService extensionService;

    private User actor;
    private User teamMember;
    private Contact contact;
    private final UUID crmThreadId = UUID.randomUUID();

    @BeforeEach
    @SuppressWarnings({"unchecked", "rawtypes"})
    void setUp() {
        actor = User.builder().id(UUID.randomUUID()).email("actor@econz.net").name("Actor User").build();
        teamMember = User.builder().id(UUID.randomUUID()).email("bob@econz.net").name("Bob Colleague").build();
        contact = Contact.builder().id(UUID.randomUUID()).firstName("Alice").lastName("Client")
                .email("alice@client.com").company(Company.builder().companyName("Client Corp").build()).build();

        when(contactRepository.findByEmailIgnoreCase(anyString())).thenReturn(Optional.empty());
        when(contactRepository.findByEmailIgnoreCase("alice@client.com")).thenReturn(Optional.of(contact));
        when(userRepository.findByEmailIgnoreCase(anyString())).thenReturn(Optional.empty());
        when(userRepository.findByEmailIgnoreCase("bob@econz.net")).thenReturn(Optional.of(teamMember));
        when(userRepository.findByEmailIgnoreCase("actor@econz.net")).thenReturn(Optional.of(actor));
        when(emailThreadService.isThreadTracked(any(User.class), anyString())).thenReturn(false);
        when(emailThreadService.isMessageKnown(any(User.class), anyString())).thenReturn(false);
        when(tx.execute(any())).thenAnswer(inv -> ((TransactionCallback) inv.getArgument(0)).doInTransaction(null));
    }

    private ExtensionAutoSyncRequest.ExtensionAutoSyncRequestBuilder inbound() {
        return ExtensionAutoSyncRequest.builder()
                .senderEmail("alice@client.com").gmailThreadId("18c0ffee12345678").gmailMessageId("18c0ffee12345679")
                .subject("Project Update").toAddresses("bob@econz.net, external@vendor.com")
                .participantEmails(List.of("alice@client.com", "bob@econz.net", "external@vendor.com"));
    }

    private void routeAs(RoutingStatus status, Contact c) {
        when(emailRoutingService.resolve(anyString(), any(), any(), any(User.class)))
                .thenReturn(RoutingResult.builder().status(status).contact(c).build());
    }

    @Test
    @DisplayName("opening a conversation with a known Contact imports the whole thread from the server-side mailbox")
    void autoSyncImportsWholeThread() throws Exception {
        routeAs(RoutingStatus.AUTO_LOG, contact);
        when(gmailService.importThread(eq(actor), eq("18c0ffee12345678"), eq(List.of())))
                .thenReturn(new GmailService.ThreadImportSummary(crmThreadId, 3, 0, 0));

        ExtensionAutoSyncResponse res = extensionService.autoSync(inbound().build(), actor);

        assertEquals("SYNCED", res.getSyncStatus());
        assertEquals(3, res.getMessagesImported());
        assertEquals(crmThreadId, res.getCrmThreadId());
        assertEquals(contact.getId(), res.getContactId());
        assertEquals(1, res.getCrmContactParticipants().size());
        assertEquals(1, res.getCrmUserParticipants().size());
        assertEquals(1, res.getExternalParticipants().size());
        verify(gmailService).importThread(actor, "18c0ffee12345678", List.of());
    }

    @Test
    @DisplayName("Gmail DOM ids (thread-f:...) are converted to the real Gmail thread id before calling Google")
    void autoSyncNormalizesDomIds() throws Exception {
        routeAs(RoutingStatus.AUTO_LOG, contact);
        when(gmailService.importThread(any(), anyString(), any()))
                .thenReturn(new GmailService.ThreadImportSummary(crmThreadId, 1, 0, 0));

        extensionService.autoSync(inbound().gmailThreadId("thread-f:1234567890123456789").build(), actor);

        verify(gmailService).importThread(eq(actor), eq(Long.toHexString(1234567890123456789L)), any());
    }

    @Test
    @DisplayName("a fully logged conversation is not fetched from Google again")
    void autoSyncSkipsImportWhenComplete() throws Exception {
        routeAs(RoutingStatus.ALREADY_TRACKED, contact);
        EmailThread thread = EmailThread.builder().id(crmThreadId).gmailThreadId("18c0ffee12345678").build();
        when(emailThreadService.isThreadTracked(actor, "18c0ffee12345678")).thenReturn(true);
        when(emailThreadService.isMessageKnown(actor, "18c0ffee12345679")).thenReturn(true);
        when(emailThreadService.findForMailbox(actor, "18c0ffee12345678")).thenReturn(Optional.of(thread));

        ExtensionAutoSyncResponse res = extensionService.autoSync(inbound().build(), actor);

        assertEquals("ALREADY_SYNCED", res.getSyncStatus());
        assertEquals(crmThreadId, res.getCrmThreadId());
        verify(gmailService, never()).importThread(any(), anyString(), any());
    }

    @Test
    @DisplayName("a new reply in an already tracked conversation triggers an import of the thread")
    void autoSyncImportsWhenNewReplyArrived() throws Exception {
        routeAs(RoutingStatus.ALREADY_TRACKED, contact);
        when(emailThreadService.isThreadTracked(actor, "18c0ffee12345678")).thenReturn(true);
        when(emailThreadService.isMessageKnown(actor, "18c0ffee12345679")).thenReturn(false);
        when(gmailService.importThread(any(), anyString(), any()))
                .thenReturn(new GmailService.ThreadImportSummary(crmThreadId, 1, 4, 0));

        ExtensionAutoSyncResponse res = extensionService.autoSync(inbound().build(), actor);

        assertEquals("SYNCED", res.getSyncStatus());
        verify(gmailService).importThread(any(), eq("18c0ffee12345678"), any());
    }

    @Test
    @DisplayName("nobody in the conversation is a Contact: nothing is imported and the extension offers Add Contact")
    void autoSyncUnknownPerson() throws Exception {
        routeAs(RoutingStatus.CONTACT_NOT_FOUND, null);

        ExtensionAutoSyncResponse res = extensionService.autoSync(
                inbound().senderEmail("stranger@nowhere.com").participantEmails(List.of("stranger@nowhere.com")).toAddresses("").build(), actor);

        assertEquals("CONTACT_NOT_FOUND", res.getRoutingStatus());
        assertEquals("NOT_SYNCED", res.getSyncStatus());
        verify(gmailService, never()).importThread(any(), anyString(), any());
    }

    @Test
    @DisplayName("Google not connected: the extension is told to reconnect instead of failing")
    void autoSyncReportsReconnectNeeded() throws Exception {
        routeAs(RoutingStatus.AUTO_LOG, contact);
        when(gmailService.importThread(any(), anyString(), any())).thenThrow(new GoogleReauthRequiredException("reconnect"));

        ExtensionAutoSyncResponse res = extensionService.autoSync(inbound().build(), actor);

        assertEquals("RECONNECT_REQUIRED", res.getSyncStatus());
        assertFalse(res.isAutoSynced());
    }

    @Test
    @DisplayName("Add Contact creates the Contact and imports the whole Gmail thread onto it")
    void createContactImportsWholeThread() throws Exception {
        when(contactRepository.save(any(Contact.class))).thenAnswer(inv -> {
            Contact c = inv.getArgument(0);
            c.setId(UUID.randomUUID());
            return c;
        });
        when(gmailService.importThread(eq(actor), eq("18c0ffee12345678"), argThat(l -> l.size() == 1 && l.get(0).getEmail().equals("new@person.com"))))
                .thenReturn(new GmailService.ThreadImportSummary(crmThreadId, 5, 0, 0));

        ExtensionCreateContactResponse res = extensionService.createContact(ExtensionCreateContactRequest.builder()
                .email("new@person.com").firstName("New").lastName("Person").gmailThreadId("18c0ffee12345678").build(), actor);

        assertEquals("STORED", res.getStoreStatus());
        assertEquals(crmThreadId, res.getCrmThreadId());
        assertEquals("new@person.com", res.getContactEmail());
        verify(contactRepository).save(any(Contact.class));
    }

    @Test
    @DisplayName("ground rule: an Econz team address cannot be added as a contact from the extension, and nothing is created")
    void createContactRefusesInternalAddress() {
        com.econz.crm.contact.InternalContactNotAllowedException e = assertThrows(com.econz.crm.contact.InternalContactNotAllowedException.class,
                () -> extensionService.createContact(ExtensionCreateContactRequest.builder()
                        .email("colleague@econz.net").firstName("Col").lastName("League").companyName("Acme").build(), actor));
        assertTrue(e.getMessage().contains("colleague@econz.net"));
        verify(contactRepository, never()).save(any(Contact.class));
        verify(companyRepository, never()).save(any(Company.class));   // not even the company is created
    }

    @Test
    @DisplayName("the Contact is still created when the thread cannot be imported (Google needs reconnecting)")
    void createContactSurvivesImportFailure() throws Exception {
        when(contactRepository.save(any(Contact.class))).thenAnswer(inv -> {
            Contact c = inv.getArgument(0);
            c.setId(UUID.randomUUID());
            return c;
        });
        when(gmailService.importThread(any(), anyString(), any())).thenThrow(new GoogleReauthRequiredException("reconnect"));

        ExtensionCreateContactResponse res = extensionService.createContact(ExtensionCreateContactRequest.builder()
                .email("new@person.com").firstName("New").lastName("Person").gmailThreadId("18c0ffee12345678").build(), actor);

        assertNotNull(res.getContactId());
        assertEquals("RECONNECT_REQUIRED", res.getStoreStatus());
    }

    @Test
    @DisplayName("importing a thread onto a Contact the user may not access is refused")
    void storeRequiresContactAccess() throws Exception {
        when(contactRepository.findById(contact.getId())).thenReturn(Optional.of(contact));
        when(recordAccessService.canActivityOnContact(actor, contact)).thenReturn(false);

        assertThrows(ForbiddenException.class, () -> extensionService.store(
                ExtensionStoreRequest.builder().contactId(contact.getId()).gmailThreadId("18c0ffee12345678").build(), actor));
        verify(gmailService, never()).importThread(any(), anyString(), any());
    }

    @Test
    @DisplayName("store with access imports the thread and reports ALREADY_STORED when nothing new was created")
    void storeReportsAlreadyStored() throws Exception {
        when(contactRepository.findById(contact.getId())).thenReturn(Optional.of(contact));
        when(recordAccessService.canActivityOnContact(actor, contact)).thenReturn(true);
        when(gmailService.importThread(eq(actor), eq("18c0ffee12345678"), eq(List.of(contact))))
                .thenReturn(new GmailService.ThreadImportSummary(crmThreadId, 0, 4, 0));

        ExtensionStoreResponse res = extensionService.store(
                ExtensionStoreRequest.builder().contactId(contact.getId()).gmailThreadId("18c0ffee12345678").build(), actor);

        assertEquals("ALREADY_STORED", res.getStoreStatus());
        assertEquals(crmThreadId, res.getCrmThreadId());
    }
}

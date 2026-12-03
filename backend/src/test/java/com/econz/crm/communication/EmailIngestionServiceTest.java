package com.econz.crm.communication;

import com.econz.crm.activity.Activity;
import com.econz.crm.activity.ActivityRepository;
import com.econz.crm.activity.ActivityService;
import com.econz.crm.activity.dto.ActivityCreateRequest;
import com.econz.crm.activity.dto.ActivityResponse;
import com.econz.crm.association.AssociationRepository;
import com.econz.crm.association.ObjectType;
import com.econz.crm.company.Company;
import com.econz.crm.contact.Contact;
import com.econz.crm.contact.ContactRepository;
import com.econz.crm.email.EmailMessage;
import com.econz.crm.email.EmailMessageMailbox;
import com.econz.crm.email.EmailMessageMailboxRepository;
import com.econz.crm.email.EmailMessageRepository;
import com.econz.crm.email.EmailThread;
import com.econz.crm.email.EmailThreadAssociationRepository;
import com.econz.crm.email.EmailThreadMailbox;
import com.econz.crm.email.EmailThreadMailboxRepository;
import com.econz.crm.email.EmailThreadRepository;
import com.econz.crm.email.EmailThreadStatus;
import com.econz.crm.email.MessageState;
import com.econz.crm.email.WebSource;
import com.econz.crm.email.extension.EmailThreadService;
import com.econz.crm.outbox.OutboxService;
import com.econz.crm.user.User;
import com.econz.crm.user.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.JdbcTemplate;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/**
 * The business rules of automatic email logging: one email = one CRM message however many CRM users receive it,
 * replies join the existing thread, retries do nothing, mail without a known Contact is ignored.
 */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class EmailIngestionServiceTest {

    @Mock EmailMessageRepository messageRepository;
    @Mock EmailThreadRepository threadRepository;
    @Mock EmailThreadAssociationRepository threadAssociationRepository;
    @Mock EmailMessageMailboxRepository messageMailboxRepository;
    @Mock EmailThreadMailboxRepository threadMailboxRepository;
    @Mock com.econz.crm.contract.ContractMailThreadRepository contractMailThreads;
    @Mock ContactRepository contactRepository;
    @Mock UserRepository userRepository;
    @Mock ActivityService activityService;
    @Mock ActivityRepository activityRepository;
    @Mock AssociationRepository associationRepository;
    @Mock EmailThreadService emailThreadService;
    @Mock OutboxService outboxService;
    @Mock JdbcTemplate jdbcTemplate;
    @Mock ApplicationEventPublisher eventPublisher;

    @InjectMocks EmailIngestionService service;

    private User alice;   // CRM user, owner of mailbox A
    private User bob;     // CRM user, owner of mailbox B
    private Contact client;
    private Company company;

    private static final String RFC = "<m1@client.example>";

    @BeforeEach
    void setUp() {
        alice = User.builder().id(UUID.randomUUID()).email("alice@econz.net").build();
        bob = User.builder().id(UUID.randomUUID()).email("bob@econz.net").build();
        company = Company.builder().id(UUID.randomUUID()).companyName("Client Co").build();
        client = Contact.builder().id(UUID.randomUUID()).firstName("Cli").lastName("Ent").email("client@client.example").company(company).build();

        when(contactRepository.findByEmailIgnoreCase(anyString())).thenReturn(Optional.empty());
        when(contactRepository.findByEmailIgnoreCase("client@client.example")).thenReturn(Optional.of(client));
        when(userRepository.findByEmailIgnoreCase(anyString())).thenReturn(Optional.empty());
        when(userRepository.findByEmailIgnoreCase("alice@econz.net")).thenReturn(Optional.of(alice));
        when(userRepository.findByEmailIgnoreCase("bob@econz.net")).thenReturn(Optional.of(bob));

        when(messageMailboxRepository.findByUserIdAndGmailMessageId(any(), anyString())).thenReturn(Optional.empty());
        when(messageMailboxRepository.existsByMessageIdAndUserId(any(), any())).thenReturn(false);
        when(threadMailboxRepository.findByUserIdAndGmailThreadId(any(), anyString())).thenReturn(Optional.empty());
        when(messageRepository.findFirstByRfcMessageId(anyString())).thenReturn(Optional.empty());
        when(messageRepository.findByGmailMessageId(anyString())).thenReturn(Optional.empty());
        when(messageRepository.findByRfcMessageIdIn(any())).thenReturn(List.of());
        when(messageRepository.findActiveByThreadId(any())).thenReturn(List.of());
        when(messageRepository.findByThreadId(any())).thenReturn(List.of());
        when(threadRepository.findByGmailThreadId(anyString())).thenReturn(Optional.empty());
        when(threadAssociationRepository.existsByThreadAndObjectTypeAndRecordId(any(), anyString(), any())).thenReturn(false);
        // the thread is linked to the client, who still exists
        when(threadAssociationRepository.findByThread(any())).thenAnswer(i -> List.of(
                com.econz.crm.email.EmailThreadAssociation.builder().thread(i.getArgument(0)).objectType("CONTACT").recordId(client.getId()).build()));
        when(jdbcTemplate.queryForObject(anyString(), eq(Integer.class), any())).thenReturn(1);
        when(messageRepository.saveAndFlush(any(EmailMessage.class))).thenAnswer(i -> {
            EmailMessage m = i.getArgument(0);
            if (m.getId() == null) m.setId(UUID.randomUUID());
            return m;
        });
        when(messageRepository.save(any(EmailMessage.class))).thenAnswer(i -> i.getArgument(0));

        // activity creation
        ActivityResponse created = mock(ActivityResponse.class);
        UUID activityId = UUID.randomUUID();
        when(created.getId()).thenReturn(activityId);
        when(activityService.create(any(ActivityCreateRequest.class), any())).thenReturn(created);
        when(activityRepository.findById(activityId)).thenReturn(Optional.of(Activity.builder().id(activityId).build()));
    }

    private static ParsedEmail email(String gmailMsgId, String gmailThreadId, String rfc, String inReplyTo,
                                     List<String> refs, String from, String to) {
        return new ParsedEmail(gmailMsgId, gmailThreadId, rfc, inReplyTo, refs, from, to, "", "", "Hello",
                LocalDateTime.of(2026, 10, 15, 12, 0), "preview", "text body", "<p>html</p>", "{}", null, List.of("INBOX"));
    }

    private EmailThread newThread() {
        return EmailThread.builder().id(UUID.randomUUID()).gmailThreadId("A-thread").subject("Hello").status(EmailThreadStatus.ACTIVE).build();
    }

    // ─── new email, known Contact ──────────────────────────────────────────────────────────────────────

    @Test
    @DisplayName("email from a known Contact is logged once: new thread, activity, message and the mailbox reference")
    void newEmailFromKnownContact() {
        EmailThread thread = newThread();
        when(emailThreadService.createThread(eq("A-thread"), eq("Hello"), eq(client), eq(alice))).thenReturn(thread);

        ParsedEmail p = email("A-msg", "A-thread", RFC, null, List.of(), "Client <client@client.example>", "alice@econz.net");
        EmailIngestionService.Result r = service.ingest(alice, p, List.of());

        assertEquals(EmailIngestionService.Outcome.CREATED, r.outcome());
        verify(emailThreadService).createThread("A-thread", "Hello", client, alice);
        verify(activityService, times(1)).create(any(ActivityCreateRequest.class), isNull());

        ArgumentCaptor<EmailMessage> msg = ArgumentCaptor.forClass(EmailMessage.class);
        verify(messageRepository).saveAndFlush(msg.capture());
        assertEquals(RFC, msg.getValue().getRfcMessageId());
        assertEquals("RECEIVED", msg.getValue().getDirection());
        verify(eventPublisher).publishEvent(new InboundEmailIngested("A-thread", "Client <client@client.example>"));
        assertEquals(WebSource.GMAIL_SYNC, msg.getValue().getWebSource());

        ArgumentCaptor<EmailMessageMailbox> ref = ArgumentCaptor.forClass(EmailMessageMailbox.class);
        verify(messageMailboxRepository).save(ref.capture());
        assertEquals(alice, ref.getValue().getUser());
        assertEquals("A-msg", ref.getValue().getGmailMessageId());
        verify(threadMailboxRepository).save(any(EmailThreadMailbox.class));
    }

    // ─── the core promise: no duplicates across mailboxes ──────────────────────────────────────────────

    @Test
    @DisplayName("the SAME email reaching a second CRM user (different Gmail ids) is linked, never logged again")
    void sameEmailInSecondMailboxIsNotDuplicated() {
        EmailThread thread = newThread();
        EmailMessage stored = EmailMessage.builder().id(UUID.randomUUID()).thread(thread).rfcMessageId(RFC)
                .gmailMessageId("A-msg").bodyHtml("<p>html</p>").webSource(WebSource.GMAIL_SYNC)
                .messageState(MessageState.ACTIVE).build();
        when(messageRepository.findFirstByRfcMessageId(RFC)).thenReturn(Optional.of(stored));

        // Bob's mailbox has different Gmail ids for the very same email.
        ParsedEmail p = email("B-msg", "B-thread", RFC, null, List.of(), "client@client.example", "alice@econz.net, bob@econz.net");
        EmailIngestionService.Result r = service.ingest(bob, p, List.of());

        assertEquals(EmailIngestionService.Outcome.LINKED_EXISTING, r.outcome());
        verify(activityService, never()).create(any(), any());
        verify(messageRepository, never()).saveAndFlush(any());
        verify(emailThreadService, never()).createThread(any(), any(), any(), any());

        ArgumentCaptor<EmailMessageMailbox> ref = ArgumentCaptor.forClass(EmailMessageMailbox.class);
        verify(messageMailboxRepository).save(ref.capture());
        assertEquals(bob, ref.getValue().getUser());
        assertEquals("B-msg", ref.getValue().getGmailMessageId());
        assertSame(stored, ref.getValue().getMessage());

        ArgumentCaptor<EmailThreadMailbox> tref = ArgumentCaptor.forClass(EmailThreadMailbox.class);
        verify(threadMailboxRepository).save(tref.capture());
        assertEquals("B-thread", tref.getValue().getGmailThreadId());
        assertSame(thread, tref.getValue().getThread());
    }

    @Test
    @DisplayName("the same message delivered again to the same mailbox (webhook retry) changes nothing")
    void retryIsIdempotent() {
        EmailThread thread = newThread();
        EmailMessage stored = EmailMessage.builder().id(UUID.randomUUID()).thread(thread).rfcMessageId(RFC)
                .bodyHtml("<p>html</p>").webSource(WebSource.GMAIL_SYNC).messageState(MessageState.ACTIVE).build();
        when(messageMailboxRepository.findByUserIdAndGmailMessageId(alice.getId(), "A-msg"))
                .thenReturn(Optional.of(EmailMessageMailbox.builder().message(stored).user(alice).gmailMessageId("A-msg").gmailThreadId("A-thread").build()));

        EmailIngestionService.Result r = service.ingest(alice,
                email("A-msg", "A-thread", RFC, null, List.of(), "client@client.example", "alice@econz.net"), List.of());

        assertEquals(EmailIngestionService.Outcome.ALREADY_UP_TO_DATE, r.outcome());
        verify(activityService, never()).create(any(), any());
        verify(messageRepository, never()).saveAndFlush(any());
        verify(messageMailboxRepository, never()).save(any());
    }

    @Test
    @DisplayName("a reply that lands in another user's mailbox joins the EXISTING thread (found through References)")
    void replyJoinsExistingThread() {
        EmailThread thread = newThread();
        EmailMessage original = EmailMessage.builder().id(UUID.randomUUID()).thread(thread).rfcMessageId(RFC).build();
        when(messageRepository.findByRfcMessageIdIn(any())).thenReturn(List.of(original));

        ParsedEmail reply = email("B-reply", "B-thread", "<m2@econz.net>", RFC, List.of(RFC),
                "bob@econz.net", "client@client.example");
        EmailIngestionService.Result r = service.ingest(bob, reply, List.of());

        assertEquals(EmailIngestionService.Outcome.CREATED, r.outcome());
        verify(emailThreadService, never()).createThread(any(), any(), any(), any());   // no second thread
        ArgumentCaptor<EmailMessage> msg = ArgumentCaptor.forClass(EmailMessage.class);
        verify(messageRepository).saveAndFlush(msg.capture());
        assertSame(thread, msg.getValue().getThread());
        assertEquals("SENT", msg.getValue().getDirection(), "sent by a CRM user = SENT");
        verify(threadMailboxRepository).save(argThat((EmailThreadMailbox t) -> "B-thread".equals(t.getGmailThreadId())));
    }

    // ─── ignoring unrelated mail ───────────────────────────────────────────────────────────────────────

    @Test
    @DisplayName("mail with no known Contact and no tracked thread is ignored")
    void ignoredWithoutContact() {
        EmailIngestionService.Result r = service.ingest(alice,
                email("A-x", "A-tx", "<x@stranger.example>", null, List.of(), "stranger@elsewhere.example", "alice@econz.net"), List.of());

        assertEquals(EmailIngestionService.Outcome.IGNORED_NO_CONTACT, r.outcome());
        verify(activityService, never()).create(any(), any());
        verify(emailThreadService, never()).createThread(any(), any(), any(), any());
        verify(messageRepository, never()).saveAndFlush(any());
    }

    @Test
    @DisplayName("the mailbox owner's own address is never mistaken for a Contact")
    void ownerIsNotAContact() {
        when(contactRepository.findByEmailIgnoreCase("alice@econz.net"))
                .thenReturn(Optional.of(Contact.builder().id(UUID.randomUUID()).email("alice@econz.net").build()));
        assertTrue(service.matchContacts(alice, email("a", "t", RFC, null, List.of(), "alice@econz.net", "bob@econz.net")).isEmpty());
    }

    @Test
    @DisplayName("relevance: known Contact, tracked thread, known email or known parent -> relevant; stranger -> not")
    void relevance() {
        assertTrue(service.isRelevant(alice, email("a", "t", "<r@x>", null, List.of(), "client@client.example", "alice@econz.net")));
        assertFalse(service.isRelevant(alice, email("a", "t", "<r@x>", null, List.of(), "stranger@else.example", "alice@econz.net")));

        when(messageRepository.findFirstByRfcMessageId("<known@x>")).thenReturn(Optional.of(EmailMessage.builder().build()));
        assertTrue(service.isRelevant(alice, email("a", "t", "<known@x>", null, List.of(), "stranger@else.example", "alice@econz.net")));

        when(messageRepository.findByRfcMessageIdIn(any())).thenReturn(List.of(EmailMessage.builder().build()));
        assertTrue(service.isRelevant(alice, email("a", "t", "<new@x>", "<parent@x>", List.of("<parent@x>"), "stranger@else.example", "alice@econz.net")));
    }

    // ─── a thread linked to a record that has since been deleted ───────────────────────────────────────

    @Test
    @DisplayName("a thread still linked to a deleted record does not stop the email being saved against the records that remain")
    void deletedLinkedRecordIsSkipped() {
        EmailThread thread = newThread();
        UUID gone = UUID.randomUUID();
        UUID kept = UUID.randomUUID();
        when(emailThreadService.createThread(any(), any(), eq(client), eq(alice))).thenReturn(thread);
        when(threadAssociationRepository.findByThread(any())).thenReturn(List.of(
                com.econz.crm.email.EmailThreadAssociation.builder().thread(thread).objectType("CONTACT").recordId(gone).build(),
                com.econz.crm.email.EmailThreadAssociation.builder().thread(thread).objectType("COMPANY").recordId(kept).build()));
        when(jdbcTemplate.queryForObject(anyString(), eq(Integer.class), eq(gone))).thenReturn(0);
        when(jdbcTemplate.queryForObject(anyString(), eq(Integer.class), eq(kept))).thenReturn(1);

        service.ingest(alice, email("A-msg", "A-thread", RFC, null, List.of(), "client@client.example", "alice@econz.net"), List.of());

        verify(activityService).create(argThat(r -> r.getAssociations().size() == 1
                && r.getAssociations().get(0).getRecordId().equals(kept)), isNull());
    }

    @Test
    @DisplayName("an email on a thread whose linked records were all deleted is left out, not failed and retried")
    void threadWithOnlyDeletedRecordsIsIgnored() {
        EmailThread thread = newThread();
        when(emailThreadService.createThread(any(), any(), eq(client), eq(alice))).thenReturn(thread);
        when(jdbcTemplate.queryForObject(anyString(), eq(Integer.class), any())).thenReturn(0);

        var result = service.ingest(alice, email("A-msg", "A-thread", RFC, null, List.of(), "client@client.example", "alice@econz.net"), List.of());

        assertEquals(EmailIngestionService.Outcome.IGNORED_NO_CONTACT, result.outcome());
        verify(activityService, never()).create(any(), any());
    }

    // ─── several Contacts in one email ─────────────────────────────────────────────────────────────────

    @Test
    @DisplayName("an email involving two Contacts is associated with both Contacts and both Companies")
    void twoContactsAssociatedWithBoth() {
        Company c2 = Company.builder().id(UUID.randomUUID()).companyName("Other Co").build();
        Contact second = Contact.builder().id(UUID.randomUUID()).firstName("Sec").lastName("Ond").email("second@other.example").company(c2).build();
        when(contactRepository.findByEmailIgnoreCase("second@other.example")).thenReturn(Optional.of(second));
        EmailThread thread = newThread();
        when(emailThreadService.createThread(any(), any(), eq(client), eq(alice))).thenReturn(thread);

        service.ingest(alice, email("A-msg", "A-thread", RFC, null, List.of(), "client@client.example", "alice@econz.net, second@other.example"), List.of());

        verify(threadAssociationRepository, atLeastOnce()).save(argThat(a -> a.getObjectType().equals("CONTACT") && a.getRecordId().equals(second.getId())));
        verify(threadAssociationRepository, atLeastOnce()).save(argThat(a -> a.getObjectType().equals("COMPANY") && a.getRecordId().equals(c2.getId())));
        verify(threadAssociationRepository, atLeastOnce()).save(argThat(a -> a.getObjectType().equals("COMPANY") && a.getRecordId().equals(company.getId())));
    }

    @Test
    @DisplayName("forced Contacts (Contact created from an opened conversation) are linked even if their address is not in the headers")
    void forcedContactsAreLinked() {
        Contact forced = Contact.builder().id(UUID.randomUUID()).firstName("F").lastName("C").email("new@person.example").build();
        EmailThread thread = newThread();
        when(emailThreadService.createThread(any(), any(), any(), eq(alice))).thenReturn(thread);

        EmailIngestionService.Result r = service.ingest(alice,
                email("A-msg", "A-thread", "<f@x>", null, List.of(), "stranger@else.example", "alice@econz.net"), List.of(forced));

        assertEquals(EmailIngestionService.Outcome.CREATED, r.outcome());
        verify(threadAssociationRepository).save(argThat(a -> a.getObjectType().equals("CONTACT") && a.getRecordId().equals(forced.getId())));
    }

    // ─── lifecycle ─────────────────────────────────────────────────────────────────────────────────────

    @Test
    @DisplayName("an email deleted everywhere that reappears in a mailbox is restored onto the timeline")
    void deletedMessageIsRestored() {
        EmailThread thread = newThread();
        thread.setStatus(EmailThreadStatus.DELETED);
        EmailMessage deleted = EmailMessage.builder().id(UUID.randomUUID()).thread(thread).rfcMessageId(RFC)
                .messageState(MessageState.DELETED).deletedAt(LocalDateTime.now()).bodyHtml("x").build();
        when(messageRepository.findFirstByRfcMessageId(RFC)).thenReturn(Optional.of(deleted));

        EmailIngestionService.Result r = service.ingest(bob,
                email("B-msg", "B-thread", RFC, null, List.of(), "client@client.example", "bob@econz.net"), List.of());

        assertEquals(EmailIngestionService.Outcome.REACTIVATED, r.outcome());
        assertEquals(MessageState.ACTIVE, deleted.getMessageState());
        assertNull(deleted.getDeletedAt());
        assertNotNull(deleted.getActivity());
        assertEquals(EmailThreadStatus.ACTIVE, thread.getStatus());
    }

    @Test
    @DisplayName("an extension stub (no RFC id, no body) is completed with the real message instead of duplicated")
    void stubIsEnriched() {
        EmailThread thread = newThread();
        Activity stubActivity = Activity.builder().id(UUID.randomUUID()).build();
        EmailMessage stub = EmailMessage.builder().id(UUID.randomUUID()).thread(thread).gmailMessageId("A-msg")
                .webSource(WebSource.GMAIL_EXTENSION).messageState(MessageState.ACTIVE).activity(stubActivity).build();
        when(messageRepository.findByGmailMessageId("A-msg")).thenReturn(Optional.of(stub));

        EmailIngestionService.Result r = service.ingest(alice,
                email("A-msg", "A-thread", RFC, null, List.of(), "client@client.example", "alice@econz.net"), List.of());

        assertEquals(EmailIngestionService.Outcome.LINKED_EXISTING, r.outcome());
        assertEquals(RFC, stub.getRfcMessageId());
        assertEquals("<p>html</p>", stub.getBodyHtml());
        assertEquals(WebSource.GMAIL_SYNC, stub.getWebSource());
        verify(activityService, never()).create(any(), any());
        verify(activityRepository).save(stubActivity);
    }

    @Test
    @DisplayName("concurrent deliveries are serialised per conversation (advisory lock on the first message of the thread)")
    void conversationLock() {
        EmailThread thread = newThread();
        when(emailThreadService.createThread(any(), any(), any(), any())).thenReturn(thread);

        service.ingest(alice, email("A", "T", "<reply@x>", "<root@x>", List.of("<root@x>", "<mid@x>"),
                "client@client.example", "alice@econz.net"), List.of());

        verify(jdbcTemplate).query(contains("pg_advisory_xact_lock"), any(org.springframework.jdbc.core.ResultSetExtractor.class), eq("<root@x>"));
    }

    // ─── parsing helpers ───────────────────────────────────────────────────────────────────────────────

    @Test
    @DisplayName("Message-ID / References parsing is normalised so ids compare equal across mailboxes")
    void rfcNormalisation() {
        assertEquals("<a@b>", ParsedEmail.normalizeRfc("a@b"));
        assertEquals("<a@b>", ParsedEmail.normalizeRfc("  <a@b> "));
        assertNull(ParsedEmail.normalizeRfc("  "));
        assertEquals(List.of("<a@b>", "<c@d>"), ParsedEmail.splitReferences("<a@b>\r\n <c@d> <a@b>"));
        assertEquals(List.of("a@x.com", "b@y.org"), ParsedEmail.emailsIn("A <A@x.com>, \"B\" <b@y.org>, a@x.com"));
        assertEquals("<root@x>", email("m", "t", "<c@x>", "<b@x>", List.of("<root@x>", "<b@x>"), "", "").conversationKey());
        assertEquals("<c@x>", email("m", "t", "<c@x>", null, List.of(), "", "").conversationKey());
    }

    @Test
    @DisplayName("direction is relative to the Contact: from a known Contact = RECEIVED, from a CRM user = SENT, outsider = RECEIVED")
    void direction() {
        // a colleague writes to a client
        assertEquals("SENT", service.direction(bob,
                email("m", "t", RFC, null, List.of(), "Alice <alice@econz.net>", "client@client.example"), List.of(client)));
        // a client writes to us
        assertEquals("RECEIVED", service.direction(alice,
                email("m", "t", RFC, null, List.of(), "client@client.example", "alice@econz.net"), List.of(client)));
        // an outside party that is not a Contact writes to us
        assertEquals("RECEIVED", service.direction(alice,
                email("m", "t", RFC, null, List.of(), "stranger@else.example", "alice@econz.net"), List.of()));
    }

    @Test
    @DisplayName("an address that is both a CRM user and a Contact: mail FROM it is RECEIVED, mail TO it from the owner is SENT")
    void directionWhenContactIsAlsoAUser() {
        Contact colleagueContact = Contact.builder().id(UUID.randomUUID()).email("bob@econz.net").build();
        assertEquals("RECEIVED", service.direction(alice,
                email("m", "t", RFC, null, List.of(), "Bob <bob@econz.net>", "alice@econz.net"), List.of(colleagueContact)));
        assertEquals("SENT", service.direction(alice,
                email("m", "t", RFC, null, List.of(), "alice@econz.net", "bob@econz.net"), List.of(colleagueContact)));
    }

    @Test
    void aSigningEmailIsNeverLoggedEvenWhenAContactIsInIt() {
        ParsedEmail plain = email("A-sign", "A-thread", "<sign@x>", null, List.of(), "alice@econz.net", "client@client.example");
        ParsedEmail marked = new ParsedEmail(plain.gmailMessageId(), plain.gmailThreadId(), plain.rfcMessageId(), null, List.of(),
                plain.from(), plain.to(), "", "", "Please sign", plain.sentAt(), "link", "text", "<p>link</p>", "{}", null, List.of("SENT"), true);
        when(contactRepository.findByEmailIgnoreCase("client@client.example")).thenReturn(Optional.of(client));

        assertFalse(service.isRelevant(alice, marked));
        EmailIngestionService.Result r = service.ingest(alice, marked, List.of());

        assertEquals(EmailIngestionService.Outcome.IGNORED_CONTRACT_MAIL, r.outcome());
        verify(activityService, never()).create(any(), any());
    }

    @Test
    void aReplyInAConversationTheSigningProcessStartedIsNeverLogged() {
        ParsedEmail reply = email("A-reply", "A-contract-thread", "<reply@x>", "<sign@x>", List.of("<sign@x>"), "client@client.example", "alice@econz.net");
        when(contactRepository.findByEmailIgnoreCase("client@client.example")).thenReturn(Optional.of(client));
        when(contractMailThreads.existsByUserIdAndGmailThreadId(alice.getId(), "A-contract-thread")).thenReturn(true);

        assertFalse(service.isRelevant(alice, reply));
        assertEquals(EmailIngestionService.Outcome.IGNORED_CONTRACT_MAIL, service.ingest(alice, reply, List.of()).outcome());
        verify(activityService, never()).create(any(), any());
    }
}

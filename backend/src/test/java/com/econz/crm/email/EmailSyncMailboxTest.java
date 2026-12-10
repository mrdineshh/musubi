package com.econz.crm.email;

import com.econz.crm.activity.Activity;
import com.econz.crm.activity.ActivityRepository;
import com.econz.crm.association.AssociationRepository;
import com.econz.crm.googleauth.GoogleTokenService;
import com.econz.crm.outbox.OutboxService;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import com.google.api.client.googleapis.json.GoogleJsonError;
import com.google.api.client.googleapis.json.GoogleJsonResponseException;
import com.google.api.client.http.HttpHeaders;
import com.google.api.client.http.HttpResponseException;
import com.google.api.services.gmail.Gmail;
import com.google.api.services.gmail.model.Message;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.beans.factory.ObjectProvider;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;

/**
 * Gmail ids are per mailbox, so deletion and reconciliation may only ever act on the acting user's OWN mailbox.
 * A user must never be able to make the CRM forget an email that another user's mailbox still holds.
 */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class EmailSyncMailboxTest {

    @Mock EmailThreadRepository emailThreadRepository;
    @Mock EmailMessageRepository emailMessageRepository;
    @Mock EmailMessageMailboxRepository messageMailboxRepository;
    @Mock EmailThreadMailboxRepository threadMailboxRepository;
    @Mock ActivityRepository activityRepository;
    @Mock AssociationRepository associationRepository;
    @Mock GmailIntegrationStateRepository gmailIntegrationStateRepository;
    @Mock GoogleTokenService tokenService;
    @Mock OutboxService outboxService;
    @Mock RbacService rbacService;
    @Mock ObjectProvider<com.econz.crm.communication.GmailService> gmailServiceProvider;

    @InjectMocks EmailSyncService service;

    private User alice;
    private User bob;
    private EmailThread thread;
    private EmailMessage message;

    @BeforeEach
    void setUp() {
        alice = User.builder().id(UUID.randomUUID()).email("alice@econz.net").build();
        bob = User.builder().id(UUID.randomUUID()).email("bob@econz.net").build();
        thread = EmailThread.builder().id(UUID.randomUUID()).gmailThreadId("A-thread").status(EmailThreadStatus.ACTIVE).messageCount(1).build();
        message = EmailMessage.builder().id(UUID.randomUUID()).thread(thread).gmailMessageId("A-msg")
                .activity(Activity.builder().id(UUID.randomUUID()).build())
                .messageState(MessageState.ACTIVE).build();
        when(emailMessageRepository.findActiveByThreadId(any())).thenReturn(List.of());
        when(emailMessageRepository.saveAndFlush(any(EmailMessage.class))).thenAnswer(i -> i.getArgument(0));
    }

    private EmailMessageMailbox msgRef(User u, String gmailId, String gmailThreadId) {
        return EmailMessageMailbox.builder().message(message).user(u).gmailMessageId(gmailId).gmailThreadId(gmailThreadId).build();
    }

    // ─── deletion ──────────────────────────────────────────────────────────────────────────────────────

    @Test
    @DisplayName("deleting an email in ONE user's Gmail keeps it in the CRM while another user's mailbox still has it")
    void deletionKeptWhileAnotherMailboxHoldsIt() {
        EmailMessageMailbox aliceRef = msgRef(alice, "A-msg", "A-thread");
        when(messageMailboxRepository.findByUserIdAndGmailMessageId(alice.getId(), "A-msg")).thenReturn(Optional.of(aliceRef));
        when(messageMailboxRepository.countByMessageId(message.getId())).thenReturn(1L);   // Bob's reference remains

        boolean handled = service.syncMessageDeletion("A-msg", alice);

        assertTrue(handled);
        verify(messageMailboxRepository).delete(aliceRef);
        assertEquals(MessageState.ACTIVE, message.getMessageState());
        verify(activityRepository, never()).deleteById(any());
        verify(outboxService, never()).appendEvent(any(), any(), any(), any(), any());
    }

    @Test
    @DisplayName("when the LAST mailbox that held the email deletes it, the CRM keeps it and marks it as deleted in Gmail")
    void lastMailboxDeletionKeepsMessageMarkedDeleted() {
        EmailMessageMailbox aliceRef = msgRef(alice, "A-msg", "A-thread");
        when(messageMailboxRepository.findByUserIdAndGmailMessageId(alice.getId(), "A-msg")).thenReturn(Optional.of(aliceRef));
        when(messageMailboxRepository.countByMessageId(message.getId())).thenReturn(0L);

        assertTrue(service.syncMessageDeletion("A-msg", alice));

        assertEquals(MessageState.DELETED, message.getMessageState());
        assertNotNull(message.getDeletedAt());
        assertNotNull(message.getActivity(), "the timeline entry stays");
        verify(activityRepository, never()).deleteById(any());
        verify(outboxService, atLeastOnce()).appendEvent(any(), any(), any(), any(), any());
        assertNotEquals(EmailThreadStatus.DELETED, thread.getStatus(), "the conversation stays on the records");
    }

    @Test
    @DisplayName("a user cannot delete an email from the CRM that is only in someone else's mailbox")
    void cannotDeleteAnotherUsersMessage() {
        when(messageMailboxRepository.findByUserIdAndGmailMessageId(bob.getId(), "A-msg")).thenReturn(Optional.empty());
        when(emailMessageRepository.findByGmailMessageId("A-msg")).thenReturn(Optional.of(message));
        when(messageMailboxRepository.countByMessageId(message.getId())).thenReturn(1L);   // Alice's reference

        assertFalse(service.syncMessageDeletion("A-msg", bob));

        assertEquals(MessageState.ACTIVE, message.getMessageState());
        verify(activityRepository, never()).deleteById(any());
    }

    @Test
    @DisplayName("legacy message with no mailbox references at all is still removed (backwards compatible)")
    void legacyMessageWithoutReferences() {
        when(messageMailboxRepository.findByUserIdAndGmailMessageId(alice.getId(), "A-msg")).thenReturn(Optional.empty());
        when(emailMessageRepository.findByGmailMessageId("A-msg")).thenReturn(Optional.of(message));
        when(messageMailboxRepository.countByMessageId(message.getId())).thenReturn(0L);

        assertTrue(service.syncMessageDeletion("A-msg", alice));
        assertEquals(MessageState.DELETED, message.getMessageState());
    }

    // ─── syncing a thread / message ────────────────────────────────────────────────────────────────────

    @Test
    @DisplayName("Sync Thread on a conversation that is not in the user's own Gmail does nothing (it used to delete the thread)")
    void syncThreadNotInMyMailboxIsSkipped() {
        when(threadMailboxRepository.findByUserIdAndGmailThreadId(bob.getId(), "A-thread")).thenReturn(Optional.empty());
        when(emailThreadRepository.findByGmailThreadId("A-thread")).thenReturn(Optional.of(thread));
        when(threadMailboxRepository.findByThreadIdAndUserId(thread.getId(), bob.getId())).thenReturn(List.of());

        EmailSyncService.SyncResult r = service.syncThreadByIdOrGmailId("A-thread", bob);

        assertEquals("SKIPPED", r.getStatus());
        verifyNoInteractions(tokenService);
        assertEquals(EmailThreadStatus.ACTIVE, thread.getStatus());
        verify(activityRepository, never()).deleteById(any());
    }

    @Test
    @DisplayName("Sync Message on an email that is not in the user's own Gmail does nothing")
    void syncMessageNotInMyMailboxIsSkipped() {
        when(emailMessageRepository.findById(message.getId())).thenReturn(Optional.of(message));
        when(messageMailboxRepository.findByUserIdAndGmailMessageId(bob.getId(), "A-msg")).thenReturn(Optional.empty());
        when(messageMailboxRepository.findByMessageId(message.getId())).thenReturn(List.of(msgRef(alice, "A-msg", "A-thread")));

        EmailSyncService.SyncResult r = service.syncMessage(message.getId(), bob);

        assertEquals("SKIPPED", r.getStatus());
        verifyNoInteractions(tokenService);
        assertEquals(MessageState.ACTIVE, message.getMessageState());
    }

    // ─── reconcile ─────────────────────────────────────────────────────────────────────────────────────

    @Test
    @DisplayName("reconcile skips a thread that is not in the user's mailbox")
    void reconcileSkipsForeignThread() {
        when(threadMailboxRepository.findByThreadIdAndUserId(thread.getId(), bob.getId())).thenReturn(List.of());

        EmailSyncService.SyncResult r = service.reconcileThreadWithGmail(thread, mock(Gmail.class), bob);

        assertEquals("SKIPPED", r.getStatus());
        verify(messageMailboxRepository, never()).delete(any());
    }

    @Test
    @DisplayName("Gmail 404 for the user's thread removes only THAT user's references; the other user's copy keeps the thread alive")
    void reconcile404OnlyAffectsOwnMailbox() throws Exception {
        EmailThreadMailbox aliceThreadRef = EmailThreadMailbox.builder().thread(thread).user(alice).gmailThreadId("A-thread").build();
        when(threadMailboxRepository.findByThreadIdAndUserId(thread.getId(), alice.getId())).thenReturn(List.of(aliceThreadRef));

        Gmail gmail = mock(Gmail.class, RETURNS_DEEP_STUBS);
        GoogleJsonResponseException notFound = new GoogleJsonResponseException(
                new HttpResponseException.Builder(404, "Not Found", new HttpHeaders()), new GoogleJsonError());
        when(gmail.users().threads().get(anyString(), anyString()).setFormat(anyString()).execute()).thenThrow(notFound);

        EmailMessageMailbox aliceRef = msgRef(alice, "A-msg", "A-thread");
        when(messageMailboxRepository.findByUserAndThread(alice.getId(), thread.getId())).thenReturn(List.of(aliceRef));
        when(messageMailboxRepository.findByUserIdAndGmailMessageId(alice.getId(), "A-msg")).thenReturn(Optional.of(aliceRef));
        when(messageMailboxRepository.countByMessageId(message.getId())).thenReturn(1L);          // Bob still has it
        when(emailMessageRepository.findActiveByThreadId(thread.getId())).thenReturn(List.of(message));

        EmailSyncService.SyncResult r = service.reconcileThreadWithGmail(thread, gmail, alice);

        verify(messageMailboxRepository).delete(aliceRef);          // Alice's copy is forgotten...
        verify(threadMailboxRepository).delete(aliceThreadRef);
        assertEquals(MessageState.ACTIVE, message.getMessageState()); // ...but the CRM message stays
        assertEquals(EmailThreadStatus.ACTIVE, thread.getStatus());   // ...and so does the thread
        assertEquals("ACTIVE", r.getStatus());
        verify(activityRepository, never()).deleteById(any());
    }

    @Test
    @DisplayName("a message missing from the user's Gmail thread is treated as deleted by that user only")
    void reconcileDetectsDeletedMessage() throws Exception {
        EmailThreadMailbox aliceThreadRef = EmailThreadMailbox.builder().thread(thread).user(alice).gmailThreadId("A-thread").build();
        when(threadMailboxRepository.findByThreadIdAndUserId(thread.getId(), alice.getId())).thenReturn(List.of(aliceThreadRef));

        Gmail gmail = mock(Gmail.class, RETURNS_DEEP_STUBS);
        com.google.api.services.gmail.model.Thread gmailThread = new com.google.api.services.gmail.model.Thread()
                .setId("A-thread").setMessages(List.of(new Message().setId("A-other-still-there")));
        when(gmail.users().threads().get(anyString(), anyString()).setFormat(anyString()).execute()).thenReturn(gmailThread);

        EmailMessageMailbox aliceRef = msgRef(alice, "A-msg", "A-thread");
        when(messageMailboxRepository.findByUserAndThread(alice.getId(), thread.getId())).thenReturn(List.of(aliceRef));
        when(messageMailboxRepository.findByUserIdAndGmailMessageId(alice.getId(), "A-msg")).thenReturn(Optional.of(aliceRef));
        when(messageMailboxRepository.countByMessageId(message.getId())).thenReturn(0L);

        EmailSyncService.SyncResult r = service.reconcileThreadWithGmail(thread, gmail, alice);

        assertEquals(1, r.getDeletedCount());
        assertEquals(MessageState.DELETED, message.getMessageState());
        verify(threadMailboxRepository, never()).delete(any());   // the Gmail thread itself still exists
    }

    @Test
    @DisplayName("message ids the caller already read are used as they are: no second Gmail call, deletion still detected")
    void reconcileUsesKnownMessageIdsWithoutAskingGmailAgain() throws Exception {
        EmailThreadMailbox aliceThreadRef = EmailThreadMailbox.builder().thread(thread).user(alice).gmailThreadId("A-thread").build();
        when(threadMailboxRepository.findByThreadIdAndUserId(thread.getId(), alice.getId())).thenReturn(List.of(aliceThreadRef));
        Gmail gmail = mock(Gmail.class);

        EmailMessageMailbox aliceRef = msgRef(alice, "A-msg", "A-thread");
        when(messageMailboxRepository.findByUserAndThread(alice.getId(), thread.getId())).thenReturn(List.of(aliceRef));
        when(messageMailboxRepository.findByUserIdAndGmailMessageId(alice.getId(), "A-msg")).thenReturn(Optional.of(aliceRef));
        when(messageMailboxRepository.countByMessageId(message.getId())).thenReturn(0L);

        EmailSyncService.SyncResult r = service.reconcileThreadWithGmail(thread, gmail, alice,
                java.util.Map.of("A-thread", java.util.Set.of("A-other-still-there")));

        assertEquals(1, r.getDeletedCount());
        verifyNoInteractions(gmail);
        verify(threadMailboxRepository, never()).delete(any());
    }

    @Test
    @DisplayName("an empty set of known message ids means the Gmail thread is gone: the user's thread reference is removed")
    void reconcileKnownGoneThreadRemovesReference() throws Exception {
        EmailThreadMailbox aliceThreadRef = EmailThreadMailbox.builder().thread(thread).user(alice).gmailThreadId("A-thread").build();
        when(threadMailboxRepository.findByThreadIdAndUserId(thread.getId(), alice.getId())).thenReturn(List.of(aliceThreadRef));
        Gmail gmail = mock(Gmail.class);
        when(messageMailboxRepository.findByUserAndThread(alice.getId(), thread.getId())).thenReturn(List.of());

        service.reconcileThreadWithGmail(thread, gmail, alice, java.util.Map.of("A-thread", java.util.Set.of()));

        verifyNoInteractions(gmail);
        verify(threadMailboxRepository).delete(aliceThreadRef);
    }
}

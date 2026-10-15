package com.econz.crm.email;

import com.econz.crm.activity.Activity;
import com.econz.crm.activity.ActivityRepository;
import com.econz.crm.association.AssociationRepository;
import com.econz.crm.association.ObjectType;
import com.econz.crm.common.exception.ResourceNotFoundException;
import com.econz.crm.event.CrmEventType;
import com.econz.crm.outbox.OutboxService;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import com.google.api.client.googleapis.auth.oauth2.GoogleCredential;
import com.google.api.client.googleapis.javanet.GoogleNetHttpTransport;
import com.google.api.client.googleapis.json.GoogleJsonResponseException;
import com.google.api.client.json.jackson2.JacksonFactory;
import com.google.api.services.gmail.Gmail;
import com.google.api.services.gmail.model.Message;
import com.google.api.services.gmail.model.Thread;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.io.IOException;
import java.security.GeneralSecurityException;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.*;

/**
 * Service for Email Synchronization, Gmail Deletion Detection, Reconciliation,
 * and Integration Health Monitoring (V3 spec §13, §15, §17.5).
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class EmailSyncService {

    private final EmailThreadRepository emailThreadRepository;
    private final EmailMessageRepository emailMessageRepository;
    private final EmailMessageMailboxRepository messageMailboxRepository;
    private final EmailThreadMailboxRepository threadMailboxRepository;
    private final ActivityRepository activityRepository;
    private final AssociationRepository associationRepository;
    private final GmailIntegrationStateRepository gmailIntegrationStateRepository;
    private final com.econz.crm.googleauth.GoogleTokenService tokenService;
    private final OutboxService outboxService;
    private final RbacService rbacService;
    private final org.springframework.beans.factory.ObjectProvider<com.econz.crm.communication.GmailService> gmailServiceProvider;

    private static final String APPLICATION_NAME = "Econz CRM";

    // ─────────────────────────────────────────────────────────────────────────
    // Deletion Synchronization (Spec §13.2, §17.5)
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Synchronizes the deletion of a Gmail message in CRM.
     * Marks the email_messages record as DELETED, updates deleted_at timestamp,
     * deletes the associated CRM Activity so it no longer appears on timelines,
     * recalculates thread counters, and emits the EMAIL_MESSAGE_DELETED outbox event.
     *
     * @param gmailMessageId provider message ID deleted in Gmail
     * @param actor optional user who triggered or observed the sync
     */
    @Transactional(propagation = org.springframework.transaction.annotation.Propagation.REQUIRES_NEW)
    public boolean syncMessageDeletion(String gmailMessageId, User actor) {
        // Gmail IDs are per mailbox: a deletion only removes THIS user's copy. The CRM message disappears only when
        // no other user's mailbox still holds it.
        Optional<EmailMessageMailbox> ownRef = actor != null
                ? messageMailboxRepository.findByUserIdAndGmailMessageId(actor.getId(), gmailMessageId)
                : Optional.empty();
        Optional<EmailMessage> msgOpt;
        if (ownRef.isPresent()) {
            EmailMessage refMsg = ownRef.get().getMessage();
            messageMailboxRepository.delete(ownRef.get());
            messageMailboxRepository.flush();
            if (messageMailboxRepository.countByMessageId(refMsg.getId()) > 0) {
                log.info("[EmailSyncService] Message {} removed from one mailbox but other mailboxes still hold it - kept", refMsg.getId());
                return true;
            }
            msgOpt = Optional.of(refMsg);
        } else {
            msgOpt = emailMessageRepository.findByGmailMessageId(gmailMessageId);
            // A message that other mailboxes reference but not this one is not this user's to delete.
            if (msgOpt.isPresent() && actor != null && messageMailboxRepository.countByMessageId(msgOpt.get().getId()) > 0) {
                log.debug("[EmailSyncService] gmailMessageId={} is not in the mailbox of the acting user - ignored", gmailMessageId);
                return false;
            }
        }
        if (msgOpt.isEmpty()) {
            log.debug("[EmailSyncService] syncMessageDeletion: gmailMessageId={} not tracked in CRM", gmailMessageId);
            return false;
        }

        EmailMessage msg = msgOpt.get();
        if (msg.getMessageState() == MessageState.DELETED) {
            log.debug("[EmailSyncService] syncMessageDeletion: gmailMessageId={} already marked DELETED", gmailMessageId);
            return true;
        }

        log.info("[EmailSyncService] Syncing deletion for messageId={} gmailMessageId={}",
                msg.getId(), gmailMessageId);

        // 1. Mark EmailMessage as DELETED
        msg.setMessageState(MessageState.DELETED);
        msg.setDeletedAt(LocalDateTime.now(ZoneOffset.UTC));

        // 2. Delete the mirror Activity so it disappears from CRM Activity Timeline
        Activity activity = msg.getActivity();
        if (activity != null) {
            UUID actId = activity.getId();
            try {
                // Detach message from activity first so FK constraint is clean
                msg.setActivity(null);
                emailMessageRepository.saveAndFlush(msg);

                // Delete activity and associations
                associationRepository.deleteByFromObjectTypeAndFromRecordId(ObjectType.ACTIVITY, actId);
                associationRepository.deleteByToObjectTypeAndToRecordId(ObjectType.ACTIVITY, actId);
                activityRepository.deleteById(actId);

                outboxService.appendEvent(
                        CrmEventType.ACTIVITY_DELETED, "ACTIVITY", actId, actor != null ? actor.getId() : null,
                        Map.of("deletedId", actId.toString(),
                                "activityType", "EMAIL",
                                "reason", "GMAIL_MESSAGE_DELETED")
                );
            } catch (Exception e) {
                log.warn("[EmailSyncService] Could not clean activityId={} for deleted message: {}",
                        actId, e.getMessage());
            }
        }

        emailMessageRepository.saveAndFlush(msg);

        // 3. Update parent thread counters and status
        EmailThread thread = msg.getThread();
        if (thread != null) {
            List<EmailMessage> remainingActive = emailMessageRepository.findActiveByThreadId(thread.getId());
            thread.setMessageCount(remainingActive.size());

            if (remainingActive.isEmpty()) {
                thread.setStatus(EmailThreadStatus.DELETED);
                log.info("[EmailSyncService] All messages in threadId={} deleted — marking thread DELETED", thread.getId());
            } else {
                Optional<EmailMessage> latest = emailMessageRepository.findLatestActiveByThreadId(thread.getId());
                latest.ifPresent(l -> thread.setLastMessageAt(l.getSentAt()));
            }
            emailThreadRepository.save(thread);
        }

        // 4. Emit EMAIL_MESSAGE_DELETED outbox event (Spec §15.1)
        outboxService.appendEvent(
                CrmEventType.EMAIL_MESSAGE_DELETED, "EMAIL_MESSAGE", msg.getId(),
                actor != null ? actor.getId() : null,
                Map.of(
                        "emailMessageId", msg.getId().toString(),
                        "gmailMessageId", gmailMessageId,
                        "crmThreadId", thread != null ? thread.getId().toString() : "",
                        "detectedAt", LocalDateTime.now(ZoneOffset.UTC).toString()
                )
        );

        return true;
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Force Message / Thread Sync (Spec §14.2)
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * POST /api/v1/email/threads/{threadId}/sync
     * Force synchronizes a CRM thread against Gmail.
     */
    @Transactional
    public SyncResult syncThread(UUID threadId, User actor) {
        rbacService.requirePermission(actor, "activity.view");

        EmailThread thread = emailThreadRepository.findById(threadId)
                .orElseThrow(() -> new ResourceNotFoundException("Email thread not found: " + threadId));

        return syncThreadInternal(thread, actor);
    }

    /**
     * Force synchronizes a thread using either a CRM UUID or a Gmail Thread ID.
     */
    @Transactional
    public SyncResult syncThreadByIdOrGmailId(String idOrGmailThreadId, User actor) {
        rbacService.requirePermission(actor, "activity.view");

        // The user's own Gmail thread id first (ids differ per mailbox), then the canonical id, then a CRM UUID.
        Optional<EmailThread> threadOpt = threadMailboxRepository
                .findByUserIdAndGmailThreadId(actor.getId(), idOrGmailThreadId).map(EmailThreadMailbox::getThread);
        if (threadOpt.isEmpty()) threadOpt = emailThreadRepository.findByGmailThreadId(idOrGmailThreadId);
        if (threadOpt.isEmpty()) {
            try {
                UUID id = UUID.fromString(idOrGmailThreadId);
                threadOpt = emailThreadRepository.findById(id);
            } catch (IllegalArgumentException ignored) {}
        }

        EmailThread thread = threadOpt.orElseThrow(
                () -> new ResourceNotFoundException("Email thread not found: " + idOrGmailThreadId));

        return syncThreadInternal(thread, actor);
    }

    private SyncResult syncThreadInternal(EmailThread thread, User actor) {
        // A conversation can only be verified against a mailbox that holds it. If it is not in the acting user's own
        // Gmail, nothing is changed (another user's copy is theirs to sync) - it is never treated as "deleted".
        if (threadMailboxRepository.findByThreadIdAndUserId(thread.getId(), actor.getId()).isEmpty()) {
            return SyncResult.builder()
                    .threadId(thread.getId())
                    .status("SKIPPED")
                    .message("This conversation is not in your Gmail mailbox. It is synchronised from the mailboxes of the users who received it.")
                    .build();
        }

        String accessToken = requireAccessToken(actor);

        Gmail gmail = buildGmailClient(accessToken);

        // Reconcile thread: fetches all missing messages FULL and processes deletions
        var gs = gmailServiceProvider.getIfAvailable();
        if (gs != null) {
            gs.reconcileThread(thread, gmail, actor);
        } else {
            reconcileThreadWithGmail(thread, gmail, actor);
        }

        List<EmailMessage> activeAfter = emailMessageRepository.findActiveByThreadId(thread.getId());
        return SyncResult.builder()
                .threadId(thread.getId())
                .status(thread.getStatus() != null ? thread.getStatus().name() : "ACTIVE")
                .activeMessageCount(activeAfter.size())
                .message("Thread synchronized successfully")
                .build();
    }

    /**
     * POST /api/v1/email/messages/{messageId}/sync
     * Force synchronizes an individual email message against Gmail.
     */
    @Transactional
    public SyncResult syncMessage(UUID messageId, User actor) {
        rbacService.requirePermission(actor, "activity.view");

        EmailMessage msg = emailMessageRepository.findById(messageId)
                .orElseThrow(() -> new ResourceNotFoundException("Email message not found: " + messageId));

        Optional<EmailMessageMailbox> mailboxRef = messageMailboxRepository.findByUserIdAndGmailMessageId(
                actor.getId(), msg.getGmailMessageId());
        if (mailboxRef.isEmpty()) {
            mailboxRef = messageMailboxRepository.findByMessageId(msg.getId()).stream()
                    .filter(r -> r.getUser().getId().equals(actor.getId())).findFirst();
        }
        if (mailboxRef.isEmpty()) {
            return SyncResult.builder()
                    .messageId(msg.getId())
                    .status("SKIPPED")
                    .message("This message is not in your Gmail mailbox, so it cannot be checked from your account.")
                    .build();
        }
        final String ownGmailMessageId = mailboxRef.get().getGmailMessageId();

        String accessToken = requireAccessToken(actor);

        Gmail gmail = buildGmailClient(accessToken);

        try {
            Message gmailMsg = gmail.users().messages().get("me", ownGmailMessageId)
                    .setFormat("METADATA")
                    .execute();

            if (gmailMsg != null) {
                if (msg.getMessageState() != MessageState.ACTIVE) {
                    msg.setMessageState(MessageState.ACTIVE);
                    msg.setDeletedAt(null);
                    emailMessageRepository.save(msg);
                }
                recordSyncSuccess(actor, null);
                return SyncResult.builder()
                        .messageId(msg.getId())
                        .status("ACTIVE")
                        .message("Message is active in Gmail")
                        .build();
            }
        } catch (GoogleJsonResponseException e) {
            if (e.getStatusCode() == 404) {
                syncMessageDeletion(ownGmailMessageId, actor);
                recordSyncSuccess(actor, null);
                return SyncResult.builder()
                        .messageId(msg.getId())
                        .status("DELETED")
                        .message("Message was deleted in Gmail and CRM state was synchronized")
                        .build();
            }
            recordSyncFailure(actor, "Gmail API error: " + e.getMessage(), e.getStatusCode() == 401);
            throw new RuntimeException("Gmail API error: " + e.getMessage(), e);
        } catch (IOException e) {
            recordSyncFailure(actor, "Network error: " + e.getMessage(), false);
            throw new RuntimeException("Network error while syncing message: " + e.getMessage(), e);
        }

        return SyncResult.builder().messageId(msg.getId()).status("UNKNOWN").build();
    }

    /**
     * Reconciles one CRM thread against the Gmail mailbox of {@code user}: messages this user deleted in Gmail are
     * removed from this mailbox's references (the CRM message itself is removed only when no other mailbox holds it).
     *
     * Only the user's own mailbox is consulted. A conversation that is not in this user's mailbox is skipped; a 404
     * for the user's Gmail thread removes only the user's references, never the other users' copies.
     */
    @Transactional
    public SyncResult reconcileThreadWithGmail(EmailThread thread, Gmail gmail, User user) {
        List<EmailThreadMailbox> threadRefs = threadMailboxRepository.findByThreadIdAndUserId(thread.getId(), user.getId());
        if (threadRefs.isEmpty()) {
            return SyncResult.builder()
                    .threadId(thread.getId())
                    .status("SKIPPED")
                    .message("Thread is not in this user's mailbox")
                    .build();
        }

        int deletedCount = 0;
        try {
            for (EmailThreadMailbox ref : threadRefs) {
                Set<String> gmailMessageIds = new HashSet<>();
                boolean gmailThreadGone = false;
                try {
                    Thread gmailThread = gmail.users().threads().get("me", ref.getGmailThreadId())
                            .setFormat("MINIMAL")
                            .execute();
                    if (gmailThread == null || gmailThread.getMessages() == null || gmailThread.getMessages().isEmpty()) {
                        gmailThreadGone = true;
                    } else {
                        for (Message m : gmailThread.getMessages()) {
                            gmailMessageIds.add(m.getId());
                        }
                    }
                } catch (GoogleJsonResponseException e) {
                    if (e.getStatusCode() != 404) throw e;
                    gmailThreadGone = true;
                }

                // This mailbox's messages that belong to this Gmail thread but are no longer in it were deleted by the user.
                for (EmailMessageMailbox mref : messageMailboxRepository.findByUserAndThread(user.getId(), thread.getId())) {
                    if (!ref.getGmailThreadId().equals(mref.getGmailThreadId())) continue;
                    if (!gmailMessageIds.contains(mref.getGmailMessageId())) {
                        if (syncMessageDeletion(mref.getGmailMessageId(), user)) deletedCount++;
                    }
                }
                if (gmailThreadGone) {
                    threadMailboxRepository.delete(ref);
                }
            }

            // Thread state follows the messages that are still on the timeline.
            List<EmailMessage> activeAfter = emailMessageRepository.findActiveByThreadId(thread.getId());
            thread.setMessageCount(activeAfter.size());
            thread.setStatus(activeAfter.isEmpty() ? EmailThreadStatus.DELETED : EmailThreadStatus.ACTIVE);
            emailThreadRepository.save(thread);

            recordSyncSuccess(user, null);
            return SyncResult.builder()
                    .threadId(thread.getId())
                    .status(thread.getStatus().name())
                    .activeMessageCount(activeAfter.size())
                    .deletedCount(deletedCount)
                    .message("Thread synchronized successfully")
                    .build();

        } catch (GoogleJsonResponseException e) {
            recordSyncFailure(user, "Gmail API error: " + e.getMessage(), e.getStatusCode() == 401);
            throw new RuntimeException("Failed to reconcile thread: " + e.getMessage(), e);
        } catch (IOException e) {
            recordSyncFailure(user, "IO error: " + e.getMessage(), false);
            throw new RuntimeException("IO error reconciling thread: " + e.getMessage(), e);
        }
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Integration Health & State Tracking (Spec §6.4, §17.5)
    // ─────────────────────────────────────────────────────────────────────────

    @Transactional
    public void recordSyncSuccess(User user, String gmailAddress) {
        if (user == null) return;
        GmailIntegrationState state = gmailIntegrationStateRepository.findByUserId(user.getId())
                .orElseGet(() -> GmailIntegrationState.builder()
                        .user(user)
                        .gmailAddress(gmailAddress != null ? gmailAddress : user.getEmail())
                        .build());

        state.setIntegrationStatus(GmailIntegrationStatus.CONNECTED);
        state.setLastSuccessfulSync(LocalDateTime.now(ZoneOffset.UTC));
        state.setLastErrorMessage(null);
        if (gmailAddress != null) {
            state.setGmailAddress(gmailAddress);
        }
        gmailIntegrationStateRepository.save(state);
    }

    @Transactional
    public void recordSyncFailure(User user, String errorMessage, boolean isAuthError) {
        if (user == null) return;
        GmailIntegrationState state = gmailIntegrationStateRepository.findByUserId(user.getId())
                .orElseGet(() -> GmailIntegrationState.builder()
                        .user(user)
                        .gmailAddress(user.getEmail())
                        .build());

        GmailIntegrationStatus newStatus = isAuthError ? GmailIntegrationStatus.REAUTH_REQUIRED : GmailIntegrationStatus.ERROR;
        boolean changed = state.getIntegrationStatus() != newStatus
                || !java.util.Objects.equals(state.getLastErrorMessage(), errorMessage);
        state.setIntegrationStatus(newStatus);
        state.setLastErrorMessage(errorMessage);
        gmailIntegrationStateRepository.save(state);

        // Emit EMAIL_SYNC_FAILED outbox event (Spec §15.1) — once per distinct failure, not once per retry/push
        if (!changed) return;
        outboxService.appendEvent(
                CrmEventType.EMAIL_SYNC_FAILED, "GMAIL_INTEGRATION", user.getId(), user.getId(),
                Map.of(
                        "userId", user.getId().toString(),
                        "userEmail", user.getEmail() != null ? user.getEmail() : "",
                        "errorMessage", errorMessage != null ? errorMessage : "Unknown error",
                        "occurredAt", LocalDateTime.now(ZoneOffset.UTC).toString()
                )
        );
    }

    /** The user's Google connection must be renewed; mailbox cursors are untouched so nothing is skipped. */
    @Transactional
    public void recordReauthRequired(User user, String message) {
        recordSyncFailure(user, message != null ? message : "Google connection needs to be renewed.", true);
    }

    public GmailIntegrationState getIntegrationStatus(User user) {
        return gmailIntegrationStateRepository.findByUserId(user.getId())
                .orElseGet(() -> GmailIntegrationState.builder()
                        .user(user)
                        .gmailAddress(user.getEmail())
                        .integrationStatus(GmailIntegrationStatus.DISCONNECTED)
                        .build());
    }

    /** Valid access token or {@link com.econz.crm.googleauth.GoogleReauthRequiredException} (recorded on the integration state). */
    private String requireAccessToken(User actor) {
        try {
            return tokenService.getAccessToken(actor);
        } catch (com.econz.crm.googleauth.GoogleReauthRequiredException e) {
            recordReauthRequired(actor, e.getMessage());
            throw e;
        }
    }

    public String resolveAccessToken(User user) {
        if (user == null) return null;
        return tokenService.findAccessToken(user).orElse(null);
    }

    @SuppressWarnings("deprecation")
    public Gmail buildGmailClient(String accessToken) {
        try {
            GoogleCredential credential = new GoogleCredential().setAccessToken(accessToken);
            return new Gmail.Builder(
                    GoogleNetHttpTransport.newTrustedTransport(),
                    JacksonFactory.getDefaultInstance(),
                    credential)
                    .setApplicationName(APPLICATION_NAME)
                    .build();
        } catch (GeneralSecurityException | IOException e) {
            throw new IllegalStateException("Failed to build Gmail client: " + e.getMessage(), e);
        }
    }

    // ── DTOs ─────────────────────────────────────────────────────────────────

    @lombok.Data
    @lombok.Builder
    @lombok.NoArgsConstructor
    @lombok.AllArgsConstructor
    public static class SyncResult {
        private UUID threadId;
        private UUID messageId;
        private String status;
        private int activeMessageCount;
        private int deletedCount;
        private String message;
    }
}

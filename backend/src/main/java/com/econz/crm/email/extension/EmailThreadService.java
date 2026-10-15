package com.econz.crm.email.extension;

import com.econz.crm.activity.Activity;
import com.econz.crm.activity.ActivityRepository;
import com.econz.crm.activity.ActivityService;
import com.econz.crm.activity.ActivityType;
import com.econz.crm.activity.dto.ActivityCreateRequest;
import com.econz.crm.association.ObjectType;
import com.econz.crm.association.dto.AssociationRef;
import com.econz.crm.contact.Contact;
import com.econz.crm.email.*;
import com.econz.crm.event.CrmEventType;
import com.econz.crm.outbox.OutboxService;
import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

/**
 * Manages the CRM email thread lifecycle for V3 operations.
 *
 * Responsibilities (spec §9.2):
 * <ul>
 *   <li>Create new CRM email threads with Contact as initial association.</li>
 *   <li>Retrieve threads by CRM UUID or Gmail thread ID.</li>
 *   <li>Update thread metadata (message count, last message timestamp, status).</li>
 *   <li>Emit EMAIL_THREAD_CREATED and EMAIL_STORED outbox events.</li>
 * </ul>
 *
 * Thread identity: the CRM UUID ({@code EmailThread.id}) is authoritative.
 * gmail_thread_id is a provider identifier used for synchronization only.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class EmailThreadService {

    private final EmailThreadRepository emailThreadRepository;
    private final EmailThreadAssociationRepository emailThreadAssociationRepository;
    private final EmailMessageRepository emailMessageRepository;
    private final EmailThreadMailboxRepository threadMailboxRepository;
    private final EmailMessageMailboxRepository messageMailboxRepository;
    private final ActivityService activityService;
    private final ActivityRepository activityRepository;
    private final OutboxService outboxService;

    // ── Create ────────────────────────────────────────────────────────────────

    /**
     * Create a new CRM email thread linked to a Contact.
     *
     * Called when:
     * <ul>
     *   <li>Extension Store in CRM — imports an existing Gmail thread.</li>
     *   <li>Auto-log on owned Contact — first time a new Gmail thread appears.</li>
     * </ul>
     *
     * Emits EMAIL_THREAD_CREATED outbox event.
     *
     * @param gmailThreadId Gmail thread ID (may be null for pre-send scenarios)
     * @param subject       email subject
     * @param contact       the primary Contact association
     * @param initiatedBy   the CRM user creating this thread record
     * @return the persisted {@link EmailThread}
     */
    @Transactional
    public EmailThread createThread(String gmailThreadId,
                                    String subject,
                                    Contact contact,
                                    User initiatedBy) {

        EmailThread thread = EmailThread.builder()
                .gmailThreadId(gmailThreadId)
                .subject(subject)
                .externalParticipantEmail(contact.getEmail())
                .initiatedBy(initiatedBy)
                .primaryContact(contact)
                .status(EmailThreadStatus.ACTIVE)
                .messageCount(0)
                .build();

        thread = emailThreadRepository.save(thread);
        if (gmailThreadId != null && !gmailThreadId.isBlank() && initiatedBy != null
                && threadMailboxRepository.findByUserIdAndGmailThreadId(initiatedBy.getId(), gmailThreadId).isEmpty()) {
            threadMailboxRepository.save(EmailThreadMailbox.builder()
                    .thread(thread).user(initiatedBy).gmailThreadId(gmailThreadId).build());
        }

        // Initial association: Contact (authoritative in email_thread_associations)
        emailThreadAssociationRepository.save(
                EmailThreadAssociation.builder()
                        .thread(thread)
                        .objectType(ObjectType.CONTACT.name())
                        .recordId(contact.getId())
                        .build()
        );

        // Outbox event
        Map<String, Object> payload = new HashMap<>();
        payload.put("crmThreadId", thread.getId());
        payload.put("contactId", contact.getId());
        payload.put("gmailThreadId", gmailThreadId);
        payload.put("initiatedByUserId", initiatedBy.getId());

        outboxService.appendEvent(
                CrmEventType.EMAIL_THREAD_CREATED,
                "EMAIL_THREAD",
                thread.getId(),
                initiatedBy.getId(),
                payload
        );

        log.info("[EmailThreadService] Thread created crmThreadId={} gmailThreadId={} contactId={}",
                thread.getId(), gmailThreadId, contact.getId());

        return thread;
    }

    // ── Retrieve ──────────────────────────────────────────────────────────────

    /**
     * Find a thread by its CRM UUID. Throws if not found.
     */
    public EmailThread findByIdOrThrow(UUID crmThreadId) {
        return emailThreadRepository.findById(crmThreadId)
                .orElseThrow(() -> new com.econz.crm.common.exception.ResourceNotFoundException(
                        "Email thread not found: " + crmThreadId));
    }

    /**
     * Find a thread by Gmail thread ID. Returns empty if not tracked.
     */
    public Optional<EmailThread> findByGmailThreadId(String gmailThreadId) {
        return emailThreadRepository.findByGmailThreadId(gmailThreadId);
    }

    /**
     * The CRM thread for a Gmail thread id as seen in {@code user}'s own mailbox.
     * Gmail thread ids differ per mailbox, so the user's own reference is checked first, then the canonical id.
     */
    public Optional<EmailThread> findForMailbox(User user, String gmailThreadId) {
        if (gmailThreadId == null || gmailThreadId.isBlank()) return Optional.empty();
        if (user != null) {
            Optional<EmailThread> own = threadMailboxRepository
                    .findByUserIdAndGmailThreadId(user.getId(), gmailThreadId).map(EmailThreadMailbox::getThread);
            if (own.isPresent()) return own;
        }
        return emailThreadRepository.findByGmailThreadId(gmailThreadId);
    }

    public boolean isThreadTracked(User user, String gmailThreadId) {
        return findForMailbox(user, gmailThreadId).isPresent();
    }

    /** True if this Gmail message id (in {@code user}'s mailbox, or the canonical id) is already logged. */
    public boolean isMessageKnown(User user, String gmailMessageId) {
        if (gmailMessageId == null || gmailMessageId.isBlank()) return false;
        if (user != null && messageMailboxRepository.findByUserIdAndGmailMessageId(user.getId(), gmailMessageId).isPresent()) {
            return true;
        }
        return emailMessageRepository.existsByGmailMessageId(gmailMessageId);
    }

    /** Resolves a CRM thread UUID or any Gmail thread id (the user's own first). */
    public Optional<EmailThread> findByAnyId(User user, String idOrGmailThreadId) {
        Optional<EmailThread> byGmail = findForMailbox(user, idOrGmailThreadId);
        if (byGmail.isPresent()) return byGmail;
        try {
            Optional<EmailThread> byUuid = emailThreadRepository.findById(UUID.fromString(idOrGmailThreadId));
            if (byUuid.isPresent()) return byUuid;
        } catch (IllegalArgumentException ignored) {
            // not a UUID
        }
        return threadMailboxRepository.findFirstByGmailThreadId(idOrGmailThreadId).map(EmailThreadMailbox::getThread);
    }

    /**
     * Check whether a Gmail thread ID is already tracked in CRM.
     */
    public boolean isThreadTracked(String gmailThreadId) {
        return emailThreadRepository.existsByGmailThreadId(gmailThreadId);
    }

    /**
     * Get all ACTIVE threads for a Contact (via primary_contact_id FK).
     */
    public List<EmailThread> findActiveThreadsForContact(UUID contactId) {
        return emailThreadRepository.findByPrimaryContactIdAndStatus(contactId, EmailThreadStatus.ACTIVE);
    }

    /**
     * Get all threads linked to a CRM record via email_thread_associations.
     */
    public List<EmailThread> findActiveThreadsByAssociation(UUID recordId, String objectType) {
        return emailThreadRepository.findActiveByAssociation(recordId, objectType);
    }

    // ── Update ────────────────────────────────────────────────────────────────

    /**
     * Increment the message count and update lastMessageAt for a thread.
     * Called after each new EmailMessage is persisted.
     */
    @Transactional
    public void recordMessageAdded(EmailThread thread) {
        thread.setMessageCount(thread.getMessageCount() + 1);
        thread.setLastMessageAt(LocalDateTime.now(ZoneOffset.UTC));
        emailThreadRepository.save(thread);
    }

    /**
     * Mark a thread as DELETED (soft-delete on Gmail deletion sync).
     * Emits EMAIL_THREAD_CREATED is not emitted here — deletion is tracked
     * separately at the message level.
     */
    @Transactional
    public void markThreadDeleted(EmailThread thread) {
        thread.setStatus(EmailThreadStatus.DELETED);
        emailThreadRepository.save(thread);
        log.info("[EmailThreadService] Thread marked DELETED crmThreadId={}", thread.getId());
    }

    /**
     * Mark a thread as SYNC_ERROR after reconciliation exhaustion.
     */
    @Transactional
    public void markThreadSyncError(EmailThread thread) {
        thread.setStatus(EmailThreadStatus.SYNC_ERROR);
        emailThreadRepository.save(thread);
        log.warn("[EmailThreadService] Thread marked SYNC_ERROR crmThreadId={}", thread.getId());
    }

    // ── Associations ──────────────────────────────────────────────────────────

    /**
     * Add an additional CRM association to an existing thread (e.g. a Deal or Company
     * added from the CRM frontend after initial Contact association).
     * Idempotent: does nothing if the association already exists.
     */
    @Transactional
    public void addAssociation(EmailThread thread, ObjectType objectType, UUID recordId) {
        boolean exists = emailThreadAssociationRepository
                .findByThread(thread)
                .stream()
                .anyMatch(a -> a.getObjectType().equals(objectType.name())
                        && a.getRecordId().equals(recordId));

        if (!exists) {
            emailThreadAssociationRepository.save(
                    EmailThreadAssociation.builder()
                            .thread(thread)
                            .objectType(objectType.name())
                            .recordId(recordId)
                            .build()
            );
            log.debug("[EmailThreadService] Association added crmThreadId={} type={} recordId={}",
                    thread.getId(), objectType, recordId);
        }
    }

    /**
     * Build the EMAIL Activity and EmailMessage for a single imported/auto-logged
     * message stub (no body yet — body is fetched asynchronously by GmailSyncService).
     *
     * @param thread      the CRM thread to attach the message to
     * @param gmailMsgId  Gmail message ID
     * @param gmailThrdId Gmail thread ID
     * @param direction   "SENT" or "RECEIVED"
     * @param from        from address
     * @param to          to addresses
     * @param snippet     short preview text
     * @param sentAt      message timestamp
     * @param source      which component created this record
     * @param actor       the CRM user performing the action
     * @return the persisted {@link EmailMessage}
     */
    @Transactional
    public EmailMessage createMessageStub(EmailThread thread,
                                          String gmailMsgId,
                                          String gmailThrdId,
                                          String direction,
                                          String from,
                                          String to,
                                          String subject,
                                          String snippet,
                                          LocalDateTime sentAt,
                                          WebSource source,
                                          User actor) {
        return createMessageStub(thread, gmailMsgId, gmailThrdId, direction, from, to, subject, snippet, null, null, sentAt, source, actor);
    }

    @Transactional
    public EmailMessage createMessageStub(EmailThread thread,
                                          String gmailMsgId,
                                          String gmailThrdId,
                                          String direction,
                                          String from,
                                          String to,
                                          String subject,
                                          String snippet,
                                          String bodyText,
                                          String bodyHtml,
                                          LocalDateTime sentAt,
                                          WebSource source,
                                          User actor) {

        // Create the CRM EMAIL activity
        List<AssociationRef> assocRefs = emailThreadAssociationRepository
                .findByThread(thread)
                .stream()
                .map(a -> AssociationRef.builder()
                        .objectType(ObjectType.valueOf(a.getObjectType()))
                        .recordId(a.getRecordId())
                        .associationType("ACTIVITY_TO_" + a.getObjectType())
                        .build())
                .toList();

        String cleanSnippet = (snippet != null && !snippet.isBlank()) ? snippet
                : ((bodyText != null && !bodyText.isBlank()) ? bodyText : "(No text content)");

        ActivityCreateRequest req = ActivityCreateRequest.builder()
                .activityType(ActivityType.EMAIL)
                .subject((subject != null && !subject.isBlank()) ? subject : "(No Subject)")
                .body(cleanSnippet)
                .bodyHtml(bodyHtml)
                .activityDate(sentAt != null ? sentAt : LocalDateTime.now(ZoneOffset.UTC))
                .emailFrom(from)
                .emailTo(to)
                .gmailMessageId(gmailMsgId)
                .gmailThreadId(gmailThrdId)
                .emailDirection(direction)
                .associations(assocRefs)
                .build();

        var activityResponse = activityService.create(req, actor);
        Activity activity = activityRepository.findById(activityResponse.getId())
                .orElseThrow(() -> new IllegalStateException("Activity not found after creation"));

        // Create EmailMessage with snippet and body content
        EmailMessage message = EmailMessage.builder()
                .thread(thread)
                .activity(activity)
                .gmailMessageId(gmailMsgId)
                .gmailThreadId(gmailThrdId)
                .direction(direction)
                .fromAddress(from)
                .toAddresses(to)
                .snippet(cleanSnippet)
                .bodyText(bodyText != null ? bodyText : cleanSnippet)
                .bodyHtml(bodyHtml)
                .sentAt(sentAt != null ? sentAt : LocalDateTime.now(ZoneOffset.UTC))
                .messageState(MessageState.ACTIVE)
                .webSource(source)
                .build();

        message = emailMessageRepository.save(message);
        if (actor != null && gmailMsgId != null && !gmailMsgId.isBlank()
                && messageMailboxRepository.findByUserIdAndGmailMessageId(actor.getId(), gmailMsgId).isEmpty()) {
            messageMailboxRepository.save(EmailMessageMailbox.builder()
                    .message(message).user(actor).gmailMessageId(gmailMsgId)
                    .gmailThreadId(gmailThrdId != null ? gmailThrdId : thread.getGmailThreadId()).build());
        }

        // Bump thread counters
        recordMessageAdded(thread);

        log.debug("[EmailThreadService] Message created msgId={} crmMsgId={} state=ACTIVE",
                gmailMsgId, message.getId());

        return message;
    }
}

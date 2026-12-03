package com.econz.crm.communication;

import com.econz.crm.activity.Activity;
import com.econz.crm.activity.ActivityRepository;
import com.econz.crm.activity.ActivityService;
import com.econz.crm.activity.ActivityType;
import com.econz.crm.activity.dto.ActivityCreateRequest;
import com.econz.crm.activity.dto.ActivityResponse;
import com.econz.crm.association.Association;
import com.econz.crm.association.AssociationRepository;
import com.econz.crm.association.ObjectType;
import com.econz.crm.association.dto.AssociationRef;
import com.econz.crm.contact.Contact;
import com.econz.crm.contact.ContactRepository;
import com.econz.crm.email.EmailMessage;
import com.econz.crm.email.EmailMessageMailbox;
import com.econz.crm.email.EmailMessageMailboxRepository;
import com.econz.crm.email.EmailMessageRepository;
import com.econz.crm.email.EmailThread;
import com.econz.crm.email.EmailThreadAssociation;
import com.econz.crm.email.EmailThreadAssociationRepository;
import com.econz.crm.email.EmailThreadMailbox;
import com.econz.crm.email.EmailThreadMailboxRepository;
import com.econz.crm.email.EmailThreadRepository;
import com.econz.crm.email.EmailThreadStatus;
import com.econz.crm.email.MessageState;
import com.econz.crm.email.WebSource;
import com.econz.crm.email.extension.EmailThreadService;
import com.econz.crm.event.CrmEventType;
import com.econz.crm.outbox.OutboxService;
import com.econz.crm.user.User;
import com.econz.crm.user.UserRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/**
 * The one place where a Gmail message becomes CRM data.
 *
 * Business rules implemented here:
 *  - An email that involves a known Contact (sender, To, Cc or Bcc) is logged automatically on that Contact's
 *    page (and the Contact's Company), with full content.
 *  - One real email = ONE CRM message, however many CRM users receive it. The email is identified by its RFC
 *    Message-ID, which is identical in every mailbox; Gmail's own message/thread IDs differ per mailbox and are only
 *    recorded per user (email_message_mailboxes / email_thread_mailboxes).
 *  - Replies join the existing CRM thread (found through In-Reply-To / References), even when they reach another
 *    user's mailbox first.
 *  - Everything is idempotent and safe to repeat: webhook retries, reconciliation, manual sync, two users' pushes
 *    arriving at the same moment. Concurrent ingestion of the same conversation is serialised with a database lock.
 *  - Mail with no known Contact is ignored (it is only logged once the user adds the person as a Contact).
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class EmailIngestionService {

    public enum Outcome {
        /** A signing-process email (it holds the signing link or the code): never put on a timeline. */
        IGNORED_CONTRACT_MAIL,
        /** A new CRM message (and activity) was created. */
        CREATED,
        /** The email was already in the CRM (through another mailbox); this mailbox was linked to it. */
        LINKED_EXISTING,
        /** This mailbox already had the message; missing details were filled in. */
        UPDATED_EXISTING,
        /** This mailbox already had the message and nothing changed. */
        ALREADY_UP_TO_DATE,
        /** A previously deleted message reappeared and was restored. */
        REACTIVATED,
        /** No known Contact is involved, so the email is not logged. */
        IGNORED_NO_CONTACT
    }

    public record Result(Outcome outcome, UUID messageId, UUID threadId) {}

    private final EmailMessageRepository messageRepository;
    private final EmailThreadRepository threadRepository;
    private final EmailThreadAssociationRepository threadAssociationRepository;
    private final EmailMessageMailboxRepository messageMailboxRepository;
    private final com.econz.crm.contract.ContractMailThreadRepository contractMailThreads;
    private final EmailThreadMailboxRepository threadMailboxRepository;
    private final ContactRepository contactRepository;
    private final UserRepository userRepository;
    private final ActivityService activityService;
    private final ActivityRepository activityRepository;
    private final AssociationRepository associationRepository;
    private final EmailThreadService emailThreadService;
    private final OutboxService outboxService;
    private final JdbcTemplate jdbcTemplate;
    private final ApplicationEventPublisher eventPublisher;
    private final com.econz.crm.notification.NotificationService notificationService;

    // ─── Relevance (cheap check on headers before fetching the full message) ──────────────────────────────

    /** True if this message belongs in the CRM: already known, part of a known thread, or involving a known Contact. */
    @Transactional(readOnly = true)
    public boolean isRelevant(User owner, ParsedEmail p) {
        if (isContractMail(owner, p)) return false;
        if (messageMailboxRepository.findByUserIdAndGmailMessageId(owner.getId(), p.gmailMessageId()).isPresent()) return true;
        if (p.rfcMessageId() != null && messageRepository.findFirstByRfcMessageId(p.rfcMessageId()).isPresent()) return true;
        if (threadMailboxRepository.findByUserIdAndGmailThreadId(owner.getId(), p.gmailThreadId()).isPresent()) return true;
        Set<String> ancestors = p.ancestorIds();
        if (!ancestors.isEmpty() && !messageRepository.findByRfcMessageIdIn(ancestors).isEmpty()) return true;
        return !matchContacts(owner, p).isEmpty();
    }

    /**
     * An email of the signing process holds the signing link or the one-time code, so whoever can open a contact's timeline
     * could otherwise sign as the customer. It is recognised by the header every contract email carries, or by being in a
     * conversation the signing process started in this mailbox (which also covers the customer's replies that quote it).
     */
    boolean isContractMail(User owner, ParsedEmail p) {
        if (p.contractMail()) return true;
        return p.gmailThreadId() != null && contractMailThreads.existsByUserIdAndGmailThreadId(owner.getId(), p.gmailThreadId());
    }

    // ─── Ingestion ─────────────────────────────────────────────────────────────────────────────────────

    /**
     * Stores (or links) one message found in {@code owner}'s mailbox.
     *
     * @param forcedContacts Contacts the message must be linked to even if their address is not in the headers
     *                       (used when a Contact is created from an opened conversation).
     */
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public Result ingest(User owner, ParsedEmail p, List<Contact> forcedContacts) {
        if (isContractMail(owner, p)) {
            log.debug("[EmailIngestion] Signing-process email {} is not logged on any timeline", p.gmailMessageId());
            return new Result(Outcome.IGNORED_CONTRACT_MAIL, null, null);
        }
        lockConversation(p.conversationKey());

        // 1. This mailbox already has the message.
        Optional<EmailMessageMailbox> ownRef =
                messageMailboxRepository.findByUserIdAndGmailMessageId(owner.getId(), p.gmailMessageId());
        if (ownRef.isPresent()) {
            EmailMessage existing = ownRef.get().getMessage();
            boolean restored = restoreIfDeleted(existing, p, owner);
            boolean changed = enrichIfIncomplete(existing, p);
            ensureThreadContacts(existing.getThread(), mergeContacts(matchContacts(owner, p), forcedContacts));
            return new Result(restored ? Outcome.REACTIVATED : (changed ? Outcome.UPDATED_EXISTING : Outcome.ALREADY_UP_TO_DATE),
                    existing.getId(), existing.getThread().getId());
        }

        // 2. The same real email is already stored (it arrived through another mailbox, or as an extension stub).
        EmailMessage known = findExisting(p);
        if (known != null) {
            boolean restored = restoreIfDeleted(known, p, owner);
            linkMailbox(known, owner, p);
            registerThreadMailbox(known.getThread(), owner, p.gmailThreadId());
            enrichIfIncomplete(known, p);
            ensureThreadContacts(known.getThread(), mergeContacts(matchContacts(owner, p), forcedContacts));
            return new Result(restored ? Outcome.REACTIVATED : Outcome.LINKED_EXISTING, known.getId(), known.getThread().getId());
        }

        // 3. A new email.
        List<Contact> contacts = mergeContacts(matchContacts(owner, p), forcedContacts);
        EmailThread thread = resolveThread(owner, p);
        if (thread == null) {
            if (contacts.isEmpty()) {
                return new Result(Outcome.IGNORED_NO_CONTACT, null, null);
            }
            thread = emailThreadService.createThread(p.gmailThreadId(), nonBlank(p.subject(), "(No Subject)"),
                    contacts.get(0), owner);
        } else if (thread.getStatus() == EmailThreadStatus.DELETED) {
            thread.setStatus(EmailThreadStatus.ACTIVE);
        }
        registerThreadMailbox(thread, owner, p.gmailThreadId());
        ensureThreadContacts(thread, contacts);

        // Every record the thread was linked to may have been deleted since: then there is nothing to attach the email to.
        if (liveRefs(thread).isEmpty()) {
            return new Result(Outcome.IGNORED_NO_CONTACT, null, null);
        }
        Activity activity = createActivity(thread, owner, p, contacts);
        EmailMessage message = messageRepository.saveAndFlush(EmailMessage.builder()
                .thread(thread)
                .activity(activity)
                .gmailMessageId(p.gmailMessageId())
                .gmailThreadId(thread.getGmailThreadId())
                .rfcMessageId(p.rfcMessageId())
                .inReplyTo(ParsedEmail.normalizeRfc(p.inReplyTo()))
                .referencesHeader(p.references() == null || p.references().isEmpty() ? null : String.join(" ", p.references()))
                .direction(direction(owner, p, contacts))
                .fromAddress(p.from())
                .toAddresses(p.to())
                .ccAddresses(p.cc())
                .bccAddresses(p.bcc())
                .snippet(p.snippet())
                .bodyHtml(p.bodyHtml())
                .bodyText(p.bodyText())
                .rawHeaders(p.rawHeadersJson())
                .attachmentMetadata(p.attachmentMetadataJson())
                .sentAt(p.sentAt() != null ? p.sentAt() : LocalDateTime.now(ZoneOffset.UTC))
                .webSource(WebSource.GMAIL_SYNC)
                .messageState(MessageState.ACTIVE)
                .build());
        linkMailbox(message, owner, p);

        bumpThreadCounters(thread, message.getSentAt());

        outboxService.appendEvent(CrmEventType.EMAIL_RECEIVED, "ACTIVITY", activity.getId(), null,
                Map.of("gmailMessageId", p.gmailMessageId(),
                        "gmailThreadId", thread.getGmailThreadId(),
                        "fromAddress", p.from() != null ? p.from() : "",
                        "subject", p.subject() != null ? p.subject() : ""));

        if ("RECEIVED".equals(message.getDirection())) {
            eventPublisher.publishEvent(new InboundEmailIngested(thread.getGmailThreadId(), p.from()));
        }

        // Only fresh mail: a mailbox back-fill must not flood the bell.
        if ("RECEIVED".equals(message.getDirection()) && !contacts.isEmpty()
                && message.getSentAt() != null && message.getSentAt().isAfter(LocalDateTime.now(ZoneOffset.UTC).minusHours(1))) {
            Contact first = contacts.get(0);
            String who = (first.getFirstName() + " " + first.getLastName()).trim();
            notificationService.notify(owner, null, com.econz.crm.notification.NotificationService.Draft.of(
                    com.econz.crm.notification.NotificationType.EMAIL_RECEIVED, "EMAIL", "Email from " + who,
                    nonBlank(p.subject(), "(No Subject)"), first.getId(), who,
                    com.econz.crm.notification.NotificationService.linkFor("CONTACT", first.getId()))
                    .withDedupe("email:" + p.gmailMessageId()));
        }

        log.info("[EmailIngestion] Logged email rfcMessageId={} threadId={} activityId={} mailboxOwner={}",
                p.rfcMessageId(), thread.getId(), activity.getId(), owner.getId());
        return new Result(Outcome.CREATED, message.getId(), thread.getId());
    }

    // ─── Mailbox references ───────────────────────────────────────────────────────────────────────────────

    /** Records that {@code owner}'s mailbox holds this message under the given Gmail IDs (idempotent). */
    @Transactional
    public void linkMailbox(EmailMessage message, User owner, ParsedEmail p) {
        linkMailbox(message, owner, p.gmailMessageId(), p.gmailThreadId());
    }

    @Transactional
    public void linkMailbox(EmailMessage message, User owner, String gmailMessageId, String gmailThreadId) {
        if (gmailMessageId == null || gmailMessageId.isBlank()) return;
        if (messageMailboxRepository.existsByMessageIdAndUserId(message.getId(), owner.getId())) return;
        if (messageMailboxRepository.findByUserIdAndGmailMessageId(owner.getId(), gmailMessageId).isPresent()) return;
        messageMailboxRepository.save(EmailMessageMailbox.builder()
                .message(message)
                .user(owner)
                .gmailMessageId(gmailMessageId)
                .gmailThreadId(gmailThreadId != null ? gmailThreadId : message.getGmailThreadId())
                .build());
    }

    /** Records that {@code owner}'s mailbox knows this CRM thread under the given Gmail thread ID (idempotent). */
    @Transactional
    public void registerThreadMailbox(EmailThread thread, User owner, String gmailThreadId) {
        if (gmailThreadId == null || gmailThreadId.isBlank()) return;
        if (threadMailboxRepository.findByUserIdAndGmailThreadId(owner.getId(), gmailThreadId).isPresent()) return;
        threadMailboxRepository.save(EmailThreadMailbox.builder()
                .thread(thread)
                .user(owner)
                .gmailThreadId(gmailThreadId)
                .build());
    }

    /**
     * Serialises work on one conversation across all instances and users (transaction-scoped Postgres advisory lock),
     * so the same email arriving through two mailboxes at once cannot be stored twice.
     */
    @Transactional
    public void lockConversation(String key) {
        jdbcTemplate.query("SELECT pg_advisory_xact_lock(hashtextextended(?, 0))", rs -> null, key);
    }

    // ─── Thread resolution ────────────────────────────────────────────────────────────────────────────────

    private EmailMessage findExisting(ParsedEmail p) {
        if (p.rfcMessageId() != null) {
            Optional<EmailMessage> byRfc = messageRepository.findFirstByRfcMessageId(p.rfcMessageId());
            if (byRfc.isPresent()) return byRfc.get();
        }
        // An extension stub saved before the RFC id was known carries the Gmail message id as its canonical id.
        return messageRepository.findByGmailMessageId(p.gmailMessageId()).orElse(null);
    }

    private EmailThread resolveThread(User owner, ParsedEmail p) {
        Optional<EmailThreadMailbox> own = threadMailboxRepository.findByUserIdAndGmailThreadId(owner.getId(), p.gmailThreadId());
        if (own.isPresent()) return own.get().getThread();

        Set<String> ancestors = p.ancestorIds();
        if (!ancestors.isEmpty()) {
            List<EmailMessage> parents = messageRepository.findByRfcMessageIdIn(ancestors);
            if (!parents.isEmpty()) return parents.get(0).getThread();
        }
        // Threads created before mailbox references existed (or by the extension) use the canonical Gmail thread id.
        return threadRepository.findByGmailThreadId(p.gmailThreadId()).orElse(null);
    }

    // ─── Contacts & associations ──────────────────────────────────────────────────────────────────────────

    /** Known Contacts among the participants (sender first). The mailbox owner's own address is never a Contact. */
    List<Contact> matchContacts(User owner, ParsedEmail p) {
        String ownerEmail = owner.getEmail() != null ? owner.getEmail().trim().toLowerCase() : "";
        Map<UUID, Contact> found = new LinkedHashMap<>();
        for (String email : p.participantEmails()) {
            if (email.equals(ownerEmail)) continue;
            contactRepository.findByEmailIgnoreCase(email).ifPresent(c -> found.putIfAbsent(c.getId(), c));
        }
        return new ArrayList<>(found.values());
    }

    private static List<Contact> mergeContacts(List<Contact> matched, List<Contact> forced) {
        Map<UUID, Contact> all = new LinkedHashMap<>();
        if (forced != null) forced.forEach(c -> all.putIfAbsent(c.getId(), c));
        matched.forEach(c -> all.putIfAbsent(c.getId(), c));
        return new ArrayList<>(all.values());
    }

    /**
     * Makes sure the thread - and every message already logged in it - is associated with each Contact and the
     * Contact's Company, so the conversation shows on all of their pages.
     */
    @Transactional
    public void ensureThreadContacts(EmailThread thread, List<Contact> contacts) {
        if (contacts == null || contacts.isEmpty()) return;
        List<AssociationRef> added = new ArrayList<>();
        for (Contact c : contacts) {
            if (addThreadAssociation(thread, ObjectType.CONTACT, c.getId())) added.add(ref(ObjectType.CONTACT, c.getId()));
            if (c.getCompany() != null && addThreadAssociation(thread, ObjectType.COMPANY, c.getCompany().getId())) {
                added.add(ref(ObjectType.COMPANY, c.getCompany().getId()));
            }
        }
        if (thread.getPrimaryContact() == null) {
            thread.setPrimaryContact(contacts.get(0));
            threadRepository.save(thread);
        }
        if (added.isEmpty()) return;

        // Propagate to the activities that are already on the timeline.
        for (EmailMessage m : messageRepository.findByThreadId(thread.getId())) {
            if (m.getActivity() == null) continue;
            for (AssociationRef a : added) {
                saveActivityAssociation(m.getActivity().getId(), a.getObjectType(), a.getRecordId());
            }
        }
    }

    private boolean addThreadAssociation(EmailThread thread, ObjectType type, UUID recordId) {
        if (threadAssociationRepository.existsByThreadAndObjectTypeAndRecordId(thread, type.name(), recordId)) return false;
        threadAssociationRepository.save(EmailThreadAssociation.builder()
                .thread(thread).objectType(type.name()).recordId(recordId).build());
        return true;
    }

    private void saveActivityAssociation(UUID activityId, ObjectType type, UUID recordId) {
        if (associationRepository.existsByFromObjectTypeAndFromRecordIdAndToObjectTypeAndToRecordId(
                ObjectType.ACTIVITY, activityId, type, recordId)) return;
        associationRepository.save(Association.builder()
                .fromObjectType(ObjectType.ACTIVITY).fromRecordId(activityId)
                .toObjectType(type).toRecordId(recordId)
                .associationType("ACTIVITY_TO_" + type.name())
                .build());
    }

    /** False when the record the thread is linked to has been deleted, so the email is saved against the ones that remain. */
    private boolean stillExists(AssociationRef r) {
        String table = switch (r.getObjectType()) {
            case COMPANY -> "companies";
            case CONTACT -> "contacts";
            case DEAL -> "deals";
            default -> null;
        };
        if (table == null) return true;
        Integer n = jdbcTemplate.queryForObject("SELECT COUNT(1) FROM " + table + " WHERE id = ?", Integer.class, r.getRecordId());
        return n != null && n > 0;
    }

    private static AssociationRef ref(ObjectType type, UUID id) {
        return AssociationRef.builder().objectType(type).recordId(id).associationType("ACTIVITY_TO_" + type.name()).build();
    }

    // ─── Activity / message helpers ───────────────────────────────────────────────────────────────────────

    /** The records the thread is linked to that still exist (a thread can still point at a company or contact deleted since). */
    private List<AssociationRef> liveRefs(EmailThread thread) {
        return threadAssociationRepository.findByThread(thread).stream()
                .map(a -> ref(ObjectType.valueOf(a.getObjectType()), a.getRecordId()))
                .filter(this::stillExists)
                .toList();
    }

    private Activity createActivity(EmailThread thread, User owner, ParsedEmail p, List<Contact> contacts) {
        List<AssociationRef> refs = liveRefs(thread);
        String body = p.snippet() != null && !p.snippet().isBlank() ? p.snippet() : "(No text content)";
        ActivityResponse created = activityService.create(ActivityCreateRequest.builder()
                .activityType(ActivityType.EMAIL)
                .subject(nonBlank(p.subject(), thread.getSubject() != null ? thread.getSubject() : "(No Subject)"))
                .body(body)
                .bodyHtml(p.bodyHtml())
                .attachmentMetadata(p.attachmentMetadataJson())
                .activityDate(p.sentAt() != null ? p.sentAt() : LocalDateTime.now(ZoneOffset.UTC))
                .emailFrom(p.from())
                .emailTo(p.to())
                .emailCc(p.cc())
                .gmailMessageId(p.gmailMessageId())
                .gmailThreadId(thread.getGmailThreadId())
                .emailDirection(direction(owner, p, contacts))
                .associations(refs)
                .build(), null);
        return activityRepository.findById(created.getId())
                .orElseThrow(() -> new IllegalStateException("Activity not found: " + created.getId()));
    }

    /**
     * Direction of an email as the CRM sees it (relative to the Contact):
     *  - RECEIVED when the sender is a known Contact - even if that address also belongs to a colleague,
     *  - SENT when the sender is the mailbox owner or any other CRM user,
     *  - RECEIVED otherwise (an outside party writing to us).
     */
    String direction(User owner, ParsedEmail p, List<Contact> contacts) {
        List<String> senders = ParsedEmail.emailsIn(p.from());
        if (senders.isEmpty()) return "RECEIVED";
        String sender = senders.get(0);
        if (contacts != null && contacts.stream().anyMatch(c -> c.getEmail() != null && c.getEmail().equalsIgnoreCase(sender))) {
            return "RECEIVED";
        }
        if (owner.getEmail() != null && sender.equalsIgnoreCase(owner.getEmail().trim())) return "SENT";
        return userRepository.findByEmailIgnoreCase(sender).isPresent() ? "SENT" : "RECEIVED";
    }

    /** Fills in details on a stub (saved by the extension without full content) or a message missing identifiers. */
    private boolean enrichIfIncomplete(EmailMessage m, ParsedEmail p) {
        boolean changed = false;
        if ((m.getRfcMessageId() == null || m.getRfcMessageId().isBlank()) && p.rfcMessageId() != null) {
            m.setRfcMessageId(p.rfcMessageId());
            m.setInReplyTo(ParsedEmail.normalizeRfc(p.inReplyTo()));
            m.setReferencesHeader(p.references() == null || p.references().isEmpty() ? null : String.join(" ", p.references()));
            changed = true;
        }
        boolean needsContent = m.getWebSource() == WebSource.GMAIL_EXTENSION
                || m.getBodyHtml() == null || m.getBodyHtml().isBlank();
        if (needsContent && p.hasBody()) {
            m.setBodyHtml(p.bodyHtml());
            m.setBodyText(p.bodyText());
            m.setSnippet(p.snippet());
            m.setAttachmentMetadata(p.attachmentMetadataJson());
            m.setRawHeaders(p.rawHeadersJson());
            if (notBlank(p.from())) m.setFromAddress(p.from());
            if (notBlank(p.to())) m.setToAddresses(p.to());
            m.setCcAddresses(p.cc());
            if (p.sentAt() != null) m.setSentAt(p.sentAt());
            m.setWebSource(WebSource.GMAIL_SYNC);
            Activity act = m.getActivity();
            if (act != null) {
                if (notBlank(p.subject()) && !"(No Subject)".equals(p.subject())) act.setSubject(p.subject());
                if (notBlank(p.snippet())) act.setBody(p.snippet());
                if (notBlank(p.from())) act.setEmailFrom(p.from());
                if (notBlank(p.to())) act.setEmailTo(p.to());
                act.setEmailCc(p.cc());
                activityRepository.save(act);
            }
            changed = true;
        }
        if (changed) messageRepository.save(m);
        return changed;
    }

    /** A message that was deleted everywhere has reappeared in a mailbox: put it back on the timeline. */
    private boolean restoreIfDeleted(EmailMessage m, ParsedEmail p, User owner) {
        if (m.getMessageState() != MessageState.DELETED) return false;
        EmailThread thread = m.getThread();
        m.setMessageState(MessageState.ACTIVE);
        m.setDeletedAt(null);
        // Messages deleted before the CRM started keeping them have lost their timeline entry: make a new one.
        if (m.getActivity() == null && !liveRefs(thread).isEmpty()) m.setActivity(createActivity(thread, owner, p, matchContacts(owner, p)));
        messageRepository.save(m);
        thread.setStatus(EmailThreadStatus.ACTIVE);
        bumpThreadCounters(thread, m.getSentAt());
        log.info("[EmailIngestion] Restored previously deleted message {} on thread {}", m.getId(), thread.getId());
        return true;
    }

    private void bumpThreadCounters(EmailThread thread, LocalDateTime sentAt) {
        thread.setMessageCount(messageRepository.findActiveByThreadId(thread.getId()).size());
        if (sentAt != null && (thread.getLastMessageAt() == null || sentAt.isAfter(thread.getLastMessageAt()))) {
            thread.setLastMessageAt(sentAt);
        }
        threadRepository.save(thread);
    }

    private static boolean notBlank(String s) {
        return s != null && !s.isBlank();
    }

    private static String nonBlank(String s, String fallback) {
        return notBlank(s) ? s : fallback;
    }

    /** For tests / diagnostics: Gmail ids of a mailbox known for a thread. */
    Set<String> knownGmailThreadIds(UUID userId) {
        Set<String> ids = new HashSet<>();
        threadMailboxRepository.findByUserId(userId).forEach(r -> ids.add(r.getGmailThreadId()));
        return ids;
    }
}

package com.econz.crm.communication;

import com.econz.crm.activity.Activity;
import com.econz.crm.activity.ActivityRepository;
import com.econz.crm.activity.ActivityService;
import com.econz.crm.activity.ActivityType;
import com.econz.crm.activity.dto.ActivityCreateRequest;
import com.econz.crm.activity.dto.ActivityResponse;
import com.econz.crm.association.ObjectType;
import com.econz.crm.association.dto.AssociationRef;
import com.econz.crm.communication.dto.SendEmailRequest;
import com.econz.crm.communication.dto.SendEmailResponse;
import com.econz.crm.email.*;
import com.econz.crm.contact.Contact;
import com.econz.crm.contact.ContactRepository;
import com.econz.crm.email.extension.EmailThreadService;
import com.econz.crm.event.CrmEventType;
import com.econz.crm.outbox.OutboxService;
import com.econz.crm.user.User;
import com.google.api.client.googleapis.auth.oauth2.GoogleCredential;
import com.google.api.client.googleapis.javanet.GoogleNetHttpTransport;
import com.google.api.client.googleapis.json.GoogleJsonResponseException;
import com.google.api.client.json.jackson2.JacksonFactory;
import com.google.api.services.gmail.Gmail;
import com.google.api.services.gmail.model.*;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import jakarta.mail.Address;
import jakarta.mail.MessagingException;
import jakarta.mail.Session;
import jakarta.mail.internet.InternetAddress;
import jakarta.mail.internet.MimeMessage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.security.GeneralSecurityException;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Service
@RequiredArgsConstructor
@Slf4j
public class GmailService {

    private static final Pattern EMAIL_PATTERN = Pattern.compile("[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}");

    public static String extractPureEmail(String raw) {
        if (raw == null || raw.isBlank()) return null;
        Matcher matcher = EMAIL_PATTERN.matcher(raw);
        if (matcher.find()) {
            return matcher.group().toLowerCase().trim();
        }
        return null;
    }

    private final com.econz.crm.email.EmailThreadAccess threadAccess;
    private final ActivityService activityService;
    private final ActivityRepository activityRepository;
    private final OutboxService outboxService;
    private final EmailThreadRepository emailThreadRepository;
    private final EmailThreadAssociationRepository emailThreadAssociationRepository;
    private final EmailMessageRepository emailMessageRepository;
    private final GmailWatchStateRepository gmailWatchStateRepository;
    private final EmailSyncService emailSyncService;
    private final ContactRepository contactRepository;
    private final EmailThreadService emailThreadService;
    private final com.econz.crm.googleauth.GoogleTokenService tokenService;
    private final EmailIngestionService ingestionService;
    private final EmailSyncRetryService retryService;
    private final com.econz.crm.user.UserRepository userRepository;
    private final org.springframework.transaction.PlatformTransactionManager txManager;
    /** Features that follow mail the CRM does not log (e.g. replies to campaign emails sent to non-contacts). */
    private final java.util.List<UnrelatedMailListener> unrelatedMailListeners;

    /** One history run per mailbox at a time (a burst of pushes for one user would only repeat the same work). */
    private final java.util.concurrent.ConcurrentHashMap<UUID, java.util.concurrent.locks.ReentrantLock> historyLocks =
            new java.util.concurrent.ConcurrentHashMap<>();
    private final EmailThreadMailboxRepository threadMailboxRepository;
    private final EmailMessageMailboxRepository messageMailboxRepository;
    private final com.econz.crm.common.service.HtmlSanitizerService htmlSanitizerService;

    @Value("${app.gmail.watch.topic:projects/testing-pardhesh/topics/gmail-watch-notifications}")
    private String gmailWatchTopic;

    @Value("${app.gmail.watch.enabled:false}")
    private boolean watchEnabled;

    private static final String APPLICATION_NAME = "Econz CRM";

    // ─────────────────────────────────────────────────────────────────────────
    // Outbound email (send + reply)
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Sends an email (new thread or reply) via the Gmail API, then creates all
     * required CRM records:
     *   - EMAIL activity
     *   - email_thread (new) or existing thread update (reply)
     *   - email_thread_associations (new thread only; replies inherit from thread)
     *   - email_message (authoritative Gmail/RFC data)
     *
     * Also persists the access token for future scheduler use and sets up
     * the Gmail Watch (idempotent) so inbound replies are captured.
     */
    public SendEmailResponse sendEmail(SendEmailRequest req, User currentUser) {
        // Resolve (and, if expired, refresh) the Google token BEFORE a database transaction is opened: a refresh needs
        // its own connection, and a request must never hold one connection while waiting for another.
        tokenService.resolveForRequest(currentUser, req.getGoogleAccessToken());
        return new org.springframework.transaction.support.TransactionTemplate(txManager)
                .execute(status -> doSendEmail(req, currentUser));
    }

    private SendEmailResponse doSendEmail(SendEmailRequest req, User currentUser) {
        // Everything the email gets logged against must be a record the sender may work on.
        if (req.getAssociations() != null) {
            for (AssociationRef ref : req.getAssociations()) {
                if (ref.getObjectType() == ObjectType.CONTACT || ref.getObjectType() == ObjectType.COMPANY
                        || ref.getObjectType() == ObjectType.DEAL) {
                    threadAccess.requireRecord(currentUser, ref.getObjectType().name(), ref.getRecordId());
                }
            }
        }
        // Server-side Google connection is authoritative; a browser token is only honoured for users who have not connected yet.
        Gmail gmail = buildGmailClient(tokenService.resolveForRequest(currentUser, req.getGoogleAccessToken()));

        boolean isReply = req.getReplyToGmailThreadId() != null
                && !req.getReplyToGmailThreadId().isBlank();

        // Sanitize and extract clean TO address(es) (support multiple comma-separated)
        List<String> cleanToList = new ArrayList<>();
        if (req.getTo() != null) {
            for (String part : req.getTo().split(",")) {
                String clean = extractPureEmail(part);
                if (clean != null && !cleanToList.contains(clean)) {
                    cleanToList.add(clean);
                }
            }
        }
        if (!cleanToList.isEmpty()) {
            req.setTo(String.join(", ", cleanToList));
        }

        String parentRfcMessageId = null;
        String parentReferences = null;
        EmailThread emailThread;
        List<AssociationRef> activityAssociations;
        String canonicalThreadId;
        // Gmail's id for this conversation inside the SENDER's mailbox (differs from the CRM thread's canonical id
        // when the conversation was first seen in another user's mailbox).
        String mailboxThreadId = null;

        if (isReply) {
            // Reply: thread must exist in CRM (looked up by the sender's own Gmail thread id, then the canonical id)
            emailThread = threadMailboxRepository
                    .findByUserIdAndGmailThreadId(currentUser.getId(), req.getReplyToGmailThreadId())
                    .map(EmailThreadMailbox::getThread)
                    .or(() -> emailThreadRepository.findByGmailThreadId(req.getReplyToGmailThreadId()))
                    .orElseThrow(() -> new IllegalArgumentException(
                            "Cannot send reply: email thread not found for gmailThreadId="
                                    + req.getReplyToGmailThreadId()));

            // Replying also copies the thread's other CRM writers in, so it needs the same access as reading the thread.
            threadAccess.require(currentUser, emailThread);

            canonicalThreadId = emailThread.getGmailThreadId();
            mailboxThreadId = threadMailboxRepository.findByThreadIdAndUserId(emailThread.getId(), currentUser.getId())
                    .stream().findFirst().map(EmailThreadMailbox::getGmailThreadId).orElse(null);

            // ── 1. Team Collaboration: populate CC before sending MIME ────────
            Set<String> ccSet = new LinkedHashSet<>();
            if (req.getCc() != null && !req.getCc().isBlank()) {
                Arrays.stream(req.getCc().split(","))
                        .map(GmailService::extractPureEmail)
                        .filter(Objects::nonNull)
                        .filter(s -> !cleanToList.contains(s.toLowerCase()))
                        .filter(s -> currentUser.getEmail() == null || !s.equalsIgnoreCase(currentUser.getEmail()))
                        .forEach(ccSet::add);
            }
            if (emailThread.getInitiatedBy() != null && emailThread.getInitiatedBy().getEmail() != null) {
                String initiatorEmail = extractPureEmail(emailThread.getInitiatedBy().getEmail());
                if (initiatorEmail != null
                        && (currentUser.getEmail() == null || !initiatorEmail.equalsIgnoreCase(currentUser.getEmail()))
                        && !cleanToList.contains(initiatorEmail.toLowerCase())) {
                    ccSet.add(initiatorEmail);
                }
            }
            // Collect other CRM users who wrote in this thread
            List<EmailMessage> threadMessages = emailMessageRepository
                    .findByGmailThreadIdOrderBySentAtAsc(canonicalThreadId);
            for (EmailMessage m : threadMessages) {
                if (m.getFromAddress() != null && !m.getFromAddress().isBlank()) {
                    String from = extractPureEmail(m.getFromAddress());
                    if (from != null
                            && (currentUser.getEmail() == null || !from.equalsIgnoreCase(currentUser.getEmail()))
                            && !cleanToList.contains(from.toLowerCase())
                            && userRepository.findByEmailIgnoreCase(from).isPresent()) {  // another CRM user, whatever their domain
                        ccSet.add(from);
                    }
                }
            }
            if (!ccSet.isEmpty()) {
                req.setCc(String.join(", ", ccSet));
            } else {
                req.setCc(null);
            }

            // ── 1b. Thread Associations: inherit existing and merge new ──────
            List<AssociationRef> threadAssocs = buildAssociationRefsFromThread(emailThread);
            Set<String> assocKeys = new LinkedHashSet<>();
            List<AssociationRef> mergedAssocs = new ArrayList<>();
            for (AssociationRef ref : threadAssocs) {
                String key = ref.getObjectType().name() + ":" + ref.getRecordId();
                if (assocKeys.add(key)) {
                    mergedAssocs.add(ref);
                }
            }
            if (req.getAssociations() != null) {
                for (AssociationRef ref : req.getAssociations()) {
                    String key = ref.getObjectType().name() + ":" + ref.getRecordId();
                    if (assocKeys.add(key)) {
                        mergedAssocs.add(ref);
                        emailThreadAssociationRepository.save(
                                EmailThreadAssociation.builder()
                                        .thread(emailThread)
                                        .objectType(ref.getObjectType().name())
                                        .recordId(ref.getRecordId())
                                        .build()
                        );
                    }
                }
            }
            activityAssociations = mergedAssocs;

            // Clean subject for reply (prevent placeholder subjects and ensure Re: prefix)
            String replySubject = req.getSubject();
            if (replySubject == null || replySubject.isBlank() || replySubject.equalsIgnoreCase("Email")
                    || replySubject.contains("Imported via Store in CRM") || replySubject.contains("(No text content)")) {
                replySubject = (emailThread.getSubject() != null && !emailThread.getSubject().isBlank())
                        ? emailThread.getSubject() : "(No Subject)";
            }
            if (!replySubject.trim().toLowerCase().startsWith("re:")) {
                replySubject = "Re: " + replySubject.trim();
            }
            req.setSubject(replySubject);

            // ── 2. Resolve RFC threading headers and canonical 16-hex Gmail Thread ID ──
            EmailMessage parentMsg = null;
            if (req.getReplyToGmailMessageId() != null && !req.getReplyToGmailMessageId().isBlank()) {
                parentMsg = emailMessageRepository
                        .findByGmailMessageId(req.getReplyToGmailMessageId())
                        .orElse(null);
            }
            if (parentMsg == null) {
                List<EmailMessage> threadMsgs = emailMessageRepository
                        .findByGmailThreadIdOrderBySentAtAsc(canonicalThreadId);
                if (!threadMsgs.isEmpty()) {
                    parentMsg = threadMsgs.get(threadMsgs.size() - 1);
                }
            }

            if (parentMsg != null && parentMsg.getRfcMessageId() != null && !parentMsg.getRfcMessageId().isBlank()) {
                parentRfcMessageId = parentMsg.getRfcMessageId();
                List<String> refIds = emailMessageRepository
                        .findByGmailThreadIdOrderBySentAtAsc(canonicalThreadId)
                        .stream()
                        .map(EmailMessage::getRfcMessageId)
                        .filter(Objects::nonNull)
                        .filter(s -> !s.isBlank())
                        .toList();
                parentReferences = refIds.isEmpty() ? null : String.join(" ", refIds);
                log.debug("[GmailService] RFC headers resolved from DB: inReplyTo={} references={}",
                        parentRfcMessageId, parentReferences);
            }

            // Fallback: if the RFC headers of the parent are not in the CRM, ask Gmail (the sender's own mailbox).
            // The canonical ids stored in the CRM are never rewritten from another mailbox's data.
            if (parentRfcMessageId == null || parentRfcMessageId.isBlank()) {
                log.info("[GmailService] Resolving missing RFC headers via Gmail API: threadId={} replyMsgId={}",
                        mailboxThreadId != null ? mailboxThreadId : canonicalThreadId, req.getReplyToGmailMessageId());
                ResolvedGmailThread resolved = resolveGmailThreadAndRfc(
                        gmail, mailboxThreadId != null ? mailboxThreadId : canonicalThreadId,
                        parentMsg != null ? parentMsg.getGmailMessageId() : req.getReplyToGmailMessageId(),
                        req.getTo(), emailThread.getSubject());
                if (resolved != null) {
                    if (mailboxThreadId == null && resolved.canonicalThreadId() != null && !resolved.canonicalThreadId().isBlank()) {
                        mailboxThreadId = resolved.canonicalThreadId();
                    }
                    if (resolved.lastRfcMessageId() != null && !resolved.lastRfcMessageId().isBlank()) {
                        parentRfcMessageId = resolved.lastRfcMessageId();
                    }
                    if (resolved.referencesHeader() != null) {
                        parentReferences = resolved.referencesHeader();
                    }
                    if (parentMsg != null && parentRfcMessageId != null
                            && (parentMsg.getRfcMessageId() == null || parentMsg.getRfcMessageId().isBlank())) {
                        parentMsg.setRfcMessageId(ParsedEmail.normalizeRfc(parentRfcMessageId));
                        emailMessageRepository.save(parentMsg);
                    }
                    log.info("[GmailService] Resolved from Gmail API: mailboxThreadId={} rfcMessageId={}",
                            mailboxThreadId, parentRfcMessageId);
                }
            }
        } else {
            if (req.getAssociations() == null || req.getAssociations().isEmpty()) {
                throw new IllegalArgumentException("At least one CRM association is required for a new email thread");
            }
            emailThread = null; // Will be created after sending
            canonicalThreadId = null;
            activityAssociations = req.getAssociations().stream()
                    .map(a -> AssociationRef.builder()
                            .objectType(a.getObjectType())
                            .recordId(a.getRecordId())
                            .associationType("ACTIVITY_TO_" + a.getObjectType().name())
                            .build())
                    .toList();
        }

        // ── 3. Build and send the MIME message with full TO & CC headers ─────
        req.setReplyToGmailThreadId(isReply ? mailboxThreadId : null);
        Message sentMessage = sendViaGmailApi(gmail, req, isReply, parentRfcMessageId, parentReferences);
        String gmailMessageId = sentMessage.getId();
        String sentGmailThreadId = sentMessage.getThreadId();

        // ── 4. Fetch sent message metadata (Message-ID header, snippet) ──────
        MessageMetadata meta = fetchMessageMetadata(gmail, gmailMessageId);

        // The Gmail push notification for this very message can arrive while we are still saving it. Take the same
        // per-conversation lock the ingestion uses, then check whether it already logged the message.
        List<String> sentRefs = ParsedEmail.splitReferences(parentReferences);
        String parentNorm = ParsedEmail.normalizeRfc(parentRfcMessageId);
        if (parentNorm != null && !sentRefs.contains(parentNorm)) sentRefs.add(parentNorm);
        String rfcNorm = ParsedEmail.normalizeRfc(meta.rfcMessageId());
        ingestionService.lockConversation(!sentRefs.isEmpty() ? sentRefs.get(0)
                : (rfcNorm != null ? rfcNorm : "gmail:" + gmailMessageId));
        Optional<EmailMessage> alreadyLogged = emailMessageRepository.findByGmailMessageId(gmailMessageId)
                .or(() -> rfcNorm != null ? emailMessageRepository.findFirstByRfcMessageId(rfcNorm) : Optional.empty());
        if (alreadyLogged.isPresent() && alreadyLogged.get().getActivity() != null) {
            EmailMessage logged = alreadyLogged.get();
            ingestionService.linkMailbox(logged, currentUser, gmailMessageId, sentGmailThreadId);
            ingestionService.registerThreadMailbox(logged.getThread(), currentUser, sentGmailThreadId);
            log.info("[GmailService] Sent message {} was already logged by the mailbox sync - reusing it", gmailMessageId);
            return SendEmailResponse.builder()
                    .gmailMessageId(gmailMessageId)
                    .activity(activityService.getById(logged.getActivity().getId(), currentUser))
                    .build();
        }

        if (!isReply) {
            canonicalThreadId = (sentGmailThreadId != null && !sentGmailThreadId.isBlank())
                    ? sentGmailThreadId
                    : gmailMessageId;

            // New thread: create email_thread + email_thread_associations
            emailThread = EmailThread.builder()
                    .gmailThreadId(canonicalThreadId)
                    .subject(req.getSubject())
                    .externalParticipantEmail(req.getTo())
                    .initiatedBy(currentUser)
                    .messageCount(0)
                    .build();
            emailThread = emailThreadRepository.save(emailThread);

            for (AssociationRef ref : req.getAssociations()) {
                emailThreadAssociationRepository.save(
                        EmailThreadAssociation.builder()
                                .thread(emailThread)
                                .objectType(ref.getObjectType().name())
                                .recordId(ref.getRecordId())
                                .build()
                );
            }
            log.info("[GmailService] New email thread created gmailThreadId={}", canonicalThreadId);
        } else {
            log.info("[GmailService] Reply sent in existing thread gmailThreadId={} by user={}",
                    canonicalThreadId, currentUser.getEmail());
        }

        String resolvedHtml = req.getRecordBodyHtml() != null && !req.getRecordBodyHtml().isBlank()
                ? req.getRecordBodyHtml() : req.getBodyHtml();
        if (resolvedHtml == null || resolvedHtml.isBlank()) {
            resolvedHtml = convertTextToHtml(req.getBody());
        }
        resolvedHtml = htmlSanitizerService.sanitize(resolvedHtml);

        String resolvedAttachmentMeta = meta.attachmentMetadata();
        if ((resolvedAttachmentMeta == null || resolvedAttachmentMeta.isBlank()) && req.getAttachments() != null && !req.getAttachments().isEmpty()) {
            resolvedAttachmentMeta = buildAttachmentMetadataFromRequest(req.getAttachments());
        }

        // ── 5. Create CRM EMAIL activity ──────────────────────────────────────
        ActivityCreateRequest createReq = ActivityCreateRequest.builder()
                .activityType(ActivityType.EMAIL)
                .subject(req.getSubject())
                .body(req.getBody())
                .bodyHtml(resolvedHtml)
                .attachmentMetadata(resolvedAttachmentMeta)
                .activityDate(LocalDateTime.now(ZoneOffset.UTC))
                .emailFrom(currentUser.getEmail() != null ? currentUser.getEmail() : "me")
                .emailTo(req.getTo())
                .emailCc(req.getCc())
                .emailBcc(req.getBcc())
                .gmailMessageId(gmailMessageId)
                .gmailThreadId(canonicalThreadId)
                .emailDirection("SENT")
                .associations(activityAssociations)
                .build();
        ActivityResponse activity = activityService.create(createReq, currentUser);
        activity.setBodyHtml(resolvedHtml);
        activity.setAttachmentMetadata(resolvedAttachmentMeta);

        // ── 6. Build RFC reply headers for email_message record ──────────────
        String inReplyTo = null;
        String referencesHeader = null;
        if (isReply && req.getReplyToGmailMessageId() != null) {
            EmailMessage parentMsg = emailMessageRepository
                    .findByGmailMessageId(req.getReplyToGmailMessageId())
                    .orElse(null);
            if (parentMsg != null) {
                inReplyTo = parentMsg.getRfcMessageId();
                List<String> refIds = emailMessageRepository
                        .findByGmailThreadIdOrderBySentAtAsc(canonicalThreadId)
                        .stream()
                        .map(EmailMessage::getRfcMessageId)
                        .filter(Objects::nonNull)
                        .toList();
                referencesHeader = String.join(" ", refIds);
            }
        }

        Activity activityEntity = activityRepository.findById(activity.getId())
                .orElseThrow(() -> new IllegalStateException("Activity not found: " + activity.getId()));
        if (req.getCampaignId() != null) {
            activityEntity.setCampaignId(req.getCampaignId());
            activityRepository.save(activityEntity);
        }

        // ── 7. Persist email_message (authoritative record) ───────────────────
        // Persist full bodyText, bodyHtml, BCC, attachments, and web source for sent messages.
        EmailMessage emailMessage = EmailMessage.builder()
                .thread(emailThread)
                .activity(activityEntity)
                .gmailMessageId(gmailMessageId)
                .gmailThreadId(canonicalThreadId)
                .rfcMessageId(rfcNorm)
                .inReplyTo(inReplyTo)
                .referencesHeader(referencesHeader)
                .direction("SENT")
                .fromAddress(currentUser.getEmail() != null ? currentUser.getEmail() : "me")
                .toAddresses(req.getTo())
                .ccAddresses(req.getCc())
                .bccAddresses(req.getBcc())
                .snippet(meta.snippet())
                .bodyText(req.getBody())
                .bodyHtml(resolvedHtml)
                .attachmentMetadata(resolvedAttachmentMeta)
                .sentAt(LocalDateTime.now(ZoneOffset.UTC))
                .webSource(WebSource.CRM)
                .messageState(MessageState.ACTIVE)
                .build();
        emailMessageRepository.saveAndFlush(emailMessage);
        ingestionService.linkMailbox(emailMessage, currentUser, gmailMessageId, sentGmailThreadId);
        ingestionService.registerThreadMailbox(emailThread, currentUser, sentGmailThreadId);


        // ── 7. Update thread counters ─────────────────────────────────────────
        emailThread.setMessageCount(emailThread.getMessageCount() + 1);
        emailThread.setLastMessageAt(LocalDateTime.now(ZoneOffset.UTC));
        emailThreadRepository.save(emailThread);

        // ── 8/9. Make sure the Gmail Watch is running (idempotent) ────────────
        if (watchEnabled && tokenService.hasServerConnection(currentUser)) {
            try {
                setupWatchInternal(currentUser, gmail);
            } catch (Exception ex) {
                // Watch setup failure must NOT fail the send
                log.warn("[GmailService] Gmail Watch setup failed (non-fatal): {}", ex.getMessage());
            }
        }

        // ── 10. Outbox event ──────────────────────────────────────────────────
        outboxService.appendEvent(
                CrmEventType.EMAIL_SENT, "ACTIVITY", activity.getId(),
                currentUser != null ? currentUser.getId() : null,
                Map.of("gmailMessageId", gmailMessageId,
                        "gmailThreadId", canonicalThreadId,
                        "activityId", activity.getId().toString(),
                        "emailTo", req.getTo() != null ? req.getTo() : "",
                        "subject", req.getSubject() != null ? req.getSubject() : ""));

        log.info("[GmailService] Email sent. gmailMessageId={} gmailThreadId={} activityId={}",
                gmailMessageId, canonicalThreadId, activity.getId());

        return SendEmailResponse.builder()
                .gmailMessageId(gmailMessageId)
                .activity(activity)
                .build();
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Gmail Watch management
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Sends an email from the user's Gmail without logging it in the CRM (no activity, thread or association).
     * Used for test sends of a campaign email, which belong to nobody's contact timeline.
     *
     * @return the Gmail message id
     */
    public String sendUnlogged(SendEmailRequest req, User user) {
        return sendUnloggedWithThread(req, user).messageId();
    }

    /** Gmail's ids for a message sent without being logged in the CRM. */
    public record UnloggedSend(String messageId, String threadId) {}

    /**
     * Like {@link #sendUnlogged}, and also returns the conversation id so a reply can be matched to the send. Used for
     * campaign emails to people who are not CRM contacts: there is no contact to hang an activity on. The Gmail watch
     * is kept running (as a logged send does) so the reply is noticed.
     */
    public UnloggedSend sendUnloggedWithThread(SendEmailRequest req, User user) {
        Gmail gmail = buildGmailClient(tokenService.resolveForRequest(user, null));
        Message sent = sendViaGmailApi(gmail, req, false, null, null);
        if (watchEnabled && tokenService.hasServerConnection(user)) {
            try {
                setupWatchInternal(user, gmail);
            } catch (Exception ex) {
                log.warn("[GmailService] Gmail Watch setup failed (non-fatal): {}", ex.getMessage());
            }
        }
        return new UnloggedSend(sent.getId(), sent.getThreadId());
    }

    /** True when Gmail push notifications are enabled for this deployment. */
    public boolean isWatchEnabled() {
        return watchEnabled;
    }

    /**
     * Sets up (or renews) Gmail Watch for the given user using the server-side connection.
     * Stores the returned expiry in gmail_watch_state. The history cursor of an existing watch is
     * preserved so mail that arrived while the connection was down is still picked up
     * (see {@link #catchUpHistory}).
     */
    /** Flags the user's Google connection as needing a reconnect (used by controllers that map a 401 to that status). */
    public void markReauthRequired(User user, String message) {
        tokenService.markIntegrationsReauthRequired(user, message);
    }

    public void setupWatch(User user) throws IOException {
        Gmail gmail = buildGmailClient(tokenService.getAccessToken(user));
        setupWatchInternal(user, gmail);
    }

    private void setupWatchInternal(User user, Gmail gmail) throws IOException {
        // Watch INBOX and SENT so emails sent directly from Gmail (not via CRM)
        // also trigger Pub/Sub push notifications and are auto-logged to CRM.
        WatchRequest watchRequest = new WatchRequest()
                .setTopicName(gmailWatchTopic)
                .setLabelIds(List.of("INBOX", "SENT"));

        WatchResponse watchResponse = gmail.users().watch("me", watchRequest).execute();

        // Expiry is epoch millis in the watch response
        long expiryMs = watchResponse.getExpiration();
        LocalDateTime expiry = LocalDateTime.ofInstant(
                Instant.ofEpochMilli(expiryMs), ZoneOffset.UTC);

        String historyId = watchResponse.getHistoryId().toString();
        String gmailEmail = gmail.users().getProfile("me").execute().getEmailAddress();

        GmailWatchState state = gmailWatchStateRepository
                .findByUserId(user.getId())
                .orElseGet(() -> GmailWatchState.builder().user(user).build());

        state.setGmailEmail(gmailEmail);
        // Keep the existing cursor: it marks the last mail we fully processed. Overwriting it with the
        // watch's "now" baseline would silently skip everything received while the connection was down.
        if (state.getHistoryId() == null || state.getHistoryId().isBlank()) {
            state.setHistoryId(historyId);
        }
        state.setWatchExpiry(expiry);
        state.setWatchActive(true);
        gmailWatchStateRepository.save(state);

        log.info("[GmailService] Gmail Watch set up for userId={} gmailEmail={} historyId={} expiry={} labels=[INBOX,SENT]",
                user.getId(), gmailEmail, historyId, expiry);
    }

    /** Stops the Gmail Watch for a user and marks it inactive. */
    public void stopWatch(User user) throws IOException {
        Gmail gmail = buildGmailClient(tokenService.getAccessToken(user));
        gmail.users().stop("me").execute();
        gmailWatchStateRepository.findByUserId(user.getId()).ifPresent(state -> {
            state.setWatchActive(false);
            gmailWatchStateRepository.save(state);
        });
        log.info("[GmailService] Gmail Watch stopped for userId={}", user.getId());
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Inbound processing — called by GmailWebhookController
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Processes a Gmail History API update triggered by a push notification.
     *
     * Algorithm:
     *  1. Look up GmailWatchState by gmailEmail
     *  2. Get a valid access token from the server-side Google connection (refreshed automatically)
     *  3. Call history.list(startHistoryId = stored_history_id) with nextPageToken loop
     *  4. Store the new historyId ONLY after every page was processed successfully
     *
     * The stored cursor is the last point we fully processed. It is never advanced when anything goes
     * wrong, so nothing is skipped: the next push, the reconnect catch-up or the daily reconciliation
     * resumes from the same point.
     *
     * Failure handling:
     *  - Google connection needs renewing  → recorded as REAUTH_REQUIRED, cursor kept, message acknowledged
     *    (retrying cannot help until the user reconnects; {@link #catchUpHistory} runs on reconnect).
     *  - Google temporarily unavailable / API error → exception → webhook returns 500 → Pub/Sub retries.
     *  - 404 (history too old) → thread-scoped full resync.
     */
    public void processHistoryUpdate(String gmailEmail, String notificationHistoryId) {
        GmailWatchState state = gmailWatchStateRepository.findByGmailEmail(gmailEmail)
                .orElse(null);
        if (state == null) {
            log.warn("[GmailService] Received push for unknown gmailEmail={} — ignoring", gmailEmail);
            return;
        }
        processHistoryForState(state);
    }

    /**
     * Processes everything that happened in the user's mailbox since the stored cursor.
     * Called after a (re)connect so mail received while the connection was down is not lost.
     */
    public void catchUpHistory(User user) {
        gmailWatchStateRepository.findByUserId(user.getId()).ifPresent(this::processHistoryForState);
    }

    private void processHistoryForState(GmailWatchState initialState) {
        UUID userId = initialState.getUser().getId();
        java.util.concurrent.locks.ReentrantLock lock = historyLocks.computeIfAbsent(userId, k -> new java.util.concurrent.locks.ReentrantLock());
        boolean locked;
        try {
            locked = lock.tryLock(60, java.util.concurrent.TimeUnit.SECONDS);
        } catch (InterruptedException e) {
            java.lang.Thread.currentThread().interrupt();
            throw new IllegalStateException("Interrupted while waiting to process the mailbox history", e);
        }
        if (!locked) {
            throw new IllegalStateException("History for userId=" + userId + " is still being processed; this push will be retried");
        }
        try {
            // Re-read after acquiring the lock: the run we waited for may already have advanced the cursor.
            GmailWatchState state = gmailWatchStateRepository.findById(initialState.getId()).orElse(initialState);
            // A full, detached User (no lazy proxy): this method runs without a transaction or session.
            User user = userRepository.findById(userId).orElseThrow(() -> new IllegalStateException("User not found: " + userId));
            processHistory(state, user);
        } finally {
            lock.unlock();
        }
    }

    private void processHistory(GmailWatchState state, User user) {
        String gmailEmail = state.getGmailEmail();

        String accessToken;
        try {
            accessToken = tokenService.getAccessToken(user);
        } catch (com.econz.crm.googleauth.GoogleReauthRequiredException e) {
            log.warn("[GmailService] Google connection needs renewing for userId={} gmailEmail={} — history cursor kept at {}",
                    user.getId(), gmailEmail, state.getHistoryId());
            emailSyncService.recordReauthRequired(user, e.getMessage());
            return; // ack: retrying cannot help; catch-up runs when the user reconnects
        }
        // GoogleTokenUnavailableException (temporary) intentionally propagates → 500 → Pub/Sub retry.

        Gmail gmail = buildGmailClient(accessToken);
        String lastProcessedHistoryId = state.getHistoryId();

        try {
            String finalHistoryId = fetchAndProcessHistory(gmail, lastProcessedHistoryId, user);
            // Only update cursor after full successful processing of all pages
            state.setHistoryId(finalHistoryId);
            gmailWatchStateRepository.save(state);
            emailSyncService.recordSyncSuccess(user, gmailEmail);
            log.info("[GmailService] History processed for gmailEmail={} newHistoryId={}",
                    gmailEmail, finalHistoryId);

        } catch (GoogleJsonResponseException e) {
            if (e.getStatusCode() == 404) {
                log.warn("[GmailService] historyId expired for gmailEmail={} — performing full resync", gmailEmail);
                performFullResync(state, gmail);
            } else if (e.getStatusCode() == 401) {
                // A freshly refreshed token was rejected: the grant was revoked or the scopes are gone.
                // The cursor is NOT advanced, so nothing is lost once the user reconnects.
                log.warn("[GmailService] Gmail API 401 for gmailEmail={} userId={} despite fresh token — marking REAUTH_REQUIRED",
                        gmailEmail, user.getId());
                tokenService.markIntegrationsReauthRequired(user,
                        "Google rejected the saved connection. Reconnect Google to resume email sync.");
            } else {
                throw new RuntimeException("Gmail History API error: " + e.getMessage(), e);
            }
        } catch (IOException e) {
            throw new RuntimeException("Gmail API IO error: " + e.getMessage(), e);
        }
    }

    /** Labels that never belong in the CRM: auto-saved drafts and spam. */
    private static final Set<String> SKIPPED_LABELS = Set.of("DRAFT", "SPAM");

    private static final List<String> HEADER_NAMES = List.of(
            "From", "To", "Cc", "Bcc", "Subject", "Message-ID", "Message-Id", "In-Reply-To", "References", "Date", "X-Econz-Contract");

    private static boolean hasSkippedLabel(List<String> labelIds) {
        if (labelIds == null) return false;
        for (String l : labelIds) {
            if (SKIPPED_LABELS.contains(l)) return true;
        }
        return false;
    }

    /**
     * Fetches all history pages from startHistoryId using nextPageToken pagination and hands every added message
     * to {@link #processMailboxMessage}; every deleted message to the deletion sync.
     *
     * Returns the historyId to store as the new cursor. Changes that fail are parked in the retry queue, never
     * dropped and never allowed to block the cursor.
     */
    private String fetchAndProcessHistory(Gmail gmail, String startHistoryId, User user)
            throws IOException {
        String pageToken = null;
        String latestHistoryId = startHistoryId;
        int failures = 0;
        Set<String> seen = new HashSet<>();

        do {
            Gmail.Users.History.List request = gmail.users().history().list("me")
                    .setStartHistoryId(new java.math.BigInteger(startHistoryId))
                    .setHistoryTypes(List.of("messageAdded", "messageDeleted"))
                    .setMaxResults(100L);
            if (pageToken != null) {
                request.setPageToken(pageToken);
            }

            ListHistoryResponse response = request.execute();

            if (response.getHistory() != null) {
                for (History history : response.getHistory()) {
                    if (history.getMessagesAdded() != null) {
                        for (HistoryMessageAdded added : history.getMessagesAdded()) {
                            com.google.api.services.gmail.model.Message m = added.getMessage();
                            if (m == null || m.getId() == null || !seen.add(m.getId())) continue;
                            if (hasSkippedLabel(m.getLabelIds())) continue;
                            if (!processMailboxMessage(gmail, user, m.getId())) {
                                failures++;
                                retryService.enqueue(user.getId(), EmailSyncRetry.ADDED, m.getId(), "processing failed (see logs)");
                            }
                        }
                    }
                    if (history.getMessagesDeleted() != null) {
                        for (HistoryMessageDeleted deleted : history.getMessagesDeleted()) {
                            String gmailMsgId = deleted.getMessage().getId();
                            try {
                                emailSyncService.syncMessageDeletion(gmailMsgId, user);
                            } catch (Exception ex) {
                                failures++;
                                log.error("[GmailService] Deletion sync failed for gmailMessageId={}: {}", gmailMsgId, ex.getMessage());
                                retryService.enqueue(user.getId(), EmailSyncRetry.DELETED, gmailMsgId, ex.getMessage());
                            }
                        }
                    }
                }
            }

            if (response.getHistoryId() != null) {
                latestHistoryId = response.getHistoryId().toString();
            }
            pageToken = response.getNextPageToken();

        } while (pageToken != null);

        if (failures > 0) {
            // The cursor still advances: failed changes are parked in the durable retry queue (EmailSyncRetryScheduler)
            // so one bad message can never freeze a user's whole sync, and nothing is dropped.
            log.warn("[GmailService] {} mailbox change(s) for userId={} were parked for retry", failures, user.getId());
        }
        return latestHistoryId;
    }

    /**
     * Fetches one message from the user's mailbox and logs it in the CRM if it is relevant (a known Contact is
     * involved, or it belongs to a tracked conversation). Headers are fetched first so unrelated mail is never
     * downloaded in full.
     *
     * @return false if the message could not be processed and must be retried; true otherwise
     */
    public boolean processMailboxMessage(Gmail gmail, User user, String gmailMessageId) {
        try {
            com.google.api.services.gmail.model.Message meta = gmail.users().messages()
                    .get("me", gmailMessageId)
                    .setFormat("METADATA")
                    .setMetadataHeaders(HEADER_NAMES)
                    .execute();
            if (hasSkippedLabel(meta.getLabelIds())) return true;

            ParsedEmail headers = parseMessage(meta, false);
            if (!ingestionService.isRelevant(user, headers)) {
                log.debug("[GmailService] Message {} is not related to any CRM Contact or thread - ignored", gmailMessageId);
                notifyUnrelated(headers);
                return true;
            }

            com.google.api.services.gmail.model.Message full = gmail.users().messages()
                    .get("me", gmailMessageId)
                    .setFormat("FULL")
                    .execute();
            hydrateInlineImages(gmail, full);
            ingestionService.ingest(user, parseMessage(full, true), List.of());
            return true;
        } catch (GoogleJsonResponseException e) {
            if (e.getStatusCode() == 404) {
                log.debug("[GmailService] Message {} no longer exists in Gmail - nothing to log", gmailMessageId);
                return true;
            }
            log.error("[GmailService] Gmail API error for gmailMessageId={} userId={}: {}", gmailMessageId, user.getId(), e.getMessage());
            return false;
        } catch (Exception e) {
            log.error("[GmailService] Failed to process gmailMessageId={} userId={}: {}", gmailMessageId, user.getId(), e.getMessage(), e);
            return false;
        }
    }

    /** Largest single inline image, and total inline image bytes per message, that are fetched and embedded. */
    private static final long INLINE_IMAGE_MAX_BYTES = 4L * 1024 * 1024;
    private static final long INLINE_IMAGES_TOTAL_BYTES = 8L * 1024 * 1024;

    /**
     * Gmail only includes the bytes of SMALL message parts in the message itself; a pasted screenshot or photo comes
     * as a separate attachment (attachmentId, no data). Without its bytes the email's {@code cid:} image can never be
     * shown and arrives in the CRM as an empty box. Fetch those images so they are embedded with the body.
     */
    private void hydrateInlineImages(Gmail gmail, com.google.api.services.gmail.model.Message msg) {
        if (msg == null || msg.getPayload() == null) return;
        hydrateInlineParts(gmail, msg.getId(), msg.getPayload(), new long[]{INLINE_IMAGES_TOTAL_BYTES});
    }

    private void hydrateInlineParts(Gmail gmail, String messageId, MessagePart part, long[] budget) {
        if (part == null) return;
        var body = part.getBody();
        if (body != null && body.getData() == null && body.getAttachmentId() != null
                && part.getMimeType() != null && part.getMimeType().toLowerCase().startsWith("image/")
                && hasContentId(part)) {
            long size = body.getSize() != null ? body.getSize() : 0;
            if (size > 0 && size <= INLINE_IMAGE_MAX_BYTES && size <= budget[0]) {
                try {
                    com.google.api.services.gmail.model.MessagePartBody fetched = gmail.users().messages().attachments()
                            .get("me", messageId, body.getAttachmentId()).execute();
                    if (fetched != null && fetched.getData() != null) {
                        body.setData(fetched.getData());
                        budget[0] -= size;
                    }
                } catch (Exception e) {
                    log.warn("[GmailService] Could not fetch an inline image for gmailMessageId={}: {}", messageId, e.getMessage());
                }
            }
        }
        if (part.getParts() != null) {
            for (MessagePart sub : part.getParts()) hydrateInlineParts(gmail, messageId, sub, budget);
        }
    }

    private static boolean hasContentId(MessagePart part) {
        if (part.getHeaders() == null) return false;
        for (var h : part.getHeaders()) {
            if ("Content-ID".equalsIgnoreCase(h.getName()) && h.getValue() != null && !h.getValue().isBlank()) return true;
        }
        return false;
    }

    private void notifyUnrelated(ParsedEmail headers) {
        if (unrelatedMailListeners == null || unrelatedMailListeners.isEmpty()) return;
        for (UnrelatedMailListener listener : unrelatedMailListeners) {
            try {
                listener.onUnrelatedMessage(headers.gmailThreadId(), headers.from());
            } catch (Exception e) {
                log.warn("[GmailService] An unrelated-mail listener failed: {}", e.getMessage());
            }
        }
    }

    /**
     * Converts a Gmail API message into the CRM's neutral {@link ParsedEmail}.
     *
     * @param full true when the message was fetched with format=FULL (bodies, attachments); false for headers only
     */
    ParsedEmail parseMessage(com.google.api.services.gmail.model.Message msg, boolean full) {
        Map<String, String> h = parseHeaders(msg.getPayload() != null ? msg.getPayload().getHeaders() : null);
        LocalDateTime sentAt = msg.getInternalDate() != null
                ? LocalDateTime.ofInstant(Instant.ofEpochMilli(msg.getInternalDate()), ZoneOffset.UTC)
                : null;

        String bodyHtml = null;
        String bodyText = null;
        String snippet = msg.getSnippet();
        String rawHeaders = null;
        String attachments = null;
        if (full && msg.getPayload() != null) {
            bodyHtml = extractAndSanitizeHtml(msg);
            bodyText = extractRawBodyText(msg);
            String clean = extractCleanBody(msg);
            if (clean != null && !clean.isBlank()) snippet = clean;
            rawHeaders = buildRawHeadersJson(h);
            attachments = buildAttachmentMetadataJson(msg.getPayload());
        }

        return new ParsedEmail(
                msg.getId(),
                msg.getThreadId(),
                ParsedEmail.normalizeRfc(h.get("Message-ID")),
                ParsedEmail.normalizeRfc(h.get("In-Reply-To")),
                ParsedEmail.splitReferences(h.get("References")),
                h.getOrDefault("From", ""),
                h.getOrDefault("To", ""),
                h.getOrDefault("Cc", ""),
                h.getOrDefault("Bcc", ""),
                h.getOrDefault("Subject", ""),
                sentAt,
                snippet,
                bodyText,
                bodyHtml,
                rawHeaders,
                attachments,
                msg.getLabelIds() != null ? msg.getLabelIds() : List.of(),
                h.containsKey("X-Econz-Contract"));
    }

    /** Outcome of importing a whole Gmail conversation into the CRM. */
    public record ThreadImportSummary(UUID crmThreadId, int created, int alreadyInCrm, int ignored) {}

    /**
     * Imports an entire Gmail conversation (every message, including ones that arrived before the Contact existed)
     * from the user's mailbox. Used when a Contact is created from an opened email: the conversation is logged on the
     * new Contact's page in full.
     *
     * @param forcedContacts Contacts the whole conversation must be linked to
     */
    public ThreadImportSummary importThread(User user, String gmailThreadId, List<Contact> forcedContacts) throws IOException {
        Gmail gmail = buildGmailClient(tokenService.getAccessToken(user));
        com.google.api.services.gmail.model.Thread thread;
        try {
            thread = gmail.users().threads().get("me", gmailThreadId).setFormat("FULL").execute();
        } catch (GoogleJsonResponseException e) {
            if (e.getStatusCode() == 401) {
                // A freshly issued token was rejected: the grant was revoked (for example after a Google password
                // change). Flag the connection so the CRM and extension ask the user to reconnect, not "try again".
                log.warn("[GmailService] Gmail API 401 importing thread for userId={} - marking REAUTH_REQUIRED", user.getId());
                tokenService.markIntegrationsReauthRequired(user,
                        "Google rejected the saved connection. Reconnect Google to resume email sync.");
                throw new com.econz.crm.googleauth.GoogleReauthRequiredException(
                        "Google rejected the saved connection. Reconnect Google to import this conversation.");
            }
            throw e;
        }

        UUID crmThreadId = null;
        int created = 0, existing = 0, ignored = 0;
        if (thread != null && thread.getMessages() != null) {
            for (com.google.api.services.gmail.model.Message m : thread.getMessages()) {
                if (hasSkippedLabel(m.getLabelIds())) continue;
                hydrateInlineImages(gmail, m);
                EmailIngestionService.Result r = ingestionService.ingest(user, parseMessage(m, true), forcedContacts);
                if (r.threadId() != null) crmThreadId = r.threadId();
                switch (r.outcome()) {
                    case CREATED, REACTIVATED -> created++;
                    case IGNORED_NO_CONTACT, IGNORED_CONTRACT_MAIL -> ignored++;
                    default -> existing++;
                }
            }
        }
        log.info("[GmailService] Imported Gmail thread {} for userId={}: created={} existing={} ignored={}",
                gmailThreadId, user.getId(), created, existing, ignored);
        return new ThreadImportSummary(crmThreadId, created, existing, ignored);
    }

    /**
     * Recovery after the stored historyId expired (404) - the service was down for longer than Gmail keeps history.
     *
     *  1. The cursor is reset to "now".
     *  2. Every conversation this mailbox already tracks is reconciled.
     *  3. Recent mail (last 14 days, bounded) is scanned so new conversations with known Contacts are not missed.
     */
    public void performFullResync(GmailWatchState state, Gmail gmail) {
        try {
            Profile profile = gmail.users().getProfile("me").execute();
            String newHistoryId = profile.getHistoryId().toString();
            state.setHistoryId(newHistoryId);
            gmailWatchStateRepository.save(state);
            User user = userRepository.findById(state.getUser().getId())
                    .orElseThrow(() -> new IllegalStateException("User not found: " + state.getUser().getId()));
            log.info("[GmailService] Full resync started for userId={} newHistoryId={}", user.getId(), newHistoryId);

            Set<UUID> threadIds = new LinkedHashSet<>();
            for (EmailThreadMailbox ref : threadMailboxRepository.findByUserId(user.getId())) {
                threadIds.add(ref.getThread().getId());
            }
            for (UUID threadId : threadIds) {
                emailThreadRepository.findById(threadId).ifPresent(t -> reconcileThread(t, gmail, user));
            }

            int scanned = 0;
            String pageToken = null;
            do {
                ListMessagesResponse page = gmail.users().messages().list("me")
                        .setQ("newer_than:14d -in:drafts -in:spam -in:trash")
                        .setMaxResults(100L)
                        .setPageToken(pageToken)
                        .execute();
                if (page.getMessages() != null) {
                    for (com.google.api.services.gmail.model.Message m : page.getMessages()) {
                        processMailboxMessage(gmail, user, m.getId());
                        scanned++;
                    }
                }
                pageToken = page.getNextPageToken();
            } while (pageToken != null && scanned < 300);

            log.info("[GmailService] Full resync complete for userId={} threads={} recentScanned={}",
                    user.getId(), threadIds.size(), scanned);

        } catch (IOException e) {
            throw new RuntimeException("Full resync failed for userId=" + state.getUser().getId(), e);
        }
    }

    /**
     * Reconciles one tracked CRM conversation against the user's own mailbox:
     *  - messages in the user's Gmail thread that are not logged yet are logged,
     *  - messages the user deleted in Gmail are removed from this mailbox's references (and from the CRM only if no
     *    other mailbox still has them).
     *
     * Only the mailbox of {@code user} is ever consulted. A conversation that is not in this user's mailbox is left
     * untouched (another user's mailbox is the authority for their own copy).
     */
    public void reconcileThread(EmailThread emailThread, Gmail gmail, User user) {
        List<EmailThreadMailbox> refs = threadMailboxRepository.findByThreadIdAndUserId(emailThread.getId(), user.getId());
        if (refs.isEmpty()) {
            log.debug("[GmailService] Thread {} is not in the mailbox of userId={} - not reconciled", emailThread.getId(), user.getId());
            return;
        }

        for (EmailThreadMailbox ref : refs) {
            try {
                com.google.api.services.gmail.model.Thread gmailThread = gmail.users().threads()
                        .get("me", ref.getGmailThreadId())
                        .setFormat("METADATA")
                        .setMetadataHeaders(HEADER_NAMES)
                        .execute();
                if (gmailThread != null && gmailThread.getMessages() != null) {
                    for (com.google.api.services.gmail.model.Message msg : gmailThread.getMessages()) {
                        if (hasSkippedLabel(msg.getLabelIds())) continue;
                        if (messageMailboxRepository.findByUserIdAndGmailMessageId(user.getId(), msg.getId()).isEmpty()) {
                            log.info("[GmailService] Reconciliation: found unlogged gmailMessageId={} in thread={}", msg.getId(), ref.getGmailThreadId());
                            processMailboxMessage(gmail, user, msg.getId());
                        }
                    }
                }
            } catch (GoogleJsonResponseException e) {
                if (e.getStatusCode() != 404) {
                    log.error("[GmailService] Failed to reconcile gmailThreadId={}: {}", ref.getGmailThreadId(), e.getMessage());
                    return;
                }
                // 404: the user's Gmail thread is gone - the deletion pass below removes this mailbox's references.
            } catch (IOException e) {
                log.error("[GmailService] Failed to reconcile gmailThreadId={}: {}", ref.getGmailThreadId(), e.getMessage());
                return;
            }
        }

        emailSyncService.reconcileThreadWithGmail(emailThread, gmail, user);
    }


    // ─────────────────────────────────────────────────────────────────────────
    // OAuth token helpers
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Remembers a browser-supplied access token for users who have not completed the server-side
     * Google connection. Has no effect for connected users.
     */
    public void upsertOAuthToken(User user, String accessToken) {
        tokenService.rememberClientToken(user, accessToken);
    }

    /**
     * Resolves a valid access token for a user (refreshing it when needed).
     * Returns null if the user has no usable Google connection (callers must then skip the user).
     */
    public String resolveAccessToken(User user) {
        return tokenService.findAccessToken(user).orElse(null);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Private helpers
    // ─────────────────────────────────────────────────────────────────────────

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

    private Message sendViaGmailApi(Gmail gmail, SendEmailRequest req, boolean isReply,
                                     String parentRfcMessageId, String parentReferences) {
        try {
            MimeMessage mime = buildMimeMessage(req, isReply, parentRfcMessageId, parentReferences);
            ByteArrayOutputStream buffer = new ByteArrayOutputStream();
            mime.writeTo(buffer);
            String encodedEmail = Base64.getUrlEncoder().encodeToString(buffer.toByteArray());

            Message message = new Message();
            message.setRaw(encodedEmail);
            // CRITICAL: set threadId if available and is a 16-hex Gmail API ID
            String threadIdToSend = normalizeGmailId(req.getReplyToGmailThreadId());
            if (isReply && threadIdToSend != null && isHexId(threadIdToSend)) {
                message.setThreadId(threadIdToSend);
            }

            log.debug("[GmailService] Sending MIME: isReply={} parentRfcMessageId={} threadId={}",
                    isReply, parentRfcMessageId, message.getThreadId());

            try {
                return gmail.users().messages().send("me", message).execute();
            } catch (GoogleJsonResponseException e) {
                // When threadId is invalid (400) or not found in sender's mailbox (404),
                // retry without setting threadId on the Message object; Gmail automatically threads
                // based on RFC In-Reply-To and References headers in the MIME message.
                if (message.getThreadId() != null) {
                    log.info("[GmailService] Send failed with threadId={} (code={}: {}). Retrying send without threadId relying on RFC headers",
                            message.getThreadId(), e.getStatusCode(), e.getMessage());
                    Message retryMsg = new Message();
                    retryMsg.setRaw(encodedEmail);
                    return gmail.users().messages().send("me", retryMsg).execute();
                }
                throw e;
            }
        } catch (MessagingException | IOException e) {
            throw new RuntimeException("Failed to send email via Gmail API: " + e.getMessage(), e);
        }
    }

    private record ResolvedGmailThread(String canonicalThreadId, String lastGmailMessageId, String lastRfcMessageId, String referencesHeader) {}

    private ResolvedGmailThread resolveGmailThreadAndRfc(Gmail gmail, String threadIdOrHash, String knownMsgId, String recipientEmail, String subject) {
        try {
            String cleanThreadId = normalizeGmailId(threadIdOrHash);
            com.google.api.services.gmail.model.Thread thread = null;
            if (cleanThreadId != null && isHexId(cleanThreadId)) {
                try {
                    thread = gmail.users().threads().get("me", cleanThreadId).setFormat("METADATA")
                            .setMetadataHeaders(List.of("Message-ID", "Message-Id", "References", "Subject", "From", "To"))
                            .execute();
                } catch (Exception ignored) {}
            }

            // Direct message fetch fallback
            String cleanMsgId = normalizeGmailId(knownMsgId);
            if ((thread == null || thread.getMessages() == null || thread.getMessages().isEmpty())
                    && cleanMsgId != null && isHexId(cleanMsgId)) {
                try {
                    Message m = gmail.users().messages().get("me", cleanMsgId).setFormat("METADATA")
                            .setMetadataHeaders(List.of("Message-ID", "Message-Id", "References", "Subject", "From", "To"))
                            .execute();
                    if (m != null && m.getThreadId() != null) {
                        cleanThreadId = m.getThreadId();
                        thread = gmail.users().threads().get("me", cleanThreadId).setFormat("METADATA")
                                .setMetadataHeaders(List.of("Message-ID", "Message-Id", "References", "Subject", "From", "To"))
                                .execute();
                    }
                } catch (Exception ignored) {}
            }

            // Search query fallback: search by participant email
            if (thread == null || thread.getMessages() == null || thread.getMessages().isEmpty()) {
                String pure = extractPureEmail(recipientEmail);
                if (pure != null && !pure.isBlank()) {
                    String query = "from:" + pure + " OR to:" + pure;
                    var listRes = gmail.users().threads().list("me").setQ(query).setMaxResults(10L).execute();
                    if (listRes.getThreads() != null && !listRes.getThreads().isEmpty()) {
                        String cleanTargetSubject = subject != null ? subject.replaceAll("(?i)^re:\\s*", "").replaceAll("[^a-zA-Z0-9]", "").toLowerCase().trim() : "";
                        for (var tSummary : listRes.getThreads()) {
                            try {
                                var candidate = gmail.users().threads().get("me", tSummary.getId()).setFormat("METADATA")
                                        .setMetadataHeaders(List.of("Message-ID", "Message-Id", "References", "Subject", "From", "To"))
                                        .execute();
                                if (candidate != null && candidate.getMessages() != null && !candidate.getMessages().isEmpty()) {
                                    if (cleanTargetSubject.isEmpty()) {
                                        thread = candidate;
                                        break;
                                    }
                                    for (Message msg : candidate.getMessages()) {
                                        Map<String, String> hdrs = parseHeaders(msg.getPayload() != null ? msg.getPayload().getHeaders() : null);
                                        String candSubj = hdrs.get("subject");
                                        String cleanCand = candSubj != null ? candSubj.replaceAll("(?i)^re:\\s*", "").replaceAll("[^a-zA-Z0-9]", "").toLowerCase().trim() : "";
                                        if (cleanCand.equals(cleanTargetSubject) || cleanCand.contains(cleanTargetSubject) || cleanTargetSubject.contains(cleanCand)) {
                                            thread = candidate;
                                            break;
                                        }
                                    }
                                    if (thread != null) break;
                                }
                            } catch (Exception ignored) {}
                        }
                        if (thread == null && !listRes.getThreads().isEmpty()) {
                            // Default to the most recent thread with this contact
                            thread = gmail.users().threads().get("me", listRes.getThreads().get(0).getId()).setFormat("METADATA")
                                    .setMetadataHeaders(List.of("Message-ID", "Message-Id", "References", "Subject", "From", "To"))
                                    .execute();
                        }
                    }
                }
            }

            if (thread != null && thread.getMessages() != null && !thread.getMessages().isEmpty()) {
                String realThreadId = thread.getId();
                List<Message> msgs = thread.getMessages();
                Message lastMsg = msgs.get(msgs.size() - 1);
                String lastMsgId = lastMsg.getId();

                List<String> rfcIds = new ArrayList<>();
                String lastRfcId = null;
                for (Message m : msgs) {
                    Map<String, String> hdrs = parseHeaders(m.getPayload() != null ? m.getPayload().getHeaders() : null);
                    String rfc = hdrs.get("message-id");
                    if (rfc != null && !rfc.isBlank()) {
                        String formatted = formatRfcId(rfc);
                        if (formatted != null && !rfcIds.contains(formatted)) {
                            rfcIds.add(formatted);
                        }
                        lastRfcId = formatted;
                    }
                }

                String refs = rfcIds.isEmpty() ? null : String.join(" ", rfcIds);
                return new ResolvedGmailThread(realThreadId, lastMsgId, lastRfcId, refs);
            }
        } catch (Exception ex) {
            log.warn("[GmailService] Could not resolve thread/RFC from Gmail API: {}", ex.getMessage());
        }
        return null;
    }

    public static String formatRfcId(String id) {
        if (id == null || id.isBlank()) return null;
        String clean = id.trim();
        if (!clean.startsWith("<")) clean = "<" + clean;
        if (!clean.endsWith(">")) clean = clean + ">";
        return clean;
    }

    public static String normalizeGmailId(String id) {
        if (id == null) return null;
        String s = id.trim();
        if (s.startsWith("thread-f:") || s.startsWith("thread-a:")) {
            try {
                return Long.toHexString(Long.parseUnsignedLong(s.substring(s.indexOf(':') + 1)));
            } catch (Exception e) {
                return s;
            }
        }
        if (s.startsWith("#msg-f:") || s.startsWith("#msg-a:")) {
            try {
                return Long.toHexString(Long.parseUnsignedLong(s.substring(s.indexOf(':') + 1)));
            } catch (Exception e) {
                return s;
            }
        }
        return s;
    }

    public static boolean isHexId(String s) {
        return s != null && s.matches("^[0-9a-fA-F]{16}$");
    }

    private MimeMessage buildMimeMessage(SendEmailRequest req, boolean isReply,
                                          String parentRfcMessageId, String parentReferences)
            throws MessagingException {
        Properties props = new Properties();
        Session session = Session.getDefaultInstance(props, null);
        MimeMessage email = new MimeMessage(session);

        email.setFrom(new InternetAddress("me"));

        if (req.getTo() != null && !req.getTo().isBlank()) {
            Address[] toAddrs = parseAddresses(req.getTo());
            if (toAddrs.length > 0) {
                email.addRecipients(jakarta.mail.Message.RecipientType.TO, toAddrs);
            }
        }

        if (req.getCc() != null && !req.getCc().isBlank()) {
            Address[] ccAddrs = parseAddresses(req.getCc());
            if (ccAddrs.length > 0) {
                email.addRecipients(jakarta.mail.Message.RecipientType.CC, ccAddrs);
            }
        }
        if (req.getBcc() != null && !req.getBcc().isBlank()) {
            Address[] bccAddrs = parseAddresses(req.getBcc());
            if (bccAddrs.length > 0) {
                email.addRecipients(jakarta.mail.Message.RecipientType.BCC, bccAddrs);
            }
        }

        email.setSubject(req.getSubject(), "UTF-8");
        if (req.getExtraHeaders() != null) {
            for (Map.Entry<String, String> h : req.getExtraHeaders().entrySet()) {
                email.setHeader(h.getKey(), h.getValue());
            }
        }

        String htmlBody = req.getBodyHtml();
        if (htmlBody == null || htmlBody.isBlank()) {
            htmlBody = convertTextToHtml(req.getBody());
        }
        if (!req.isPreformattedHtml()) htmlBody = htmlSanitizerService.sanitize(htmlBody);

        // Wrap the sanitized fragment in a full HTML document with a CSS reset.
        // Sending a bare fragment causes Gmail, Outlook, and Apple Mail to apply
        // their own default margins/padding/line-height, which makes the signature
        // look different from one natively composed in Gmail. The reset below gives
        // every client the same baseline so the signature renders consistently.
        String fullHtmlDoc = req.isPreformattedHtml() ? htmlBody : "<!DOCTYPE html>" +
                "<html><head>" +
                "<meta charset=\"UTF-8\">" +
                "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">" +
                "<style>" +
                "body{margin:0;padding:0;font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#000;line-height:1.4;}" +
                "p{margin:0 0 8px 0;padding:0;}" +
                ".crm-signature p, .crm-signature td p{margin:0 0 2px 0;padding:0;line-height:1.35;}" +
                ".crm-signature{margin-top:14px;margin-bottom:0;padding:0;}" +
                // No global img/table rules: they re-laid-out pasted signatures (icons in a row were stacked, table
                // spacing changed). Whatever the user pasted is sent as they wrote it.
                "</style>" +
                "</head><body>" +
                htmlBody +
                "</body></html>";

        // Pasted images arrive as data: URLs, which Gmail and Outlook do not show. Send them the way Gmail does:
        // as inline parts the HTML points at with cid: (multipart/related).
        InlineImages inline = InlineImages.extract(fullHtmlDoc);
        fullHtmlDoc = inline.html();

        try {
            jakarta.mail.internet.MimeMultipart altMultipart = new jakarta.mail.internet.MimeMultipart("alternative");

            // 1. Plain text version
            jakarta.mail.internet.MimeBodyPart textPart = new jakarta.mail.internet.MimeBodyPart();
            textPart.setText(req.getBody() != null ? req.getBody() : "", "UTF-8", "plain");
            altMultipart.addBodyPart(textPart);

            // 2. Rich HTML version — use the fully-wrapped document for consistent rendering
            jakarta.mail.internet.MimeBodyPart htmlPart = new jakarta.mail.internet.MimeBodyPart();
            htmlPart.setContent(fullHtmlDoc, "text/html; charset=UTF-8");
            if (inline.images().isEmpty()) {
                altMultipart.addBodyPart(htmlPart);
            } else {
                jakarta.mail.internet.MimeMultipart related = new jakarta.mail.internet.MimeMultipart("related");
                related.addBodyPart(htmlPart);
                for (InlineImages.Image img : inline.images()) {
                    jakarta.mail.internet.MimeBodyPart imgPart = new jakarta.mail.internet.MimeBodyPart();
                    jakarta.mail.util.ByteArrayDataSource ds = new jakarta.mail.util.ByteArrayDataSource(img.bytes(), img.contentType());
                    imgPart.setDataHandler(new jakarta.activation.DataHandler(ds));
                    imgPart.setHeader("Content-ID", "<" + img.cid() + ">");
                    imgPart.setDisposition(jakarta.mail.Part.INLINE);
                    imgPart.setFileName(img.fileName());
                    related.addBodyPart(imgPart);
                }
                jakarta.mail.internet.MimeBodyPart relatedWrapper = new jakarta.mail.internet.MimeBodyPart();
                relatedWrapper.setContent(related);
                altMultipart.addBodyPart(relatedWrapper);
            }

            if (req.getAttachments() != null && !req.getAttachments().isEmpty()) {
                jakarta.mail.internet.MimeMultipart mixedMultipart = new jakarta.mail.internet.MimeMultipart("mixed");

                jakarta.mail.internet.MimeBodyPart bodyWrapperPart = new jakarta.mail.internet.MimeBodyPart();
                bodyWrapperPart.setContent(altMultipart);
                mixedMultipart.addBodyPart(bodyWrapperPart);

                for (com.econz.crm.communication.dto.EmailAttachmentDto att : req.getAttachments()) {
                    if (att == null || att.getDataBase64() == null || att.getDataBase64().isBlank()) {
                        continue;
                    }
                    try {
                        jakarta.mail.internet.MimeBodyPart attachPart = new jakarta.mail.internet.MimeBodyPart();
                        String rawB64 = att.getDataBase64();
                        if (rawB64.contains(",")) {
                            rawB64 = rawB64.substring(rawB64.indexOf(",") + 1);
                        }
                        String cleanB64 = rawB64.replaceAll("\\s+", "");
                        byte[] bytes;
                        try {
                            bytes = Base64.getDecoder().decode(cleanB64);
                        } catch (IllegalArgumentException ex1) {
                            try {
                                bytes = Base64.getUrlDecoder().decode(cleanB64);
                            } catch (IllegalArgumentException ex2) {
                                bytes = Base64.getMimeDecoder().decode(cleanB64);
                            }
                        }

                        String contentType = att.getContentType() != null && !att.getContentType().isBlank()
                                ? att.getContentType()
                                : "application/octet-stream";
                        String filename = att.getFilename() != null && !att.getFilename().isBlank() ? att.getFilename() : "attachment";

                        jakarta.mail.util.ByteArrayDataSource ds = new jakarta.mail.util.ByteArrayDataSource(bytes, contentType);
                        ds.setName(filename);
                        attachPart.setDataHandler(new jakarta.activation.DataHandler(ds));
                        String encodedFilename = jakarta.mail.internet.MimeUtility.encodeText(filename);
                        attachPart.setFileName(encodedFilename);
                        attachPart.setHeader("Content-Type", contentType + "; name=\"" + encodedFilename + "\"");
                        attachPart.setHeader("Content-Transfer-Encoding", "base64");
                        attachPart.setDisposition(jakarta.mail.Part.ATTACHMENT);
                        mixedMultipart.addBodyPart(attachPart);
                        log.info("[GmailService] Successfully attached file: name={} size={} contentType={}", filename, bytes.length, contentType);
                    } catch (Exception ex) {
                        // Never send without a file the user attached: they would believe it went out.
                        log.warn("[GmailService] Failed to attach file {}: {}", att.getFilename(), ex.getMessage(), ex);
                        throw new AttachmentProblem('"' + att.getFilename() + "\" could not be attached, so the email was not sent. "
                                + "Remove the file and attach it again.");
                    }
                }

                email.setContent(mixedMultipart);
            } else {
                email.setContent(altMultipart);
            }
        } catch (AttachmentProblem e) {
            throw new IllegalArgumentException(e.getMessage());
        } catch (Exception e) {
            log.warn("[GmailService] Failed to build multipart HTML message, falling back to plain text: {}", e.getMessage());
            email.setText(req.getBody() != null ? req.getBody() : "", "UTF-8");
        }

        // ── Threading headers — REQUIRED for Gmail & other clients to place reply in correct thread ──
        if (isReply && parentRfcMessageId != null && !parentRfcMessageId.isBlank()) {
            String inReplyTo = formatRfcId(parentRfcMessageId);
            email.setHeader("In-Reply-To", inReplyTo);
            // References = parent's References chain + parent's Message-ID
            String references = parentReferences;
            if (references == null || references.isBlank()) {
                references = inReplyTo;
            } else if (!references.contains(inReplyTo)) {
                references = references + " " + inReplyTo;
            }
            email.setHeader("References", references);
            log.info("[GmailService] Setting RFC Threading Headers: In-Reply-To={} References={}", inReplyTo, references);
        }

        return email;
    }

    /**
     * Converts plain text body into rich HTML body, formatting @mentions, +mentions,
     * markdown bold/italics, and URLs while preserving newlines.
     */
    public static String convertTextToHtml(String raw) {
        if (raw == null || raw.isBlank()) return "";
        if (raw.trim().startsWith("<html") || raw.trim().startsWith("<div") || raw.trim().startsWith("<p")) {
            return raw; // Already HTML formatted
        }

        // 1. Escape basic HTML chars
        String escaped = raw
                .replace("&", "&amp;")
                .replace("<", "&lt;")
                .replace(">", "&gt;");

        // 2. Format @mentions with emails: @Name <email>
        escaped = escaped.replaceAll("(?i)@([a-zA-Z0-9 ._\\-]+)&lt;([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,})&gt;",
                "<a href=\"mailto:$2\" style=\"color: #2563eb; font-weight: 600; text-decoration: none; background: #eff6ff; padding: 2px 6px; border-radius: 4px;\">@$1</a>");

        // Format +Name with emails: +Name <email>
        escaped = escaped.replaceAll("(?i)\\+([a-zA-Z0-9 ._\\-]+)&lt;([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,})&gt;",
                "<a href=\"mailto:$2\" style=\"color: #16a34a; font-weight: 600; text-decoration: none; background: #f0fdf4; padding: 2px 6px; border-radius: 4px;\">+$1</a>");

        // Format @email@domain.com
        escaped = escaped.replaceAll("(?i)@([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,})",
                "<a href=\"mailto:$1\" style=\"color: #2563eb; font-weight: 600; text-decoration: none; background: #eff6ff; padding: 2px 6px; border-radius: 4px;\">@$1</a>");

        // Format +email@domain.com
        escaped = escaped.replaceAll("(?i)\\+([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,})",
                "<a href=\"mailto:$1\" style=\"color: #16a34a; font-weight: 600; text-decoration: none; background: #f0fdf4; padding: 2px 6px; border-radius: 4px;\">+$1</a>");

        // 3. Format markdown bold **text** -> <strong>text</strong>
        escaped = escaped.replaceAll("\\*\\*(.*?)\\*\\*", "<strong>$1</strong>");

        // 4. Format markdown italic *text* -> <em>text</em>
        escaped = escaped.replaceAll("(?<!\\*)\\*(?!\\*)(.*?)(?<!\\*)\\*(?!\\*)", "<em>$1</em>");

        // 5. Format markdown underline __text__ -> <u>text</u>
        escaped = escaped.replaceAll("__(.*?)__", "<u>$1</u>");

        // 6. Convert newlines to <br/>
        escaped = escaped.replace("\r\n", "<br/>").replace("\n", "<br/>");

        return "<div style=\"font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; font-size: 14px; line-height: 1.5; color: #1f2937;\">"
                + escaped + "</div>";
    }

    private Address[] parseAddresses(String rawList) throws MessagingException {
        if (rawList == null || rawList.isBlank()) return new Address[0];
        List<Address> list = new ArrayList<>();
        for (String part : rawList.split(",")) {
            String clean = extractPureEmail(part);
            if (clean != null && !clean.isBlank()) {
                list.add(new InternetAddress(clean));
            }
        }
        return list.toArray(new Address[0]);
    }

    private String buildAttachmentMetadataFromRequest(List<com.econz.crm.communication.dto.EmailAttachmentDto> attachments) {
        if (attachments == null || attachments.isEmpty()) return null;
        StringBuilder sb = new StringBuilder("[");
        for (int i = 0; i < attachments.size(); i++) {
            if (i > 0) sb.append(",");
            var a = attachments.get(i);
            String filename = a.getFilename() != null ? a.getFilename() : "attachment";
            String mime = a.getContentType() != null ? a.getContentType() : "application/octet-stream";
            long size = a.getSize() != null ? a.getSize() : 0;
            String id = "att-" + i + "-" + UUID.randomUUID().toString().substring(0, 8);
            sb.append("{")
                    .append("\"id\":\"").append(jsonEscape(id)).append("\",")
                    .append("\"name\":\"").append(jsonEscape(filename)).append("\",")
                    .append("\"mimeType\":\"").append(jsonEscape(mime)).append("\",")
                    .append("\"size\":").append(size)
                    .append("}");
        }
        sb.append("]");
        return sb.toString();
    }

    /**
     * Fetches key metadata of the just-sent message from Gmail API:
     * the RFC2822 Message-ID header, the Gmail snippet, and attachment metadata.
     */
    private MessageMetadata fetchMessageMetadata(Gmail gmail, String messageId) {
        try {
            Message msg = gmail.users().messages()
                    .get("me", messageId)
                    .setFormat("FULL")
                    .execute();
            Map<String, String> headers = parseHeaders(
                    msg.getPayload() != null ? msg.getPayload().getHeaders() : null);
            String rfcId = headers.get("message-id"); // map is case-insensitive
            String attachmentMetaJson = buildAttachmentMetadataJson(msg.getPayload());
            log.debug("[GmailService] fetchMessageMetadata messageId={} rfcMessageId={} snippet={} attachments={}",
                    messageId, rfcId, msg.getSnippet() != null
                            ? msg.getSnippet().substring(0, Math.min(40, msg.getSnippet().length()))
                            : null, attachmentMetaJson);
            return new MessageMetadata(rfcId, msg.getSnippet(), attachmentMetaJson);
        } catch (IOException e) {
            log.warn("[GmailService] Could not fetch metadata for messageId={}: {}", messageId, e.getMessage());
            return new MessageMetadata(null, null, null);
        }
    }

    /**
     * Parses Gmail message headers into a case-insensitive map.
     *
     * RFC 2822 specifies that header field names are case-insensitive.
     * Gmail API may return headers like "Message-Id" or "Message-ID" depending
     * on the message source. Using a case-insensitive TreeMap ensures lookups
     * always work regardless of casing.
     */
    private Map<String, String> parseHeaders(List<MessagePartHeader> rawHeaders) {
        if (rawHeaders == null) return Collections.emptyMap();
        // TreeMap with CASE_INSENSITIVE_ORDER ensures header lookups work regardless
        // of whether Gmail returns "Message-ID", "Message-Id", "message-id", etc.
        Map<String, String> result = new java.util.TreeMap<>(String.CASE_INSENSITIVE_ORDER);
        rawHeaders.forEach(h -> result.putIfAbsent(h.getName(), h.getValue()));
        return result;
    }

    private List<AssociationRef> buildAssociationRefsFromThread(EmailThread emailThread) {
        return emailThreadAssociationRepository.findByThread(emailThread)
                .stream()
                .map(assoc -> AssociationRef.builder()
                        .objectType(ObjectType.valueOf(assoc.getObjectType()))
                        .recordId(assoc.getRecordId())
                        .associationType("ACTIVITY_TO_" + assoc.getObjectType())
                        .build())
                .toList();
    }

    /** Lightweight record for parsed message metadata. */
    private record MessageMetadata(String rfcMessageId, String snippet, String attachmentMetadata) {}

    /** An attached file that could not be put into the message; the send stops with this reason. */
    private static final class AttachmentProblem extends RuntimeException {
        AttachmentProblem(String message) { super(message); }
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Inbound Body Extraction & Smart Signature Stripping
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * V3.1 §12.2 — Builds a compact JSON object from the parsed header map.
     * Example: {"Subject":"Hello","From":"alice@example.com","Message-ID":"<abc@mail.gmail.com>"}
     */
    private static String buildRawHeadersJson(Map<String, String> headers) {
        if (headers == null || headers.isEmpty()) return null;
        // Retain a curated subset of headers for protocol fidelity
        String[] keep = {"Subject", "From", "To", "Cc", "Bcc", "Date", "Message-ID",
                "In-Reply-To", "References", "Content-Type", "MIME-Version"};
        StringBuilder sb = new StringBuilder("{");
        boolean first = true;
        for (String key : keep) {
            String val = headers.get(key); // case-insensitive TreeMap lookup
            if (val != null) {
                if (!first) sb.append(",");
                sb.append("\"").append(jsonEscape(key)).append("\":\"").append(jsonEscape(val)).append("\"");
                first = false;
            }
        }
        sb.append("}");
        return sb.length() > 2 ? sb.toString() : null;
    }

    /**
     * V3.1 §6.3 — Recursively collects Gmail attachment descriptors from MIME parts.
     * Returns a JSON array string of {id, name, mimeType, size} objects.
     * No binary blobs are stored; clients download via Gmail API using the attachment IDs.
     */
    private static String buildAttachmentMetadataJson(MessagePart part) {
        List<Map<String, Object>> attachments = new ArrayList<>();
        collectAttachments(part, attachments);
        if (attachments.isEmpty()) return null;
        StringBuilder sb = new StringBuilder("[");
        for (int i = 0; i < attachments.size(); i++) {
            if (i > 0) sb.append(",");
            Map<String, Object> a = attachments.get(i);
            sb.append("{")
                    .append("\"id\":\"").append(jsonEscape((String) a.get("id"))).append("\",")
                    .append("\"name\":\"").append(jsonEscape((String) a.get("name"))).append("\",")
                    .append("\"mimeType\":\"").append(jsonEscape((String) a.get("mimeType"))).append("\",")
                    .append("\"size\":").append(a.get("size"));
            if (a.containsKey("contentId") && a.get("contentId") != null) {
                sb.append(",\"contentId\":\"").append(jsonEscape((String) a.get("contentId"))).append("\"");
            }
            sb.append("}");
        }
        sb.append("]");
        return sb.toString();
    }

    private static void collectAttachments(MessagePart part, List<Map<String, Object>> result) {
        if (part == null) return;

        String mimeType = part.getMimeType() != null ? part.getMimeType().toLowerCase(java.util.Locale.ROOT) : "";

        // Skip container MIME types — recurse into their children only
        boolean isTextBody = (mimeType.equals("text/plain") || mimeType.equals("text/html"))
                && (part.getFilename() == null || part.getFilename().isBlank());
        // A text/html or text/plain part WITH a filename is an attached file (e.g. campaigns.htm, notes.txt), not the message body
        if (mimeType.startsWith("multipart/") || isTextBody) {
            if (part.getParts() != null) {
                for (MessagePart sub : part.getParts()) collectAttachments(sub, result);
            }
            return;
        }

        boolean hasFilename = part.getFilename() != null && !part.getFilename().isBlank();
        boolean hasAttachmentId = part.getBody() != null && part.getBody().getAttachmentId() != null
                && !part.getBody().getAttachmentId().isBlank();
        boolean hasData = part.getBody() != null && part.getBody().getData() != null
                && !part.getBody().getData().isBlank();
        boolean hasSize = part.getBody() != null && part.getBody().getSize() != null
                && part.getBody().getSize() > 0;

        // Read Content-ID and Content-Disposition headers
        String contentId = null;
        String contentDisposition = null;
        if (part.getHeaders() != null) {
            for (var header : part.getHeaders()) {
                String hName = header.getName();
                if ("Content-ID".equalsIgnoreCase(hName) || "X-Attachment-Id".equalsIgnoreCase(hName)) {
                    contentId = header.getValue();
                    if (contentId != null) {
                        contentId = contentId.trim();
                        if (contentId.startsWith("<") && contentId.endsWith(">")) {
                            contentId = contentId.substring(1, contentId.length() - 1);
                        }
                    }
                }
                if ("Content-Disposition".equalsIgnoreCase(hName) && header.getValue() != null) {
                    contentDisposition = header.getValue().toLowerCase(java.util.Locale.ROOT).trim();
                }
            }
        }

        boolean isExplicitAttachment = contentDisposition != null && contentDisposition.startsWith("attachment");
        boolean isExplicitInline    = contentDisposition != null && contentDisposition.startsWith("inline");

        // ── KEY RULE ──────────────────────────────────────────────────────────
        // Inline images with a Content-ID are HTML-embedded graphics (e.g. the
        // econz signature icons: facebook, twitter, linkedin, etc.).  They are
        // rendered directly inside the email body via <img src="cid:…"> and are
        // NOT user-attached files.  Skip them so they don't pollute the
        // attachment list.
        // ─────────────────────────────────────────────────────────────────────
        if (isExplicitInline && contentId != null && !contentId.isBlank()) {
            // Inline CID image — part of the HTML body, not a downloadable attachment
            if (part.getParts() != null) {
                for (MessagePart sub : part.getParts()) collectAttachments(sub, result);
            }
            return;
        }

        // Determine whether this part represents a genuine downloadable attachment:
        //   1. Content-Disposition: attachment  → always yes
        //   2. No/unknown disposition + has a real filename + has data/id  → yes
        //      (covers images that users explicitly attach without a disposition header)
        //   3. Image parts that are ONLY identified by a Content-ID and have no
        //      explicit filename from the user → no (signature graphics)
        boolean isImageMime = mimeType.startsWith("image/");

        boolean shouldInclude;
        if (isExplicitAttachment) {
            // Unambiguously a file attachment
            shouldInclude = hasAttachmentId || hasData || hasSize;
        } else if (isImageMime) {
            // For images without an explicit attachment disposition: only include
            // if Gmail assigned a real attachmentId (meaning it's a separate blob,
            // not just inline image data) AND the part has a real user-provided filename.
            // This excludes signature icons that have inline base64 data + content-ID
            // but no proper attachment filename.
            shouldInclude = hasAttachmentId && hasFilename;
        } else {
            // Non-image parts (PDF, DOCX, ZIP, …) with a filename are attachments
            shouldInclude = hasFilename && (hasAttachmentId || hasData || hasSize);
        }

        if (shouldInclude) {
            Map<String, Object> meta = new HashMap<>();
            String attId = hasAttachmentId
                    ? part.getBody().getAttachmentId()
                    : (part.getPartId() != null && !part.getPartId().isBlank()
                            ? "part:" + part.getPartId()
                            : "att-" + UUID.randomUUID().toString().substring(0, 8));
            meta.put("id", attId);
            String name = hasFilename
                    ? part.getFilename()
                    : (contentId != null && !contentId.isBlank()
                            ? contentId
                            : "attachment-" + (result.size() + 1));
            meta.put("name", name);
            meta.put("mimeType", part.getMimeType() != null ? part.getMimeType() : "application/octet-stream");
            meta.put("size", part.getBody() != null && part.getBody().getSize() != null ? part.getBody().getSize() : 0);
            if (contentId != null && !contentId.isBlank()) {
                meta.put("contentId", contentId);
            }
            result.add(meta);
        }

        if (part.getParts() != null) {

            for (MessagePart sub : part.getParts()) {
                collectAttachments(sub, result);
            }
        }
    }

    private static String jsonEscape(String s) {
        if (s == null) return "";
        return s.replace("\\", "\\\\").replace("\"", "\\\"").replace("\n", "\\n").replace("\r", "\\r");
    }


    /**
     * Extracts and cleans the plain-text body of a Gmail message, stripping
     * email signatures, footers, and quoted reply chains.
     */
    public static String extractCleanBody(Message msg) {
        String raw = extractRawBodyText(msg);
        if (raw == null || raw.isBlank()) {
            raw = msg.getSnippet();
        }
        return cleanEmailBody(raw);
    }

    /**
     * Extracts the raw text body from a Gmail Message object by traversing MIME parts.
     * Prefers text/plain over text/html.
     */
    public static String extractRawBodyText(Message msg) {
        if (msg == null || msg.getPayload() == null) return null;
        MessagePart payload = msg.getPayload();
        String text = extractFromPart(payload, "text/plain");
        if (text != null && !text.isBlank()) {
            return text;
        }
        String html = extractFromPart(payload, "text/html");
        if (html != null && !html.isBlank()) {
            return html.replaceAll("<style[^>]*>[\\s\\S]*?</style>", "")
                    .replaceAll("<script[^>]*>[\\s\\S]*?</script>", "")
                    .replaceAll("<br\\s*/?>", "\n")
                    .replaceAll("</p>", "\n\n")
                    .replaceAll("<[^>]*>", " ")
                    .replaceAll("[ \\t]+", " ");
        }
        return null;
    }

    /**
     * Extracts full HTML body, resolves inline CID image attachments to data URIs / authenticated endpoints,
     * and sanitizes the resulting HTML.
     */
    public String extractAndSanitizeHtml(Message msg) {
        if (msg == null || msg.getPayload() == null) return null;
        MessagePart payload = msg.getPayload();

        String html = extractFromPart(payload, "text/html");
        if (html == null || html.isBlank()) {
            String text = extractFromPart(payload, "text/plain");
            if (text != null && !text.isBlank()) {
                html = convertTextToHtml(text);
            }
        }

        if (html == null || html.isBlank()) {
            return null;
        }

        // Map and replace inline CID images with data URIs if data is already available
        Map<String, String> cidToDataUri = new HashMap<>();
        collectCidResources(payload, msg.getId(), cidToDataUri);

        for (Map.Entry<String, String> entry : cidToDataUri.entrySet()) {
            String cid = entry.getKey();
            String replacement = entry.getValue();
            html = html.replace("cid:<" + cid + ">", replacement)
                    .replace("cid:" + cid, replacement)
                    .replace("CID:<" + cid + ">", replacement)
                    .replace("CID:" + cid, replacement);
        }

        return htmlSanitizerService.sanitize(html);
    }

    private void collectCidResources(MessagePart part, String gmailMessageId, Map<String, String> cidMap) {
        if (part == null) return;

        String contentId = null;
        if (part.getHeaders() != null) {
            for (var header : part.getHeaders()) {
                if ("Content-ID".equalsIgnoreCase(header.getName()) || "X-Attachment-Id".equalsIgnoreCase(header.getName())) {
                    contentId = header.getValue();
                    if (contentId != null) {
                        contentId = contentId.trim();
                        if (contentId.startsWith("<") && contentId.endsWith(">")) {
                            contentId = contentId.substring(1, contentId.length() - 1);
                        }
                    }
                }
            }
        }

        if (contentId != null && !contentId.isBlank()) {
            if (part.getBody() != null && part.getBody().getData() != null) {
                try {
                    byte[] raw = Base64.getUrlDecoder().decode(part.getBody().getData());
                    String b64 = Base64.getEncoder().encodeToString(raw);
                    String mime = part.getMimeType() != null ? part.getMimeType() : "image/png";
                    String dataUri = "data:" + mime + ";base64," + b64;
                    cidMap.put(contentId, dataUri);
                } catch (Exception e) {
                    log.debug("[GmailService] Failed to decode inline image data: {}", e.getMessage());
                }
            }
        }

        if (part.getParts() != null) {
            for (MessagePart sub : part.getParts()) {
                collectCidResources(sub, gmailMessageId, cidMap);
            }
        }
    }

    public byte[] downloadAttachment(String gmailMessageId, String attachmentId, String accessToken, User user) throws IOException {
        String token = tokenService.hasServerConnection(user)
                ? tokenService.getAccessToken(user)
                : ((accessToken != null && !accessToken.isBlank() && tokenService.belongsToUser(user, accessToken)) ? accessToken : resolveAccessToken(user));
        if (token == null || token.isBlank()) {
            throw new com.econz.crm.googleauth.GoogleReauthRequiredException(
                    "Google is not connected. Open your profile and click Connect Google.");
        }
        Gmail gmail = buildGmailClient(token);

        // Gmail message ids differ per mailbox: use this user's own copy of the message when the CRM has recorded one.
        final String requestedMessageId = gmailMessageId;
        gmailMessageId = emailMessageRepository.findByGmailMessageId(requestedMessageId)
                .flatMap(m -> messageMailboxRepository.findByMessageId(m.getId()).stream()
                        .filter(r -> r.getUser().getId().equals(user.getId()))
                        .map(EmailMessageMailbox::getGmailMessageId)
                        .findFirst())
                .orElse(requestedMessageId);

        // Attachment ids are per mailbox as well. When this is the user's copy of a message first logged from another
        // mailbox, the stored id means nothing here, so the same attachment is located in the user's own copy by its
        // name / size / content-id (taken from the metadata saved with the message).
        boolean ownCopyDiffers = !requestedMessageId.equals(gmailMessageId);

        // 1. Direct Gmail Attachments API (valid only for the mailbox the id was recorded from)
        if (!ownCopyDiffers && attachmentId != null && !attachmentId.startsWith("part:") && !attachmentId.startsWith("att-")) {
            try {
                com.google.api.services.gmail.model.MessagePartBody body = gmail.users().messages().attachments()
                        .get("me", gmailMessageId, attachmentId)
                        .execute();
                if (body != null && body.getData() != null && !body.getData().isBlank()) {
                    return Base64.getUrlDecoder().decode(body.getData());
                }
            } catch (Exception ex) {
                log.debug("[GmailService] Direct attachment download failed, falling back to message payload extraction: {}", ex.getMessage());
            }
        }

        // 2. Fetch the user's copy in full and find the attachment in its MIME parts
        try {
            com.google.api.services.gmail.model.Message msg = gmail.users().messages()
                    .get("me", gmailMessageId)
                    .setFormat("FULL")
                    .execute();

            byte[] found = null;
            if (ownCopyDiffers) {
                Map<String, String> wanted = attachmentDescriptor(requestedMessageId, attachmentId);
                MessagePart part = wanted == null ? null : findPartByDescriptor(msg.getPayload(), wanted);
                if (part != null && part.getBody() != null) {
                    if (part.getBody().getAttachmentId() != null && !part.getBody().getAttachmentId().isBlank()) {
                        com.google.api.services.gmail.model.MessagePartBody body = gmail.users().messages().attachments()
                                .get("me", gmailMessageId, part.getBody().getAttachmentId()).execute();
                        if (body != null && body.getData() != null) found = Base64.getUrlDecoder().decode(body.getData());
                    } else if (part.getBody().getData() != null) {
                        found = Base64.getUrlDecoder().decode(part.getBody().getData());
                    }
                }
            } else {
                found = findAttachmentBytesInPart(msg.getPayload(), attachmentId);
            }
            if (found != null) {
                return found;
            }
        } catch (Exception ex) {
            log.warn("[GmailService] Error extracting attachment from message {}: {}", gmailMessageId, ex.getMessage());
        }

        throw new RuntimeException("Attachment data not found for id=" + attachmentId + " in message=" + gmailMessageId);
    }

    /** name / size / contentId / mimeType of an attachment as saved with the CRM message, or null if unknown. */
    private Map<String, String> attachmentDescriptor(String canonicalGmailMessageId, String attachmentId) {
        try {
            String json = emailMessageRepository.findByGmailMessageId(canonicalGmailMessageId)
                    .map(EmailMessage::getAttachmentMetadata).orElse(null);
            if (json == null || json.isBlank()) return null;
            com.fasterxml.jackson.databind.JsonNode arr = new com.fasterxml.jackson.databind.ObjectMapper().readTree(json);
            for (com.fasterxml.jackson.databind.JsonNode n : arr) {
                if (attachmentId.equals(n.path("id").asText())) {
                    Map<String, String> m = new HashMap<>();
                    m.put("name", n.path("name").asText(""));
                    m.put("size", n.path("size").asText(""));
                    m.put("mimeType", n.path("mimeType").asText(""));
                    m.put("contentId", n.path("contentId").asText(""));
                    return m;
                }
            }
        } catch (Exception e) {
            log.debug("[GmailService] Could not read attachment metadata: {}", e.getMessage());
        }
        return null;
    }

    /** Finds the MIME part that is the same attachment: content-id first, then file name + size, then file name. */
    static MessagePart findPartByDescriptor(MessagePart root, Map<String, String> wanted) {
        List<MessagePart> parts = new ArrayList<>();
        flattenParts(root, parts);
        String cid = wanted.getOrDefault("contentId", "");
        String name = wanted.getOrDefault("name", "");
        String size = wanted.getOrDefault("size", "");
        if (!cid.isBlank()) {
            String c = cid.replaceAll("[<>]", "");
            for (MessagePart p : parts) {
                if (p.getHeaders() == null) continue;
                for (var h : p.getHeaders()) {
                    if (("Content-ID".equalsIgnoreCase(h.getName()) || "X-Attachment-Id".equalsIgnoreCase(h.getName()))
                            && h.getValue() != null && h.getValue().replaceAll("[<>]", "").equals(c)) return p;
                }
            }
        }
        MessagePart byName = null;
        for (MessagePart p : parts) {
            if (p.getFilename() == null || p.getFilename().isBlank() || !p.getFilename().equals(name)) continue;
            if (!size.isBlank() && p.getBody() != null && p.getBody().getSize() != null
                    && size.equals(String.valueOf(p.getBody().getSize()))) return p;
            if (byName == null) byName = p;
        }
        return byName;
    }

    private static void flattenParts(MessagePart part, List<MessagePart> out) {
        if (part == null) return;
        out.add(part);
        if (part.getParts() != null) part.getParts().forEach(sp -> flattenParts(sp, out));
    }

    private static byte[] findAttachmentBytesInPart(MessagePart part, String attachmentId) {
        if (part == null) return null;
        if (part.getBody() != null) {
            boolean match = (attachmentId != null && (
                    attachmentId.equals(part.getBody().getAttachmentId()) ||
                    attachmentId.equals("part:" + part.getPartId()) ||
                    (part.getFilename() != null && attachmentId.contains(part.getFilename()))
            )) || (attachmentId != null && attachmentId.startsWith("att-") && part.getFilename() != null && !part.getFilename().isBlank());

            if (match && part.getBody().getData() != null && !part.getBody().getData().isBlank()) {
                try {
                    return Base64.getUrlDecoder().decode(part.getBody().getData());
                } catch (Exception e) {
                    try {
                        return Base64.getDecoder().decode(part.getBody().getData().replaceAll("\\s+", ""));
                    } catch (Exception ignored) {}
                }
            }
        }
        if (part.getParts() != null) {
            for (MessagePart sub : part.getParts()) {
                byte[] res = findAttachmentBytesInPart(sub, attachmentId);
                if (res != null) return res;
            }
        }
        return null;
    }

    private static String extractFromPart(MessagePart part, String targetMimeType) {
        if (part == null) return null;
        if (targetMimeType.equalsIgnoreCase(part.getMimeType()) && (part.getFilename() == null || part.getFilename().isBlank())
                && part.getBody() != null && part.getBody().getData() != null) {
            try {
                byte[] decoded = Base64.getUrlDecoder().decode(part.getBody().getData());
                return new String(decoded, java.nio.charset.StandardCharsets.UTF_8);
            } catch (Exception e) {
                log.debug("[GmailService] Failed to decode base64url part: {}", e.getMessage());
            }
        }
        if (part.getParts() != null) {
            for (MessagePart subPart : part.getParts()) {
                String subText = extractFromPart(subPart, targetMimeType);
                if (subText != null && !subText.isBlank()) {
                    return subText;
                }
            }
        }
        return null;
    }

    /**
     * Strips email signatures, disclaimers, mobile footers, and quoted reply headers.
     * Also decodes HTML entities.
     */
    public static String cleanEmailBody(String body) {
        if (body == null || body.isBlank()) return "";

        // 1. Decode HTML entities and normalize line endings
        String text = body
                .replace("&amp;", "&")
                .replace("&#39;", "'")
                .replace("&quot;", "\"")
                .replace("&lt;", "<")
                .replace("&gt;", ">")
                .replace("&nbsp;", " ")
                .replaceAll("&#(\\d+);", "")
                .replace("\r\n", "\n")
                .replace("\r", "\n");

        // 2. Strip RFC 3676 signature delimiter ("-- \n", "---\n", "___\n")
        text = text.replaceAll("(?m)^--[ \t]*\n[\\s\\S]*$", "");
        text = text.replaceAll("(?m)^_{3,}[ \t]*\n[\\s\\S]*$", "");

        // 3. Strip quoted reply headers ("On ... wrote:", "-----Original Message-----", etc.)
        text = text.replaceAll("(?m)^On\\s+[^\n]+wrote:\n[\\s\\S]*$", "");
        text = text.replaceAll("(?m)^-{3,}\\s*Original Message\\s*-{3,}[\\s\\S]*$", "");
        text = text.replaceAll("(?m)^From:\\s+[^\n]+\n(?:Sent|To|Subject):[\\s\\S]*$", "");

        // 4. Strip mobile device footers
        text = text.replaceAll("(?i)(?m)^[ \t]*(?:Sent from my|Get Outlook for|Sent from Samsung|Sent from Android|Sent from Mail for Windows)[^\n]*$", "");

        // 5. Strip sign-offs like "Thanks & Regards, <Name>...", "Best regards, ...", etc.
        // Explicit multi-word signoffs at start of line or following newline
        text = text.replaceAll("(?i)(?:\\n|\\A)[ \\t]*(?:thanks\\s*(?:&|and)\\s*regards|best\\s+regards|warm\\s+regards|kind\\s+regards)[,\\s\\n]+[\\s\\S]*$", "");
        // In-line signoff on same line in truncated snippets (e.g., "Ok Thanks & Regards, Vaishnavi...")
        text = text.replaceAll("(?i)[ \\t]+(?:thanks\\s*(?:&|and)\\s*regards|best\\s+regards|warm\\s+regards|kind\\s+regards)[,\\s]+[\\s\\S]*$", "");

        // Single-word signoffs if on their own line (e.g., "\nRegards,\nVaishnavi" or "\nThanks,\nVaishnavi" or "\nSincerely,")
        text = text.replaceAll("(?i)(?m)^[ \\t]*(?:regards|sincerely|cheers|thanks|thank you)[ \\t]*,?[ \\t]*\n[\\s\\S]*$", "");

        // Trim leading and trailing whitespace
        text = text.trim();

        // Fallback: If stripping emptied the entire message (e.g. single-line "Thank you"), return entity-decoded original
        if (text.isBlank()) {
            return body.replace("&amp;", "&").replace("&#39;", "'").replace("&quot;", "\"").replace("&nbsp;", " ").trim();
        }

        return text;
    }
}


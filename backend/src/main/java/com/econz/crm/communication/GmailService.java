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

    private final ActivityService activityService;
    private final ActivityRepository activityRepository;
    private final OutboxService outboxService;
    private final EmailThreadRepository emailThreadRepository;
    private final EmailThreadAssociationRepository emailThreadAssociationRepository;
    private final EmailMessageRepository emailMessageRepository;
    private final GmailWatchStateRepository gmailWatchStateRepository;
    private final UserOAuthTokenRepository userOAuthTokenRepository;
    private final EmailSyncService emailSyncService;
    private final ContactRepository contactRepository;
    private final EmailThreadService emailThreadService;
    private final com.econz.crm.meeting.CalendarAutoSetupService calendarAutoSetupService;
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
    @Transactional
    public SendEmailResponse sendEmail(SendEmailRequest req, User currentUser) {
        Gmail gmail = buildGmailClient(req.getGoogleAccessToken());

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

        if (isReply) {
            // Reply: thread must exist in CRM
            emailThread = emailThreadRepository.findByGmailThreadId(req.getReplyToGmailThreadId())
                    .orElseThrow(() -> new IllegalArgumentException(
                            "Cannot send reply: email thread not found for gmailThreadId="
                                    + req.getReplyToGmailThreadId()));

            canonicalThreadId = emailThread.getGmailThreadId();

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
            // Collect other internal senders from this thread
            List<EmailMessage> threadMessages = emailMessageRepository
                    .findByGmailThreadIdOrderBySentAtAsc(canonicalThreadId);
            for (EmailMessage m : threadMessages) {
                if (m.getFromAddress() != null && !m.getFromAddress().isBlank()) {
                    String from = extractPureEmail(m.getFromAddress());
                    if (from != null
                            && (currentUser.getEmail() == null || !from.equalsIgnoreCase(currentUser.getEmail()))
                            && !cleanToList.contains(from.toLowerCase())
                            && from.contains("@econz.net")) {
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

            // Fallback: If RFC headers are missing or threadId is not a 16-hex ID, query Gmail API directly
            if (parentRfcMessageId == null || parentRfcMessageId.isBlank() || !isHexId(canonicalThreadId)) {
                log.info("[GmailService] Resolving missing RFC headers/threadId via Gmail API: canonicalThreadId={} replyMsgId={}",
                        canonicalThreadId, req.getReplyToGmailMessageId());
                ResolvedGmailThread resolved = resolveGmailThreadAndRfc(
                        gmail, canonicalThreadId,
                        parentMsg != null ? parentMsg.getGmailMessageId() : req.getReplyToGmailMessageId(),
                        req.getTo(), emailThread.getSubject());
                if (resolved != null) {
                    if (resolved.canonicalThreadId() != null && !resolved.canonicalThreadId().isBlank()) {
                        canonicalThreadId = resolved.canonicalThreadId();
                        emailThread.setGmailThreadId(canonicalThreadId);
                        emailThreadRepository.save(emailThread);
                        req.setReplyToGmailThreadId(canonicalThreadId);
                    }
                    if (resolved.lastRfcMessageId() != null && !resolved.lastRfcMessageId().isBlank()) {
                        parentRfcMessageId = resolved.lastRfcMessageId();
                    }
                    if (resolved.referencesHeader() != null) {
                        parentReferences = resolved.referencesHeader();
                    }
                    if (parentMsg != null && parentRfcMessageId != null) {
                        parentMsg.setRfcMessageId(parentRfcMessageId);
                        if (resolved.lastGmailMessageId() != null) {
                            parentMsg.setGmailMessageId(resolved.lastGmailMessageId());
                        }
                        emailMessageRepository.save(parentMsg);
                    }
                    log.info("[GmailService] Resolved from Gmail API: threadId={} rfcMessageId={}",
                            canonicalThreadId, parentRfcMessageId);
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
        Message sentMessage = sendViaGmailApi(gmail, req, isReply, parentRfcMessageId, parentReferences);
        String gmailMessageId = sentMessage.getId();
        String sentGmailThreadId = sentMessage.getThreadId();

        // ── 4. Fetch sent message metadata (Message-ID header, snippet) ──────
        MessageMetadata meta = fetchMessageMetadata(gmail, gmailMessageId);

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

        String resolvedHtml = req.getBodyHtml();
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

        // ── 7. Persist email_message (authoritative record) ───────────────────
        // Persist full bodyText, bodyHtml, BCC, attachments, and web source for sent messages.
        EmailMessage emailMessage = EmailMessage.builder()
                .thread(emailThread)
                .activity(activityEntity)
                .gmailMessageId(gmailMessageId)
                .gmailThreadId(canonicalThreadId)
                .rfcMessageId(meta.rfcMessageId())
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


        // ── 7. Update thread counters ─────────────────────────────────────────
        emailThread.setMessageCount(emailThread.getMessageCount() + 1);
        emailThread.setLastMessageAt(LocalDateTime.now(ZoneOffset.UTC));
        emailThreadRepository.save(emailThread);

        // ── 8. Persist / update OAuth token for scheduler use ────────────────
        upsertOAuthToken(currentUser, req.getGoogleAccessToken());

        // ── 9. Set up Gmail Watch (idempotent) ────────────────────────────────
        if (watchEnabled) {
            try {
                setupWatchIfNeeded(currentUser, req.getGoogleAccessToken(), gmail);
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
     * Sets up (or renews) Gmail Watch for the given user.
     * Stores the returned historyId and expiry in gmail_watch_state.
     * Gmail does NOT send an initial notification — the returned historyId
     * is the synchronisation baseline.
     */
    @Transactional
    public void setupWatch(User user, String accessToken) throws IOException, GeneralSecurityException {
        upsertOAuthToken(user, accessToken);
        Gmail gmail = buildGmailClient(accessToken);
        setupWatchInternal(user, gmail);
    }

    /**
     * Always (re-)registers the Gmail Watch so that the latest label set (INBOX + SENT) takes effect.
     * Previously this skipped re-registration when the watch was still active — that caused sent-mail
     * events to be missed whenever the label list changed without a watch renewal.
     * Now we always call gmail.users().watch() on every connect/send-email event.
     * The Gmail API is idempotent: re-registering an active watch simply extends it.
     */
    @Transactional
    public void setupWatchIfNeeded(User user, String accessToken, Gmail gmail)
            throws IOException, GeneralSecurityException {
        upsertOAuthToken(user, accessToken);
        // Always renew — re-registering ensures the SENT label is included.
        // gmail.users().watch() is idempotent and safe to call repeatedly.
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
        state.setHistoryId(historyId);
        state.setWatchExpiry(expiry);
        state.setWatchActive(true);
        gmailWatchStateRepository.save(state);

        log.info("[GmailService] Gmail Watch set up for userId={} gmailEmail={} historyId={} expiry={} labels=[INBOX,SENT]",
                user.getId(), gmailEmail, historyId, expiry);
    }

    /** Stops the Gmail Watch for a user and marks it inactive. */
    @Transactional
    public void stopWatch(User user, String accessToken) throws IOException, GeneralSecurityException {
        Gmail gmail = buildGmailClient(accessToken);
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
     *  2. Retrieve + refresh access token
     *  3. Call history.list(startHistoryId = stored_history_id) with nextPageToken loop
     *  4. For each messageAdded entry:
     *       a. Get the message's gmailThreadId
     *       b. Check email_threads — FOUND: process; NOT FOUND: skip silently
     *  5. Update stored historyId ONLY after all pages processed successfully
     *
     * On 404 HISTORY_NOT_FOUND: delegates to performFullResync().
     * On any exception: propagates up → webhook returns 500 → Pub/Sub retries.
     * historyId is NOT updated on failure, so next retry re-fetches from safe point.
     */
    @Transactional
    public void processHistoryUpdate(String gmailEmail, String notificationHistoryId) {
        GmailWatchState state = gmailWatchStateRepository.findByGmailEmail(gmailEmail)
                .orElse(null);
        if (state == null) {
            log.warn("[GmailService] Received push for unknown gmailEmail={} — ignoring", gmailEmail);
            return;
        }

        String accessToken = resolveAccessToken(state.getUser());
        if (accessToken == null) {
            // No token at all — mark disconnected and ack to stop Pub/Sub retrying
            log.warn("[GmailService] No OAuth token for userId={} gmailEmail={} — marking integration DISCONNECTED",
                    state.getUser().getId(), gmailEmail);
            emailSyncService.recordSyncFailure(state.getUser(),
                    "Gmail access token missing. Please reconnect your Google account in Econz CRM.", true);
            return; // Return 200 → Pub/Sub ack; retrying won't help without a new token
        }

        // Check stored token expiry before making any API call
        UserOAuthToken storedToken = userOAuthTokenRepository.findByUserId(state.getUser().getId()).orElse(null);
        if (storedToken != null && storedToken.getTokenExpiry() != null
                && storedToken.getTokenExpiry().isBefore(java.time.LocalDateTime.now(ZoneOffset.UTC))) {
            log.warn("[GmailService] Stored token is expired for userId={} gmailEmail={} — marking SCOPE_INCOMPLETE",
                    state.getUser().getId(), gmailEmail);
            emailSyncService.recordSyncFailure(state.getUser(),
                    "Gmail access token expired. Please reconnect your Google account in Econz CRM to resume automatic email sync.", true);
            return; // Ack Pub/Sub; processing will resume automatically once user reconnects and token is refreshed
        }

        Gmail gmail = buildGmailClient(accessToken);
        String lastProcessedHistoryId = state.getHistoryId();

        try {
            String finalHistoryId = fetchAndProcessHistory(gmail, lastProcessedHistoryId, state.getUser());
            // Only update cursor after full successful processing of all pages
            state.setHistoryId(finalHistoryId);
            gmailWatchStateRepository.save(state);
            emailSyncService.recordSyncSuccess(state.getUser(), gmailEmail);
            log.info("[GmailService] History processed for gmailEmail={} newHistoryId={}",
                    gmailEmail, finalHistoryId);

        } catch (GoogleJsonResponseException e) {
            if (e.getStatusCode() == 404) {
                log.warn("[GmailService] historyId expired for gmailEmail={} — performing full resync", gmailEmail);
                performFullResync(state, gmail);
            } else if (e.getStatusCode() == 401) {
                // Access token rejected by Gmail API (expired or revoked).
                // Save the notification historyId as our new cursor so we don't re-process
                // stale events once the user reconnects with a fresh token.
                log.warn("[GmailService] Gmail API 401 for gmailEmail={} userId={} — token expired/revoked. Marking SCOPE_INCOMPLETE.",
                        gmailEmail, state.getUser().getId());
                if (notificationHistoryId != null && !notificationHistoryId.isBlank()) {
                    state.setHistoryId(notificationHistoryId); // advance cursor to avoid processing same events repeatedly
                    gmailWatchStateRepository.save(state);
                }
                emailSyncService.recordSyncFailure(state.getUser(),
                        "Gmail access token expired or revoked. Please reconnect your Google account in Econz CRM to resume automatic email sync.", true);
                // Return normally (not throw) so webhook returns 200 and Pub/Sub acks the message.
                // Retrying with the same expired token would loop forever.
            } else {
                throw new RuntimeException("Gmail History API error: " + e.getMessage(), e);
            }
        } catch (IOException e) {
            throw new RuntimeException("Gmail API IO error: " + e.getMessage(), e);
        }
    }

    /**
     * Fetches all history pages from startHistoryId using nextPageToken pagination.
     * For each messageAdded entry whose gmailThreadId exists in email_threads,
     * delegates to processInboundMessage().
     *
     * Returns the historyId from the final page (to be saved as the new cursor).
     */
    private String fetchAndProcessHistory(Gmail gmail, String startHistoryId, User user)
            throws IOException {
        String pageToken = null;
        String latestHistoryId = startHistoryId;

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
                    // 1. Process message additions
                    if (history.getMessagesAdded() != null) {
                        for (HistoryMessageAdded added : history.getMessagesAdded()) {
                            String gmailMsgId = added.getMessage().getId();
                            String gmailThreadId = added.getMessage().getThreadId();

                            // Check if thread is already tracked in CRM
                            Optional<EmailThread> threadOpt =
                                    emailThreadRepository.findByGmailThreadId(gmailThreadId);
                            if (threadOpt.isEmpty()) {
                                try {
                                    Message msgMeta = gmail.users().messages().get("me", gmailMsgId)
                                            .setFormat("METADATA")
                                            .setMetadataHeaders(List.of("From", "To", "Cc", "Subject", "Message-ID", "Message-Id"))
                                            .execute();

                                    // Skip DRAFT messages — Gmail auto-saves drafts while composing,
                                    // each auto-save fires a messageAdded history event. We only want
                                    // to process messages that are actually SENT or in the INBOX.
                                    List<String> msgLabels = msgMeta.getLabelIds();
                                    if (msgLabels != null && msgLabels.contains("DRAFT")) {
                                        log.debug("[GmailService] Skipping DRAFT gmailMessageId={} (auto-save, not yet sent)", gmailMsgId);
                                        continue;
                                    }

                                    Map<String, String> headers = parseHeaders(
                                            msgMeta.getPayload() != null ? msgMeta.getPayload().getHeaders() : null);
                                    String from = headers.getOrDefault("From", "");
                                    String to = headers.getOrDefault("To", "");
                                    String cc = headers.getOrDefault("Cc", "");
                                    // Use thread subject as fallback when Subject header is absent OR blank
                                    String subject = headers.getOrDefault("Subject", "");
                                    if (subject.isBlank()) subject = "(No Subject)";

                                    // Resolve contact from ALL addresses in From, To, and Cc.
                                    // For sent emails, From = CRM user (not a contact); To/Cc contain the client.
                                    // For received emails, From = client (contact); To = CRM user.
                                    // We collect all candidate addresses and find the first CRM contact match.
                                    List<String> candidateAddresses = new ArrayList<>();
                                    // Add From first (highest priority for received emails)
                                    String pureFrom = extractPureEmail(from);
                                    if (pureFrom != null && !pureFrom.isBlank()) candidateAddresses.add(pureFrom);
                                    // Then all To addresses
                                    if (to != null && !to.isBlank()) {
                                        Matcher toMatcher = EMAIL_PATTERN.matcher(to);
                                        while (toMatcher.find()) candidateAddresses.add(toMatcher.group().toLowerCase().trim());
                                    }
                                    // Then all Cc addresses
                                    if (cc != null && !cc.isBlank()) {
                                        Matcher ccMatcher = EMAIL_PATTERN.matcher(cc);
                                        while (ccMatcher.find()) candidateAddresses.add(ccMatcher.group().toLowerCase().trim());
                                    }

                                    // User's own email — skip it during contact lookup (it's a team member, not a contact)
                                    String userEmail = user != null && user.getEmail() != null
                                            ? user.getEmail().toLowerCase().trim() : "";

                                    Optional<Contact> contactOpt = Optional.empty();
                                    for (String addr : candidateAddresses) {
                                        if (addr.equalsIgnoreCase(userEmail)) continue; // skip self
                                        contactOpt = contactRepository.findByEmailIgnoreCase(addr);
                                        if (contactOpt.isPresent()) {
                                            log.debug("[GmailService] Matched CRM contact via address={} for gmailThreadId={}",
                                                    addr, gmailThreadId);
                                            break;
                                        }
                                    }

                                    if (contactOpt.isPresent()) {
                                        Contact contact = contactOpt.get();
                                        log.info("[GmailService] Auto-mapping inbound email from/to known contact: email={} contactId={} threadId={}",
                                                contact.getEmail(), contact.getId(), gmailThreadId);
                                        EmailThread newThread = emailThreadService.createThread(
                                                gmailThreadId,
                                                subject,
                                                contact,
                                                user
                                        );
                                        if (contact.getCompany() != null) {
                                            emailThreadAssociationRepository.save(
                                                    EmailThreadAssociation.builder()
                                                            .thread(newThread)
                                                            .objectType(ObjectType.COMPANY.name())
                                                            .recordId(contact.getCompany().getId())
                                                            .build()
                                            );
                                        }
                                        threadOpt = Optional.of(newThread);
                                    } else {
                                        log.debug("[GmailService] Ignoring untracked gmailThreadId={} (no matching CRM contact)",
                                                gmailThreadId);
                                        continue;
                                    }
                                } catch (Exception ex) {
                                    log.warn("[GmailService] Error checking participant contact for untracked gmailThreadId={}: {}",
                                            gmailThreadId, ex.getMessage());
                                    continue;
                                }
                            }

                            // Each message is processed independently so a failure for one
                            // message does not abort processing of subsequent messages in the batch.
                            try {
                                processInboundMessage(gmailMsgId, threadOpt.get(), gmail, user);
                            } catch (Exception ex) {
                                log.error("[GmailService] Failed to process inbound gmailMessageId={} threadId={} — skipping to next: {}",
                                        gmailMsgId, gmailThreadId, ex.getMessage(), ex);
                            }
                        }
                    }

                    // 2. Process message deletions — each runs in REQUIRES_NEW so a deletion failure
                    // cannot poison the outer batch transaction (which would roll back added emails).
                    if (history.getMessagesDeleted() != null) {
                        for (HistoryMessageDeleted deleted : history.getMessagesDeleted()) {
                            String gmailMsgId = deleted.getMessage().getId();
                            try {
                                emailSyncService.syncMessageDeletion(gmailMsgId, user);
                            } catch (Exception ex) {
                                log.warn("[GmailService] syncMessageDeletion failed for gmailMessageId={} — skipping: {}",
                                        gmailMsgId, ex.getMessage());
                            }
                        }
                    }
                }
            }

            // Track the latest historyId from each page
            if (response.getHistoryId() != null) {
                latestHistoryId = response.getHistoryId().toString();
            }
            pageToken = response.getNextPageToken();

        } while (pageToken != null);

        return latestHistoryId;
    }

    /**
     * Processes a single inbound Gmail message that belongs to a tracked CRM thread.
     *
     * Idempotent: skips silently if the gmailMessageId already exists in email_messages.
     */
    private void processInboundMessage(String gmailMessageId, EmailThread emailThread,
                                        Gmail gmail, User user) {
        // Dedup: skip if already stored with full content (bodyHtml and attachmentMetadata present)
        EmailMessage existingMsg = emailMessageRepository.findByGmailMessageId(gmailMessageId).orElse(null);
        if (existingMsg != null) {
            // Check if this is a rich/complete record or just a stub from the extension
            boolean isCompleteRecord = existingMsg.getBodyHtml() != null && !existingMsg.getBodyHtml().isBlank()
                    && existingMsg.getWebSource() != WebSource.GMAIL_EXTENSION;
            if (isCompleteRecord) {
                // Even for complete records: patch subject if it was saved blank (e.g. legacy bug)
                if (existingMsg.getActivity() != null) {
                    Activity act = existingMsg.getActivity();
                    if (act.getSubject() == null || act.getSubject().isBlank()) {
                        // Re-fetch just the headers to get the subject
                        try {
                            com.google.api.services.gmail.model.Message metaMsg = gmail.users().messages()
                                    .get("me", gmailMessageId)
                                    .setFormat("METADATA")
                                    .setMetadataHeaders(List.of("Subject"))
                                    .execute();
                            Map<String, String> metaHdrs = parseHeaders(
                                    metaMsg.getPayload() != null ? metaMsg.getPayload().getHeaders() : null);
                            String fixedSubject = metaHdrs.getOrDefault("Subject", "");
                            if (!fixedSubject.isBlank()) {
                                act.setSubject(fixedSubject);
                                activityRepository.save(act);
                                // Also fix the thread subject if blank
                                if (existingMsg.getThread() != null
                                        && (existingMsg.getThread().getSubject() == null
                                                || existingMsg.getThread().getSubject().isBlank()
                                                || existingMsg.getThread().getSubject().equals("(No Subject)"))) {
                                    existingMsg.getThread().setSubject(fixedSubject);
                                    emailThreadRepository.save(existingMsg.getThread());
                                }
                                log.info("[GmailService] Patched blank subject for gmailMessageId={} subject='{}'",
                                        gmailMessageId, fixedSubject);
                            }
                        } catch (Exception ex) {
                            log.debug("[GmailService] Could not patch subject for gmailMessageId={}: {}",
                                    gmailMessageId, ex.getMessage());
                        }
                    }
                }
                log.debug("[GmailService] Duplicate inbound gmailMessageId={} — skipping", gmailMessageId);
                return;
            }
            // Otherwise: this is an extension stub — fall through and enrich it with full Gmail API data
            log.info("[GmailService] Enriching extension stub gmailMessageId={} with full Gmail API data", gmailMessageId);
        }

        try {
            // Fetch full message
            com.google.api.services.gmail.model.Message msg = gmail.users().messages()
                    .get("me", gmailMessageId)
                    .setFormat("FULL")
                    .execute();

            // Parse headers
            Map<String, String> headers = parseHeaders(msg.getPayload().getHeaders());
            String fromAddress = headers.getOrDefault("From", "");
            String toAddresses = headers.getOrDefault("To", "");
            String ccAddresses = headers.getOrDefault("Cc", "");
            // Use thread subject as fallback when Subject header is absent OR blank
            String subject = headers.getOrDefault("Subject", "");
            if (subject.isBlank()) {
                subject = emailThread.getSubject() != null && !emailThread.getSubject().isBlank()
                        ? emailThread.getSubject() : "(No Subject)";
            }
            String rfcMessageId = headers.getOrDefault("Message-ID", "");
            String inReplyTo = headers.getOrDefault("In-Reply-To", "");
            String referencesHeader = headers.getOrDefault("References", "");

            // Parse sent time from internalDate (epoch ms)
            LocalDateTime sentAt = msg.getInternalDate() != null
                    ? LocalDateTime.ofInstant(Instant.ofEpochMilli(msg.getInternalDate()), ZoneOffset.UTC)
                    : LocalDateTime.now(ZoneOffset.UTC);

            // Load thread associations (inherited — never re-derived)
            List<AssociationRef> associationRefs = buildAssociationRefsFromThread(emailThread);

            // Extract full MIME content — HTML preserved and sanitized, plain text as fallback.
            String bodyHtml = extractAndSanitizeHtml(msg);
            String bodyText = extractRawBodyText(msg);
            // Snippet: short plain-text preview (stripped), used for timeline previews.
            String cleanBody = extractCleanBody(msg);

            // Build rawHeaders JSON for protocol fidelity
            String rawHeadersJson = buildRawHeadersJson(headers);

            // Build attachment metadata JSON
            String attachmentMetaJson = buildAttachmentMetadataJson(msg.getPayload());

            // Determine direction: SENT if from matches user email, else RECEIVED
            String pureFrom = extractPureEmail(fromAddress);
            String userEmail = user != null && user.getEmail() != null ? user.getEmail().toLowerCase().trim() : "";
            boolean isSentByUser = pureFrom != null && !userEmail.isEmpty() && pureFrom.equalsIgnoreCase(userEmail);
            String direction = isSentByUser ? "SENT" : "RECEIVED";

            // ── UPDATE stub in-place, or CREATE new full record ────────────────
            if (existingMsg != null) {
                // Enrich the existing stub — update all fields without creating a duplicate Activity
                existingMsg.setBodyHtml(bodyHtml);
                existingMsg.setBodyText(bodyText);
                existingMsg.setSnippet(cleanBody);
                existingMsg.setAttachmentMetadata(attachmentMetaJson);
                existingMsg.setRawHeaders(rawHeadersJson);
                existingMsg.setFromAddress(fromAddress.isBlank() ? existingMsg.getFromAddress() : fromAddress);
                existingMsg.setToAddresses(toAddresses.isBlank() ? existingMsg.getToAddresses() : toAddresses);
                existingMsg.setCcAddresses(ccAddresses);
                existingMsg.setDirection(direction);
                existingMsg.setRfcMessageId(rfcMessageId);
                existingMsg.setInReplyTo(inReplyTo);
                existingMsg.setReferencesHeader(referencesHeader);
                existingMsg.setSentAt(sentAt);
                existingMsg.setWebSource(WebSource.GMAIL_SYNC);
                emailMessageRepository.saveAndFlush(existingMsg);

                // Also update the linked Activity if present (only fields that exist on Activity)
                if (existingMsg.getActivity() != null) {
                    Activity act = existingMsg.getActivity();
                    // Always update subject — this is the most critical field missing from extension stubs
                    if (subject != null && !subject.isBlank() && !subject.equals("(No Subject)")) {
                        act.setSubject(subject);
                    }
                    if (cleanBody != null && !cleanBody.isBlank()) act.setBody(cleanBody);
                    if (!fromAddress.isBlank()) act.setEmailFrom(fromAddress);
                    if (!toAddresses.isBlank()) act.setEmailTo(toAddresses);
                    act.setEmailCc(ccAddresses);
                    activityRepository.save(act);
                }

                log.info("[GmailService] Enriched stub gmailMessageId={} with bodyHtml/attachments", gmailMessageId);
                return; // Don't double-count thread message count
            }

            // New message: create Activity + full EmailMessage record
            ActivityCreateRequest createReq = ActivityCreateRequest.builder()
                    .activityType(ActivityType.EMAIL)
                    .subject(subject)
                    .body(cleanBody != null && !cleanBody.isBlank() ? cleanBody : "(No text content)")
                    .bodyHtml(bodyHtml)
                    .attachmentMetadata(attachmentMetaJson)
                    .activityDate(sentAt)
                    .emailFrom(fromAddress)
                    .emailTo(toAddresses)
                    .emailCc(ccAddresses)
                    .gmailMessageId(gmailMessageId)
                    .gmailThreadId(emailThread.getGmailThreadId())
                    .emailDirection(direction)
                    .associations(associationRefs)
                    .build();

            ActivityResponse activity = activityService.create(createReq, null);
            Activity activityEntity = activityRepository.findById(activity.getId())
                    .orElseThrow(() -> new IllegalStateException("Activity not found: " + activity.getId()));

            // Persist email_message with full content (authoritative record)
            emailMessageRepository.saveAndFlush(EmailMessage.builder()
                    .thread(emailThread)
                    .activity(activityEntity)
                    .gmailMessageId(gmailMessageId)
                    .gmailThreadId(emailThread.getGmailThreadId())
                    .rfcMessageId(rfcMessageId)
                    .inReplyTo(inReplyTo)
                    .referencesHeader(referencesHeader)
                    .direction(direction)
                    .fromAddress(fromAddress)
                    .toAddresses(toAddresses)
                    .ccAddresses(ccAddresses)
                    .snippet(cleanBody)
                    .bodyHtml(bodyHtml)
                    .bodyText(bodyText)
                    .rawHeaders(rawHeadersJson)
                    .attachmentMetadata(attachmentMetaJson)
                    .sentAt(sentAt)
                    .webSource(WebSource.GMAIL_SYNC)
                    .build());

            // Update thread counters
            emailThread.setMessageCount(emailThread.getMessageCount() + 1);
            emailThread.setLastMessageAt(sentAt);
            emailThreadRepository.save(emailThread);

            // Emit internal CRM event
            outboxService.appendEvent(
                    CrmEventType.EMAIL_RECEIVED, "ACTIVITY", activity.getId(), null,
                    Map.of("gmailMessageId", gmailMessageId,
                            "gmailThreadId", emailThread.getGmailThreadId(),
                            "fromAddress", fromAddress,
                            "subject", subject != null ? subject : ""));

            log.info("[GmailService] Inbound email processed gmailMessageId={} threadId={} activityId={}",
                    gmailMessageId, emailThread.getGmailThreadId(), activity.getId());

        } catch (IOException e) {
            throw new RuntimeException(
                    "Failed to fetch/process inbound message gmailMessageId=" + gmailMessageId, e);
        }
    }

    /**
     * Thread-scoped full resync — triggered when the stored historyId has expired (404).
     *
     * Does NOT scan the whole inbox. Only reconciles threads already tracked in CRM:
     *  1. Get current historyId from Gmail Profile API → save as new cursor
     *  2. For each email_thread belonging to this user:
     *       call gmail.users().threads().get() to get the current message list
     *       for each message ID not in email_messages → process as inbound message
     */
    @Transactional
    public void performFullResync(GmailWatchState state, Gmail gmail) {
        try {
            // Step 1: get current historyId and save as new cursor
            Profile profile = gmail.users().getProfile("me").execute();
            String newHistoryId = profile.getHistoryId().toString();
            state.setHistoryId(newHistoryId);
            gmailWatchStateRepository.save(state);
            log.info("[GmailService] Full resync started for userId={} newHistoryId={}",
                    state.getUser().getId(), newHistoryId);

            // Step 2: reconcile each tracked thread
            List<EmailThread> trackedThreads =
                    emailThreadRepository.findByInitiatedById(state.getUser().getId());

            for (EmailThread emailThread : trackedThreads) {
                reconcileThread(emailThread, gmail, state.getUser());
            }

            log.info("[GmailService] Full resync complete for userId={} threads={}",
                    state.getUser().getId(), trackedThreads.size());

        } catch (IOException e) {
            throw new RuntimeException("Full resync failed for userId=" + state.getUser().getId(), e);
        }
    }

    /**
     * Reconciles a single tracked CRM thread against the current Gmail thread messages.
     * Used by both performFullResync() and GmailReconciliationScheduler.
     */
    @Transactional
    public void reconcileThread(EmailThread emailThread, Gmail gmail, User user) {
        if (emailThread.getGmailThreadId() == null) {
            log.warn("[GmailService] Cannot reconcile thread with null gmailThreadId: crmThreadId={}",
                    emailThread.getId());
            return;
        }
        try {
            // V3.1 correction #3+#4: fetch the thread with METADATA to get the message list,
            // then fetch each missing message FULL via processInboundMessage which already uses
            // FULL format — this ensures complete HTML/text bodies are retrieved.
            com.google.api.services.gmail.model.Thread gmailThread = gmail.users().threads()
                    .get("me", emailThread.getGmailThreadId())
                    .setFormat("METADATA")
                    .execute();

            if (gmailThread == null || gmailThread.getMessages() == null || gmailThread.getMessages().isEmpty()) {
                log.info("[GmailService] Reconcile: thread empty or not found in Gmail gmailThreadId={}",
                        emailThread.getGmailThreadId());
                // Fall back to sync-service reconciliation for deletion detection
                emailSyncService.reconcileThreadWithGmail(emailThread, gmail, user);
                return;
            }

            // Process inbound additions — processInboundMessage fetches FULL content
            for (com.google.api.services.gmail.model.Message msg : gmailThread.getMessages()) {
                String gmailMsgId = msg.getId();
                if (!emailMessageRepository.existsByGmailMessageId(gmailMsgId)) {
                    log.info("[GmailService] Reconciliation: found missing gmailMessageId={} in thread={}",
                            gmailMsgId, emailThread.getGmailThreadId());
                    processInboundMessage(gmailMsgId, emailThread, gmail, user);
                }
            }

            // Refresh attachment metadata for existing messages that may have stale data
            // (e.g. signature inline images stored as attachments before the DRAFT/inline fix).
            // This makes the "Sync Thread" button self-heal old records.
            for (com.google.api.services.gmail.model.Message msg : gmailThread.getMessages()) {
                String gmailMsgId = msg.getId();
                EmailMessage existing = emailMessageRepository.findByGmailMessageId(gmailMsgId).orElse(null);
                if (existing == null || existing.getAttachmentMetadata() == null) continue;
                try {
                    com.google.api.services.gmail.model.Message fullMsg = gmail.users().messages()
                            .get("me", gmailMsgId).setFormat("FULL").execute();
                    String freshMeta = buildAttachmentMetadataJson(fullMsg.getPayload());
                    if (!java.util.Objects.equals(freshMeta, existing.getAttachmentMetadata())) {
                        existing.setAttachmentMetadata(freshMeta);
                        emailMessageRepository.save(existing);
                        log.info("[GmailService] Refreshed attachment metadata for gmailMessageId={}", gmailMsgId);
                    }
                } catch (Exception ex) {
                    log.warn("[GmailService] Failed to refresh attachment metadata for gmailMessageId={}: {}",
                            gmailMsgId, ex.getMessage());
                }
            }

            // Detect and sync deletions
            emailSyncService.reconcileThreadWithGmail(emailThread, gmail, user);

        } catch (IOException e) {
            log.error("[GmailService] Failed to reconcile thread gmailThreadId={}: {}",
                    emailThread.getGmailThreadId(), e.getMessage());
        }
    }


    // ─────────────────────────────────────────────────────────────────────────
    // OAuth token helpers
    // ─────────────────────────────────────────────────────────────────────────

    /** Persists or updates the OAuth access token for a user (for scheduler use). */
    @Transactional
    public void upsertOAuthToken(User user, String accessToken) {
        UserOAuthToken token = userOAuthTokenRepository
                .findByUserId(user.getId())
                .orElseGet(() -> UserOAuthToken.builder().user(user).build());
        token.setAccessToken(accessToken);
        token.setTokenExpiry(LocalDateTime.now(ZoneOffset.UTC).plusMinutes(55)); // Google tokens last ~60 min
        userOAuthTokenRepository.save(token);

        try {
            calendarAutoSetupService.autoSetupCalendar(user, accessToken);
        } catch (Exception e) {
            log.warn("[GmailService] Calendar auto-setup after token upsert failed (non-fatal): {}", e.getMessage());
        }
    }

    /**
     * Resolves a valid access token for a user.
     * Returns null if no token is available (scheduler should skip this user).
     */
    public String resolveAccessToken(User user) {
        return userOAuthTokenRepository.findByUserId(user.getId())
                .map(UserOAuthToken::getAccessToken)
                .orElse(null);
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

        String htmlBody = req.getBodyHtml();
        if (htmlBody == null || htmlBody.isBlank()) {
            htmlBody = convertTextToHtml(req.getBody());
        }
        htmlBody = htmlSanitizerService.sanitize(htmlBody);

        // Wrap the sanitized fragment in a full HTML document with a CSS reset.
        // Sending a bare fragment causes Gmail, Outlook, and Apple Mail to apply
        // their own default margins/padding/line-height, which makes the signature
        // look different from one natively composed in Gmail. The reset below gives
        // every client the same baseline so the signature renders consistently.
        String fullHtmlDoc = "<!DOCTYPE html>" +
                "<html><head>" +
                "<meta charset=\"UTF-8\">" +
                "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">" +
                "<style>" +
                "body{margin:0;padding:0;font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#000;line-height:1.4;}" +
                "p{margin:0 0 8px 0;padding:0;}" +
                ".crm-signature p, .crm-signature td p, table td p{margin:0 0 2px 0;padding:0;line-height:1.35;}" +
                ".crm-signature{margin-top:14px;margin-bottom:0;padding:0;}" +
                "table{border-collapse:collapse;margin:0;padding:0;}" +
                "img{border:0;display:block;}" +
                "</style>" +
                "</head><body>" +
                htmlBody +
                "</body></html>";

        try {
            jakarta.mail.internet.MimeMultipart altMultipart = new jakarta.mail.internet.MimeMultipart("alternative");

            // 1. Plain text version
            jakarta.mail.internet.MimeBodyPart textPart = new jakarta.mail.internet.MimeBodyPart();
            textPart.setText(req.getBody() != null ? req.getBody() : "", "UTF-8", "plain");
            altMultipart.addBodyPart(textPart);

            // 2. Rich HTML version — use the fully-wrapped document for consistent rendering
            jakarta.mail.internet.MimeBodyPart htmlPart = new jakarta.mail.internet.MimeBodyPart();
            htmlPart.setContent(fullHtmlDoc, "text/html; charset=UTF-8");
            altMultipart.addBodyPart(htmlPart);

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
                        log.warn("[GmailService] Failed to attach file {}: {}", att.getFilename(), ex.getMessage(), ex);
                    }
                }

                email.setContent(mixedMultipart);
            } else {
                email.setContent(altMultipart);
            }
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
        if (mimeType.startsWith("multipart/") || mimeType.equals("text/plain") || mimeType.equals("text/html")) {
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
        String token = accessToken;
        if (token == null || token.isBlank()) {
            token = resolveAccessToken(user);
        }
        if (token == null || token.isBlank()) {
            throw new IllegalArgumentException("Google access token required to download attachment");
        }
        Gmail gmail = buildGmailClient(token);

        // 1. Try direct Gmail Attachments API
        if (attachmentId != null && !attachmentId.startsWith("part:") && !attachmentId.startsWith("att-")) {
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

        // 2. Fallback: fetch FULL message and extract attachment data from MIME parts
        try {
            com.google.api.services.gmail.model.Message msg = gmail.users().messages()
                    .get("me", gmailMessageId)
                    .setFormat("FULL")
                    .execute();

            byte[] found = findAttachmentBytesInPart(msg.getPayload(), attachmentId);
            if (found != null) {
                return found;
            }
        } catch (Exception ex) {
            log.warn("[GmailService] Error extracting attachment from message {}: {}", gmailMessageId, ex.getMessage());
        }

        throw new RuntimeException("Attachment data not found for id=" + attachmentId + " in message=" + gmailMessageId);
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
        if (targetMimeType.equalsIgnoreCase(part.getMimeType()) && part.getBody() != null && part.getBody().getData() != null) {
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


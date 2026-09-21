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

            // ── 2. Resolve RFC threading headers from DB ──────────────────────
            if (req.getReplyToGmailMessageId() != null && !req.getReplyToGmailMessageId().isBlank()) {
                EmailMessage parentMsg = emailMessageRepository
                        .findByGmailMessageId(req.getReplyToGmailMessageId())
                        .orElse(null);
                if (parentMsg != null && parentMsg.getRfcMessageId() != null) {
                    parentRfcMessageId = parentMsg.getRfcMessageId();
                    List<String> refIds = emailMessageRepository
                            .findByGmailThreadIdOrderBySentAtAsc(canonicalThreadId)
                            .stream()
                            .map(EmailMessage::getRfcMessageId)
                            .filter(Objects::nonNull)
                            .toList();
                    parentReferences = refIds.isEmpty() ? null : String.join(" ", refIds);
                    log.debug("[GmailService] RFC headers resolved from DB: inReplyTo={} references={}",
                            parentRfcMessageId, parentReferences);
                } else {
                    log.debug("[GmailService] Parent rfcMessageId not in DB for gmailMessageId={}, " +
                            "falling back to Gmail API", req.getReplyToGmailMessageId());
                    parentRfcMessageId = fetchRfcMessageId(gmail, req.getReplyToGmailMessageId());
                    parentReferences = fetchReferencesHeader(gmail, req.getReplyToGmailMessageId());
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

        // ── 5. Create CRM EMAIL activity ──────────────────────────────────────
        ActivityCreateRequest createReq = ActivityCreateRequest.builder()
                .activityType(ActivityType.EMAIL)
                .subject(req.getSubject())
                .body(req.getBody())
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
                .snippet(meta.snippet())
                .sentAt(LocalDateTime.now(ZoneOffset.UTC))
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
        Gmail gmail = buildGmailClient(accessToken);
        setupWatchInternal(user, gmail);
    }

    /** Idempotent variant — skips if watch is already active and not near expiry. */
    @Transactional
    public void setupWatchIfNeeded(User user, String accessToken, Gmail gmail)
            throws IOException, GeneralSecurityException {
        Optional<GmailWatchState> existing = gmailWatchStateRepository.findByUserId(user.getId());
        if (existing.isPresent()) {
            GmailWatchState state = existing.get();
            // Renew if expiry is within 48 hours or watch is inactive
            if (state.isWatchActive()
                    && state.getWatchExpiry().isAfter(LocalDateTime.now(ZoneOffset.UTC).plusHours(48))) {
                log.debug("[GmailService] Watch already active for userId={}, skipping setup", user.getId());
                return;
            }
        }
        setupWatchInternal(user, gmail);
    }

    private void setupWatchInternal(User user, Gmail gmail) throws IOException {
        WatchRequest watchRequest = new WatchRequest()
                .setTopicName(gmailWatchTopic)
                .setLabelIds(List.of("INBOX"));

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

        log.info("[GmailService] Gmail Watch set up for userId={} gmailEmail={} historyId={} expiry={}",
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
            throw new IllegalStateException(
                    "No valid access token for userId=" + state.getUser().getId()
                            + " — cannot process Gmail history");
        }

        Gmail gmail = buildGmailClient(accessToken);
        String lastProcessedHistoryId = state.getHistoryId();

        try {
            String finalHistoryId = fetchAndProcessHistory(gmail, lastProcessedHistoryId, state.getUser());
            // Only update cursor after full successful processing of all pages
            state.setHistoryId(finalHistoryId);
            gmailWatchStateRepository.save(state);
            log.info("[GmailService] History processed for gmailEmail={} newHistoryId={}",
                    gmailEmail, finalHistoryId);

        } catch (GoogleJsonResponseException e) {
            if (e.getStatusCode() == 404) {
                log.warn("[GmailService] historyId expired for gmailEmail={} — performing full resync", gmailEmail);
                performFullResync(state, gmail);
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
                    .setHistoryTypes(List.of("messageAdded"))
                    .setLabelId("INBOX") // Only process messages arriving in INBOX (inbound)
                    .setMaxResults(100L);
            if (pageToken != null) {
                request.setPageToken(pageToken);
            }

            ListHistoryResponse response = request.execute();

            if (response.getHistory() != null) {
                for (History history : response.getHistory()) {
                    if (history.getMessagesAdded() == null) continue;
                    for (HistoryMessageAdded added : history.getMessagesAdded()) {
                        String gmailMsgId = added.getMessage().getId();
                        String gmailThreadId = added.getMessage().getThreadId();

                        // THE GATE: only process if thread is already tracked in CRM
                        Optional<EmailThread> threadOpt =
                                emailThreadRepository.findByGmailThreadId(gmailThreadId);
                        if (threadOpt.isEmpty()) {
                            log.debug("[GmailService] Ignoring untracked gmailThreadId={}", gmailThreadId);
                            continue;
                        }

                        processInboundMessage(gmailMsgId, threadOpt.get(), gmail, user);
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
        // Dedup: skip if already stored
        if (emailMessageRepository.existsByGmailMessageId(gmailMessageId)) {
            log.debug("[GmailService] Duplicate inbound gmailMessageId={} — skipping", gmailMessageId);
            return;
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
            String subject = headers.getOrDefault("Subject", emailThread.getSubject());
            String rfcMessageId = headers.getOrDefault("Message-ID", "");
            String inReplyTo = headers.getOrDefault("In-Reply-To", "");
            String referencesHeader = headers.getOrDefault("References", "");

            // Parse sent time from internalDate (epoch ms)
            LocalDateTime sentAt = msg.getInternalDate() != null
                    ? LocalDateTime.ofInstant(Instant.ofEpochMilli(msg.getInternalDate()), ZoneOffset.UTC)
                    : LocalDateTime.now(ZoneOffset.UTC);

            // Load thread associations (inherited — never re-derived)
            List<AssociationRef> associationRefs = buildAssociationRefsFromThread(emailThread);

            // Extract clean body & strip signatures/footers
            String cleanBody = extractCleanBody(msg);

            // Create CRM EMAIL activity
            ActivityCreateRequest createReq = ActivityCreateRequest.builder()
                    .activityType(ActivityType.EMAIL)
                    .subject(subject)
                    .body(cleanBody)
                    .activityDate(sentAt)
                    .emailFrom(fromAddress)
                    .emailTo(toAddresses)
                    .emailCc(ccAddresses)
                    .gmailMessageId(gmailMessageId)
                    .gmailThreadId(emailThread.getGmailThreadId())
                    .emailDirection("RECEIVED")
                    .associations(associationRefs)
                    .build();

            ActivityResponse activity = activityService.create(createReq, null);
            Activity activityEntity = activityRepository.findById(activity.getId())
                    .orElseThrow(() -> new IllegalStateException("Activity not found: " + activity.getId()));

            // Persist email_message (authoritative record)
            emailMessageRepository.saveAndFlush(EmailMessage.builder()
                    .thread(emailThread)
                    .activity(activityEntity)
                    .gmailMessageId(gmailMessageId)
                    .gmailThreadId(emailThread.getGmailThreadId())
                    .rfcMessageId(rfcMessageId)
                    .inReplyTo(inReplyTo)
                    .referencesHeader(referencesHeader)
                    .direction("RECEIVED")
                    .fromAddress(fromAddress)
                    .toAddresses(toAddresses)
                    .ccAddresses(ccAddresses)
                    .snippet(cleanBody)
                    .sentAt(sentAt)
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
        try {
            com.google.api.services.gmail.model.Thread gmailThread = gmail.users().threads()
                    .get("me", emailThread.getGmailThreadId())
                    .setFormat("METADATA")
                    .execute();

            if (gmailThread.getMessages() == null) return;

            for (com.google.api.services.gmail.model.Message msg : gmailThread.getMessages()) {
                String gmailMsgId = msg.getId();
                if (!emailMessageRepository.existsByGmailMessageId(gmailMsgId)) {
                    log.info("[GmailService] Reconciliation: found missing gmailMessageId={} in thread={}",
                            gmailMsgId, emailThread.getGmailThreadId());
                    processInboundMessage(gmailMsgId, emailThread, gmail, user);
                }
            }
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
            // CRITICAL: set threadId if available
            if (isReply && req.getReplyToGmailThreadId() != null) {
                message.setThreadId(req.getReplyToGmailThreadId());
            }

            log.debug("[GmailService] Sending MIME: isReply={} parentRfcMessageId={} threadId={}",
                    isReply, parentRfcMessageId, req.getReplyToGmailThreadId());

            try {
                return gmail.users().messages().send("me", message).execute();
            } catch (GoogleJsonResponseException e) {
                // When sending a reply from a different user mailbox where threadId does not exist (404),
                // retry without setting threadId on the Message object; Gmail will automatically thread
                // the email based on the RFC In-Reply-To and References headers in the MIME message.
                if (e.getStatusCode() == 404 && message.getThreadId() != null) {
                    log.info("[GmailService] threadId={} not found in sender's mailbox (404). Retrying send without threadId relying on RFC headers",
                            req.getReplyToGmailThreadId());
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
        email.setText(req.getBody(), "UTF-8");

        // ── Threading headers — REQUIRED for Gmail to place reply in correct thread ──
        if (isReply && parentRfcMessageId != null) {
            email.setHeader("In-Reply-To", parentRfcMessageId);
            // References = parent's References chain + parent's Message-ID
            String references = (parentReferences != null && !parentReferences.isBlank())
                    ? parentReferences + " " + parentRfcMessageId
                    : parentRfcMessageId;
            email.setHeader("References", references);
        }

        return email;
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

    /** Fetches the RFC2822 Message-ID header of a Gmail message by its Gmail message ID. */
    private String fetchRfcMessageId(Gmail gmail, String gmailMessageId) {
        try {
            Message msg = gmail.users().messages().get("me", gmailMessageId)
                    .setFormat("METADATA")
                    // Request both casings — Gmail API may return either
                    .setMetadataHeaders(List.of("Message-ID", "Message-Id"))
                    .execute();
            Map<String, String> headers = parseHeaders(
                    msg.getPayload() != null ? msg.getPayload().getHeaders() : null);
            // Case-insensitive get (map already case-insensitive, but belt-and-suspenders)
            String rfcId = headers.get("message-id");
            log.debug("[GmailService] fetchRfcMessageId gmailMessageId={} rfcMessageId={}",
                    gmailMessageId, rfcId);
            return rfcId;
        } catch (IOException e) {
            log.warn("[GmailService] Could not fetch RFC Message-ID for gmailMessageId={}: {}",
                    gmailMessageId, e.getMessage());
            return null;
        }
    }

    /** Fetches the References header of a Gmail message. */
    private String fetchReferencesHeader(Gmail gmail, String gmailMessageId) {
        try {
            Message msg = gmail.users().messages().get("me", gmailMessageId)
                    .setFormat("METADATA")
                    .setMetadataHeaders(List.of("References"))
                    .execute();
            Map<String, String> headers = parseHeaders(
                    msg.getPayload() != null ? msg.getPayload().getHeaders() : null);
            return headers.getOrDefault("References", null);
        } catch (IOException e) {
            return null;
        }
    }

    /**
     * Fetches key metadata of the just-sent message from Gmail API:
     * the RFC2822 Message-ID header and the Gmail snippet.
     */
    private MessageMetadata fetchMessageMetadata(Gmail gmail, String messageId) {
        try {
            Message msg = gmail.users().messages()
                    .get("me", messageId)
                    .setFormat("METADATA")
                    // Request both casings — Gmail API may return either
                    .setMetadataHeaders(List.of("Message-ID", "Message-Id"))
                    .execute();
            Map<String, String> headers = parseHeaders(
                    msg.getPayload() != null ? msg.getPayload().getHeaders() : null);
            String rfcId = headers.get("message-id"); // map is case-insensitive
            log.debug("[GmailService] fetchMessageMetadata messageId={} rfcMessageId={} snippet={}",
                    messageId, rfcId, msg.getSnippet() != null
                            ? msg.getSnippet().substring(0, Math.min(40, msg.getSnippet().length()))
                            : null);
            return new MessageMetadata(rfcId, msg.getSnippet());
        } catch (IOException e) {
            log.warn("[GmailService] Could not fetch metadata for messageId={}: {}", messageId, e.getMessage());
            return new MessageMetadata(null, null);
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
    private record MessageMetadata(String rfcMessageId, String snippet) {}

    // ─────────────────────────────────────────────────────────────────────────
    // Inbound Body Extraction & Smart Signature Stripping
    // ─────────────────────────────────────────────────────────────────────────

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


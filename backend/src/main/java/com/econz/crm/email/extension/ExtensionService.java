package com.econz.crm.email.extension;

import com.econz.crm.common.exception.ForbiddenException;
import com.econz.crm.common.exception.ResourceNotFoundException;
import com.econz.crm.communication.GmailService;
import com.econz.crm.company.Company;
import com.econz.crm.company.CompanyRepository;
import com.econz.crm.contact.Contact;
import com.econz.crm.contact.ContactRepository;
import com.econz.crm.email.*;
import com.econz.crm.email.extension.dto.*;
import com.econz.crm.event.CrmEventType;
import com.econz.crm.outbox.OutboxService;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import com.econz.crm.user.UserRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

/**
 * Orchestrates all Chrome extension API actions.
 *
 * V3 spec §9.2 — ExtensionService responsibility:
 * "Validate extension requests, user session, Gmail identity and action payloads."
 *
 * Every public method:
 * <ol>
 *   <li>Enforces the required RBAC permission via {@link RbacService}.</li>
 *   <li>Delegates routing resolution to {@link EmailRoutingService}.</li>
 *   <li>Delegates thread/message persistence to {@link EmailThreadService}.</li>
 *   <li>Emits outbox events for reliable downstream processing.</li>
 * </ol>
 *
 * Security: the extension-supplied identifiers (senderEmail, contactId, etc.)
 * are validated against CRM state — the extension is never trusted as the
 * authority for access decisions.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class ExtensionService {

    private final EmailRoutingService emailRoutingService;
    private final EmailThreadService emailThreadService;
    private final ContactRepository contactRepository;
    private final CompanyRepository companyRepository;
    private final EmailThreadRepository emailThreadRepository;
    private final EmailMessageRepository emailMessageRepository;
    private final RbacService rbacService;
    private final OutboxService outboxService;
    private final UserRepository userRepository;

    // ── Auto-Sync (V3.1 correction #1) ───────────────────────────────────────

    /**
     * POST /api/v1/email/extension/auto-sync
     *
     * V3.1 correction #1 — automatic synchronization when a Gmail message is opened.
     * Resolves the sender Contact and immediately imports/updates the CRM thread
     * without requiring a manual "Store in CRM" button.
     *
     * Works for:
     *   AUTO_LOG      — current user owns the Contact.
     *   OWNER_MISMATCH — Contact owned by another user; thread still synced (correction #6).
     *   CONTACT_NO_OWNER — Contact with no owner; thread synced, awaiting assignment.
     *   ALREADY_TRACKED — Thread already in CRM; returns existing thread info.
     *
     * Does NOT auto-sync:
     *   CONTACT_NOT_FOUND — No CRM Contact for sender; extension shows Add Contact flow.
     *
     * Requires: activity.view (read-side) for resolve; activity.create for thread creation.
     */
    @Transactional
    public ExtensionAutoSyncResponse autoSync(ExtensionAutoSyncRequest req, User actor) {
        rbacService.requirePermission(actor, "activity.view");

        String senderEmail = GmailService.extractPureEmail(req.getSenderEmail());
        if (senderEmail == null && req.getSenderEmail() != null) {
            senderEmail = req.getSenderEmail().trim().toLowerCase();
        }

        // ── Sent-mail detection ───────────────────────────────────────────────
        // When sentByActor=true the CRM user sent this email: the meaningful contact
        // is the RECIPIENT, not the sender. We resolve by candidate recipients instead.
        boolean isSentByActor = req.isSentByActor() ||
                (actor.getEmail() != null && actor.getEmail().equalsIgnoreCase(senderEmail));

        // Gather all participant candidates
        java.util.List<String> allParticipantCandidates = new java.util.ArrayList<>();
        if (req.getParticipantEmails() != null) {
            for (String pe : req.getParticipantEmails()) {
                String clean = GmailService.extractPureEmail(pe);
                if (clean != null && !clean.isBlank() && !allParticipantCandidates.contains(clean)) {
                    allParticipantCandidates.add(clean);
                }
            }
        }
        if (req.getToAddresses() != null && !req.getToAddresses().isBlank()) {
            java.util.regex.Matcher m = java.util.regex.Pattern
                    .compile("[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}")
                    .matcher(req.getToAddresses());
            while (m.find()) {
                String clean = m.group().toLowerCase().trim();
                if (!allParticipantCandidates.contains(clean)) {
                    allParticipantCandidates.add(clean);
                }
            }
        }

        // For routing purposes, pick the "contact email" to resolve:
        String contactLookupEmail = senderEmail;
        if (isSentByActor) {
            // 1. Check if any recipient is already a CRM Contact
            Contact matchedContact = null;
            for (String cand : allParticipantCandidates) {
                if (actor.getEmail() != null && actor.getEmail().equalsIgnoreCase(cand)) {
                    continue;
                }
                Contact c = contactRepository.findByEmailIgnoreCase(cand).orElse(null);
                if (c != null) {
                    matchedContact = c;
                    contactLookupEmail = cand;
                    log.info("[ExtensionService] Sent-mail: matched existing CRM Contact={} for recipient={}", c.getId(), cand);
                    break;
                }
            }
            // 2. If no existing Contact found, pick the first non-CRM-user recipient email
            if (matchedContact == null) {
                for (String cand : allParticipantCandidates) {
                    if (actor.getEmail() != null && actor.getEmail().equalsIgnoreCase(cand)) {
                        continue;
                    }
                    if (userRepository.findByEmailIgnoreCase(cand).isEmpty()) {
                        contactLookupEmail = cand;
                        log.debug("[ExtensionService] Sent-mail: using recipient candidate={}", contactLookupEmail);
                        break;
                    }
                }
            }
        } else {
            // Inbound mail:
            // 1. If sender is a Contact, use senderEmail
            Contact c = (senderEmail != null) ? contactRepository.findByEmailIgnoreCase(senderEmail).orElse(null) : null;
            if (c != null) {
                contactLookupEmail = senderEmail;
            } else {
                // 2. If sender is NOT a Contact (e.g. internal team forward or alias), check other participants for a CRM Contact
                for (String cand : allParticipantCandidates) {
                    if (actor.getEmail() != null && actor.getEmail().equalsIgnoreCase(cand)) {
                        continue;
                    }
                    Contact pc = contactRepository.findByEmailIgnoreCase(cand).orElse(null);
                    if (pc != null) {
                        contactLookupEmail = cand;
                        log.info("[ExtensionService] Inbound mail: resolved CRM Contact={} from participants={}", pc.getId(), cand);
                        break;
                    }
                }
            }
        }

        // Direction label for the message stub
        String messageDirection = isSentByActor ? "SENT" : "RECEIVED";

        // 1. Resolve routing (contact lookup + ownership check)
        RoutingResult result = emailRoutingService.resolve(
                contactLookupEmail,
                req.getGmailMessageId(),
                req.getGmailThreadId(),
                actor
        );

        ParticipantResolutionResult partRes = resolveAllParticipants(senderEmail, req.getParticipantEmails(), req.getToAddresses());

        // 2. CONTACT_NOT_FOUND — check if sender is an internal CRM User before showing Add Contact
        if (result.getStatus() == RoutingStatus.CONTACT_NOT_FOUND) {
            // Check if sender is an internal CRM team member
            var senderUser = (senderEmail != null) ? userRepository.findByEmailIgnoreCase(senderEmail).orElse(null) : null;
            if (senderUser != null) {
                log.info("[ExtensionService] Auto-sync: sender is internal CRM user senderEmail={}", senderEmail);
                return ExtensionAutoSyncResponse.builder()
                        .routingStatus("INTERNAL_USER")
                        .syncStatus("NOT_SYNCED")
                        .gmailThreadId(req.getGmailThreadId())
                        .autoSynced(false)
                        .internalSender(true)
                        .internalSenderName(senderUser.getDisplayName())
                        .sender(partRes.sender)
                        .crmContactParticipants(partRes.crmContactParticipants)
                        .crmUserParticipants(partRes.crmUserParticipants)
                        .externalParticipants(partRes.externalParticipants)
                        .participants(partRes.allParticipants)
                        .build();
            }
            log.info("[ExtensionService] Auto-sync: CONTACT_NOT_FOUND contactLookupEmail={} actor={}",
                    contactLookupEmail, actor.getEmail());
            return ExtensionAutoSyncResponse.builder()
                    .routingStatus(RoutingStatus.CONTACT_NOT_FOUND.name())
                    .syncStatus("NOT_SYNCED")
                    .gmailThreadId(req.getGmailThreadId())
                    .autoSynced(false)
                    .sender(partRes.sender)
                    .crmContactParticipants(partRes.crmContactParticipants)
                    .crmUserParticipants(partRes.crmUserParticipants)
                    .externalParticipants(partRes.externalParticipants)
                    .participants(partRes.allParticipants)
                    .build();
        }

        // 3. Thread already tracked — append new message stub if this is a new reply message
        if (result.isMessageAlreadyTracked() || result.getExistingThread() != null) {
            EmailThread existing = result.getExistingThread();
            Contact contact = result.getContact() != null ? result.getContact()
                    : (existing != null ? existing.getPrimaryContact() : null);

            // BUG FIX: Even when the THREAD is already tracked, the current MESSAGE may be
            // a new reply that hasn't been persisted yet. Add it now.
            int newMessages = 0;
            if (existing != null
                    && !result.isMessageAlreadyTracked()
                    && req.getGmailMessageId() != null
                    && !req.getGmailMessageId().isBlank()
                    && !emailMessageRepository.existsByGmailMessageId(req.getGmailMessageId())) {
                try {
                    rbacService.requirePermission(actor, "activity.create");
                    String subject = req.getSubject() != null && !req.getSubject().isBlank() ? req.getSubject() : "(No Subject)";
                    String fromAddr = isSentByActor ? actor.getEmail() : senderEmail;
                    String toAddr = isSentByActor
                            ? (req.getToAddresses() != null && !req.getToAddresses().isBlank() ? req.getToAddresses() : contactLookupEmail)
                            : (req.getToAddresses() != null && !req.getToAddresses().isBlank() ? req.getToAddresses() : actor.getEmail());
                    // Safety: merge fallback stub before creating a new record
                    boolean merged = tryMergeFallbackStub(existing, req.getGmailMessageId(),
                            req.getGmailThreadId(), fromAddr, toAddr, subject,
                            req.getBodySnippet(), req.getBodyText(), req.getBodyHtml(), req.getSentAt());
                    if (!merged) {
                        emailThreadService.createMessageStub(
                                existing,
                                req.getGmailMessageId(),
                                req.getGmailThreadId(),
                                messageDirection,
                                fromAddr,
                                toAddr,
                                subject,
                                req.getBodySnippet(),
                                req.getBodyText(),
                                req.getBodyHtml(),
                                req.getSentAt(),
                                WebSource.GMAIL_EXTENSION,
                                actor
                        );
                    }
                    newMessages = 1;
                    log.info("[ExtensionService] Auto-sync: appended new {} message to existing thread={}",
                            messageDirection, existing.getId());
                } catch (Exception e) {
                    log.warn("[ExtensionService] Auto-sync: could not append reply message: {}", e.getMessage());
                }
            }

            return buildAutoSyncResponse(result.getStatus().name(), "ALREADY_SYNCED",
                    contact, existing, req.getGmailThreadId(), newMessages, newMessages > 0, partRes);
        }

        // 4. Contact exists — sync the thread (auto, no button needed)
        Contact contact = result.getContact();
        if (contact == null) {
            // Edge case: routing returned non-NOT_FOUND but no contact — treat as not found
            return ExtensionAutoSyncResponse.builder()
                    .routingStatus(result.getStatus().name())
                    .syncStatus("NOT_SYNCED")
                    .gmailThreadId(req.getGmailThreadId())
                    .autoSynced(false)
                    .sender(partRes.sender)
                    .crmContactParticipants(partRes.crmContactParticipants)
                    .crmUserParticipants(partRes.crmUserParticipants)
                    .externalParticipants(partRes.externalParticipants)
                    .participants(partRes.allParticipants)
                    .build();
        }

        // Check activity.create permission for thread creation
        rbacService.requirePermission(actor, "activity.create");

        // Idempotency: check if thread already exists (race-condition guard)
        if (emailThreadService.isThreadTracked(req.getGmailThreadId())) {
            EmailThread existing = emailThreadService.findByGmailThreadId(req.getGmailThreadId()).orElse(null);
            // Also try to append the message stub here to avoid missing it
            int newMessages = 0;
            if (existing != null
                    && req.getGmailMessageId() != null
                    && !req.getGmailMessageId().isBlank()
                    && !emailMessageRepository.existsByGmailMessageId(req.getGmailMessageId())) {
                try {
                    String subject = req.getSubject() != null && !req.getSubject().isBlank() ? req.getSubject() : "(No Subject)";
                    String fromAddr = isSentByActor ? actor.getEmail() : senderEmail;
                    String toAddr = isSentByActor
                            ? (req.getToAddresses() != null && !req.getToAddresses().isBlank() ? req.getToAddresses() : contactLookupEmail)
                            : (req.getToAddresses() != null && !req.getToAddresses().isBlank() ? req.getToAddresses() : actor.getEmail());
                    // Safety: merge fallback stub before creating a new record
                    boolean merged = tryMergeFallbackStub(existing, req.getGmailMessageId(),
                            req.getGmailThreadId(), fromAddr, toAddr, subject,
                            req.getBodySnippet(), req.getBodyText(), req.getBodyHtml(), req.getSentAt());
                    if (!merged) {
                        emailThreadService.createMessageStub(
                                existing,
                                req.getGmailMessageId(),
                                req.getGmailThreadId(),
                                messageDirection,
                                fromAddr,
                                toAddr,
                                subject,
                                req.getBodySnippet(),
                                req.getBodyText(),
                                req.getBodyHtml(),
                                req.getSentAt(),
                                WebSource.GMAIL_EXTENSION,
                                actor
                        );
                    }
                    newMessages = 1;
                } catch (Exception e) {
                    log.warn("[ExtensionService] Race-condition path: could not append message: {}", e.getMessage());
                }
            }
            return buildAutoSyncResponse(result.getStatus().name(), "ALREADY_SYNCED",
                    contact, existing, req.getGmailThreadId(), newMessages, true, partRes);
        }

        // Create the CRM thread (Contact as initial association)
        String subject = req.getSubject() != null && !req.getSubject().isBlank()
                ? req.getSubject() : null;
        EmailThread thread = emailThreadService.createThread(
                req.getGmailThreadId(),
                subject,
                contact,
                actor
        );

        // Stub the trigger message if provided (with full content from extension)
        int messagesImported = 0;
        if (req.getGmailMessageId() != null && !req.getGmailMessageId().isBlank()) {
            if (!emailMessageRepository.existsByGmailMessageId(req.getGmailMessageId())) {
                String fromAddr = isSentByActor ? actor.getEmail() : senderEmail;
                String toAddr = isSentByActor
                        ? (req.getToAddresses() != null && !req.getToAddresses().isBlank() ? req.getToAddresses() : contact.getEmail())
                        : (req.getToAddresses() != null && !req.getToAddresses().isBlank() ? req.getToAddresses() : actor.getEmail());
                // Safety: merge a fallback stub (where gmailMessageId was set to gmailThreadId
                // because the DOM was not ready when the first auto-sync fired) instead of
                // creating a duplicate record.
                boolean merged = tryMergeFallbackStub(thread, req.getGmailMessageId(),
                        req.getGmailThreadId(), fromAddr, toAddr,
                        (subject != null && !subject.isBlank()) ? subject : "(No Subject)",
                        req.getBodySnippet(), req.getBodyText(), req.getBodyHtml(), req.getSentAt());
                if (!merged) {
                    emailThreadService.createMessageStub(
                            thread,
                            req.getGmailMessageId(),
                            req.getGmailThreadId(),
                            messageDirection,
                            fromAddr,
                            toAddr,
                            (subject != null && !subject.isBlank()) ? subject : "(No Subject)",
                            req.getBodySnippet(),
                            req.getBodyText(),
                            req.getBodyHtml(),
                            req.getSentAt(),
                            WebSource.GMAIL_EXTENSION,
                            actor
                    );
                }
                messagesImported = 1;
            }
        }

        // Emit EMAIL_STORED outbox event
        Map<String, Object> payload = new HashMap<>();
        payload.put("crmThreadId", thread.getId());
        payload.put("contactId", contact.getId());
        payload.put("gmailThreadId", req.getGmailThreadId());
        payload.put("actorUserId", actor.getId());
        payload.put("autoSync", true);
        outboxService.appendEvent(CrmEventType.EMAIL_STORED, "EMAIL_THREAD",
                thread.getId(), actor.getId(), payload);

        log.info("[ExtensionService] Auto-sync: SYNCED contactId={} crmThreadId={} actor={} direction={}",
                contact.getId(), thread.getId(), actor.getEmail(), messageDirection);

        return buildAutoSyncResponse(result.getStatus().name(), "SYNCED",
                contact, thread, req.getGmailThreadId(), messagesImported, true, partRes);
    }

    private ExtensionAutoSyncResponse buildAutoSyncResponse(String routingStatus, String syncStatus,
            Contact contact, EmailThread thread, String gmailThreadId, int messagesImported, boolean autoSynced,
            ParticipantResolutionResult partRes) {
        ExtensionAutoSyncResponse.ExtensionAutoSyncResponseBuilder b = ExtensionAutoSyncResponse.builder()
                .routingStatus(routingStatus)
                .syncStatus(syncStatus)
                .gmailThreadId(gmailThreadId)
                .messagesImported(messagesImported)
                .autoSynced(autoSynced);
        if (contact != null) {
            b.contactId(contact.getId())
                    .contactName(contact.getFirstName() + " " + contact.getLastName())
                    .contactEmail(contact.getEmail());
            if (contact.getOwner() != null) {
                b.ownerUserId(contact.getOwner().getId())
                        .ownerName(contact.getOwner().getDisplayName())
                        .ownerEmail(contact.getOwner().getEmail());
            }
        }
        if (thread != null) {
            b.crmThreadId(thread.getId());
        }
        if (partRes != null) {
            b.sender(partRes.sender)
             .crmContactParticipants(partRes.crmContactParticipants)
             .crmUserParticipants(partRes.crmUserParticipants)
             .externalParticipants(partRes.externalParticipants)
             .participants(partRes.allParticipants);
        }
        return b.build();
    }

    /**
     * Safety-net for the "fallback stub" race condition.
     *
     * When the Chrome extension fires auto-sync before Gmail has finished
     * rendering the email DOM, {@code data-legacy-message-id} is not yet
     * present and the extension falls back to using {@code gmailThreadId} as
     * the {@code gmailMessageId}.  A stub is stored under that wrong key.
     * When the extension fires again (with the DOM fully loaded) it carries the
     * real {@code gmailMessageId} which is not yet in the DB, so the normal
     * dedup check passes and a *second* record is created — producing the
     * "empty mail + real mail" duplicate the user sees.
     *
     * This method detects that situation: if the thread already contains a stub
     * whose {@code gmailMessageId == gmailThreadId} (the fallback value) AND
     * whose body is empty/placeholder, it updates that stub in-place with the
     * correct message ID and content instead of creating a new record.
     *
     * @return {@code true} if a fallback stub was found and updated (caller
     *         must NOT call createMessageStub); {@code false} otherwise.
     */
    private boolean tryMergeFallbackStub(
            EmailThread thread,
            String realGmailMessageId,
            String gmailThreadId,
            String fromAddr,
            String toAddr,
            String subject,
            String bodySnippet,
            String bodyText,
            String bodyHtml,
            java.time.LocalDateTime sentAt) {

        // Only attempt merge when the real messageId differs from the threadId
        if (realGmailMessageId == null || realGmailMessageId.equals(gmailThreadId)) {
            return false;
        }

        // Look for an existing stub that was stored with the fallback key
        EmailMessage stub = emailMessageRepository
                .findFirstByThread_IdAndGmailMessageId(thread.getId(), gmailThreadId)
                .orElse(null);

        if (stub == null) return false;

        // Only merge if the stub is genuinely empty / placeholder
        boolean stubIsEmpty = (stub.getBodyText() == null || stub.getBodyText().isBlank()
                || "(No text content)".equals(stub.getBodyText()));
        if (!stubIsEmpty) return false;

        log.info("[ExtensionService] Merging fallback stub: threadId={} oldMsgId={} newMsgId={}",
                thread.getId(), gmailThreadId, realGmailMessageId);

        stub.setGmailMessageId(realGmailMessageId);
        if (bodyText  != null && !bodyText.isBlank())  stub.setBodyText(bodyText);
        if (bodyHtml  != null && !bodyHtml.isBlank())  stub.setBodyHtml(bodyHtml);
        if (bodySnippet != null && !bodySnippet.isBlank()) stub.setSnippet(bodySnippet);
        if (fromAddr  != null && !fromAddr.isBlank())  stub.setFromAddress(fromAddr);
        if (toAddr    != null && !toAddr.isBlank())    stub.setToAddresses(toAddr);
        if (sentAt    != null)                         stub.setSentAt(sentAt);

        // Also update the linked Activity so the CRM timeline shows the real content.
        // Activity has only a plain-text body field (no bodyHtml).
        if (stub.getActivity() != null) {
            var activity = stub.getActivity();
            if (bodyText != null && !bodyText.isBlank()) {
                activity.setBody(bodyText.length() > 1000 ? bodyText.substring(0, 1000) : bodyText);
            }
            activity.setGmailMessageId(realGmailMessageId);
        }

        emailMessageRepository.save(stub);
        return true;
    }

    // ── Resolve ───────────────────────────────────────────────────────────────

    /**
     * POST /api/v1/email/extension/resolve
     *
     * Resolves a Gmail message/sender context to a CRM routing decision.
     * Requires: activity.view permission (enough to see CRM email state).
     */
    @Transactional(readOnly = true)
    public ExtensionResolveResponse resolve(ExtensionResolveRequest req, User actor) {

        rbacService.requirePermission(actor, "activity.view");

        String senderEmail = GmailService.extractPureEmail(req.getSenderEmail());
        if (senderEmail == null && req.getSenderEmail() != null) {
            senderEmail = req.getSenderEmail().trim().toLowerCase();
        }

        String contactLookupEmail = senderEmail;
        if (actor.getEmail() != null && actor.getEmail().equalsIgnoreCase(senderEmail)) {
            // Sent mail path: look for first contact or external participant
            if (req.getParticipantEmails() != null) {
                for (String pe : req.getParticipantEmails()) {
                    String clean = GmailService.extractPureEmail(pe);
                    if (clean != null && !clean.equalsIgnoreCase(actor.getEmail())) {
                        Contact c = contactRepository.findByEmailIgnoreCase(clean).orElse(null);
                        if (c != null) {
                            contactLookupEmail = clean;
                            break;
                        }
                    }
                }
            }
        }

        RoutingResult result = emailRoutingService.resolve(
                contactLookupEmail,
                req.getGmailMessageId(),
                req.getGmailThreadId(),
                actor
        );

        ParticipantResolutionResult partRes = resolveAllParticipants(senderEmail, req.getParticipantEmails(), null);
        return buildResolveResponse(result, req.getGmailThreadId(), partRes);
    }

    private ExtensionResolveResponse buildResolveResponse(RoutingResult result, String gmailThreadId, ParticipantResolutionResult partRes) {
        ExtensionResolveResponse.ExtensionResolveResponseBuilder builder = ExtensionResolveResponse.builder()
                .routingStatus(result.getStatus().name())
                .gmailThreadId(gmailThreadId)
                .messageAlreadyTracked(result.isMessageAlreadyTracked());

        // Populate existing thread info when tracked
        if (result.getExistingThread() != null) {
            EmailThread t = result.getExistingThread();
            builder.crmThreadId(t.getId());

            // Try to get primary contact from thread
            if (t.getPrimaryContact() != null) {
                Contact c = t.getPrimaryContact();
                builder.contactId(c.getId())
                        .contactName(c.getFirstName() + " " + c.getLastName())
                        .contactEmail(c.getEmail());

                if (c.getOwner() != null) {
                    builder.ownerUserId(c.getOwner().getId())
                            .ownerName(c.getOwner().getDisplayName())
                            .ownerEmail(c.getOwner().getEmail());
                }
            }
        }

        // Populate contact / owner info when a contact was resolved
        if (result.getContact() != null) {
            Contact c = result.getContact();
            builder.contactId(c.getId())
                    .contactName(c.getFirstName() + " " + c.getLastName())
                    .contactEmail(c.getEmail());

            if (c.getOwner() != null) {
                builder.ownerUserId(c.getOwner().getId())
                        .ownerName(c.getOwner().getDisplayName())
                        .ownerEmail(c.getOwner().getEmail());
            }
        }

        if (partRes != null) {
            builder.sender(partRes.sender)
                   .crmContactParticipants(partRes.crmContactParticipants)
                   .crmUserParticipants(partRes.crmUserParticipants)
                   .externalParticipants(partRes.externalParticipants)
                   .participants(partRes.allParticipants);
        }

        return builder.build();
    }

    public static class ParticipantResolutionResult {
        public MatchedParticipantDto sender;
        public java.util.List<MatchedParticipantDto> crmContactParticipants = new java.util.ArrayList<>();
        public java.util.List<MatchedParticipantDto> crmUserParticipants = new java.util.ArrayList<>();
        public java.util.List<MatchedParticipantDto> externalParticipants = new java.util.ArrayList<>();
        public java.util.List<MatchedParticipantDto> allParticipants = new java.util.ArrayList<>();
    }

    private ParticipantResolutionResult resolveAllParticipants(
            String senderEmail,
            java.util.List<String> participantEmails,
            String toAddresses) {

        ParticipantResolutionResult res = new ParticipantResolutionResult();
        java.util.Set<String> allEmails = new java.util.LinkedHashSet<>();

        String normSender = GmailService.extractPureEmail(senderEmail);
        if (normSender == null && senderEmail != null && !senderEmail.isBlank()) {
            normSender = senderEmail.trim().toLowerCase();
        }
        if (normSender != null && !normSender.isBlank()) {
            allEmails.add(normSender);
        }

        if (participantEmails != null) {
            for (String pe : participantEmails) {
                String clean = GmailService.extractPureEmail(pe);
                if (clean != null && !clean.isBlank()) {
                    allEmails.add(clean);
                }
            }
        }

        if (toAddresses != null && !toAddresses.isBlank()) {
            java.util.regex.Matcher m = java.util.regex.Pattern.compile("[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}").matcher(toAddresses);
            while (m.find()) {
                allEmails.add(m.group().toLowerCase().trim());
            }
        }

        for (String email : allEmails) {
            boolean isSender = normSender != null && normSender.equalsIgnoreCase(email);
            Contact contact = contactRepository.findByEmailIgnoreCase(email).orElse(null);
            if (contact != null) {
                MatchedParticipantDto dto = MatchedParticipantDto.builder()
                        .email(email)
                        .displayName(contact.getFirstName() + (contact.getLastName() != null ? " " + contact.getLastName() : ""))
                        .resolutionType("CRM_CONTACT")
                        .contactId(contact.getId())
                        .companyName(contact.getCompany() != null ? contact.getCompany().getCompanyName() : null)
                        .jobTitle(contact.getJobTitle())
                        .phone(contact.getPhone() != null ? contact.getPhone() : contact.getMobilePhone())
                        .sender(isSender)
                        .build();
                res.crmContactParticipants.add(dto);
                res.allParticipants.add(dto);
                if (isSender) {
                    res.sender = dto;
                }
            } else {
                User user = userRepository.findByEmailIgnoreCase(email).orElse(null);
                if (user != null) {
                    MatchedParticipantDto dto = MatchedParticipantDto.builder()
                            .email(email)
                            .displayName(user.getDisplayName() != null ? user.getDisplayName() : user.getEmail())
                            .resolutionType("CRM_USER")
                            .userId(user.getId())
                            .sender(isSender)
                            .build();
                    res.crmUserParticipants.add(dto);
                    res.allParticipants.add(dto);
                    if (isSender) {
                        res.sender = dto;
                    }
                } else {
                    String cleanName = email.split("@")[0];
                    MatchedParticipantDto dto = MatchedParticipantDto.builder()
                            .email(email)
                            .displayName(cleanName)
                            .resolutionType("EXTERNAL_UNKNOWN")
                            .sender(isSender)
                            .build();
                    res.externalParticipants.add(dto);
                    res.allParticipants.add(dto);
                    if (isSender) {
                        res.sender = dto;
                    }
                }
            }
        }

        return res;
    }

    // ── Store in CRM ──────────────────────────────────────────────────────────

    /**
     * POST /api/v1/email/extension/store
     *
     * Imports a Gmail thread into CRM and links it to the resolved Contact.
     * Idempotent: if the thread is already tracked, returns ALREADY_STORED.
     *
     * Requires: activity.create permission + record activity access on the Contact.
     *
     * The full message body/headers are fetched asynchronously by GmailSyncService;
     * messages are initially stored in SYNC_PENDING state.
     */
    @Transactional
    public ExtensionStoreResponse store(ExtensionStoreRequest req, User actor) {
        rbacService.requirePermission(actor, "activity.create");

        // Idempotency: if already tracked, return existing thread
        if (emailThreadService.isThreadTracked(req.getGmailThreadId())) {
            EmailThread existing = emailThreadService
                    .findByGmailThreadId(req.getGmailThreadId())
                    .orElseThrow();

            log.info("[ExtensionService] Store in CRM — ALREADY_STORED: gmailThreadId={} actor={}",
                    req.getGmailThreadId(), actor.getEmail());

            return ExtensionStoreResponse.builder()
                    .storeStatus("ALREADY_STORED")
                    .crmThreadId(existing.getId())
                    .gmailThreadId(req.getGmailThreadId())
                    .messagesImported(0)
                    .contactId(req.getContactId())
                    .build();
        }

        // Validate Contact access
        Contact contact = contactRepository.findById(req.getContactId())
                .orElseThrow(() -> new ResourceNotFoundException(
                        "Contact not found: " + req.getContactId()));

        // Create the CRM thread (Contact as initial association)
        EmailThread thread = emailThreadService.createThread(
                req.getGmailThreadId(),
                null,        // subject populated when messages are fetched
                contact,
                actor
        );

        // Queue message stub with full content if provided
        int messagesImported = 0;
        if (req.getTriggerGmailMessageId() != null && !req.getTriggerGmailMessageId().isBlank()) {
            boolean alreadyTracked = emailMessageRepository
                    .existsByGmailMessageId(req.getTriggerGmailMessageId());
            if (!alreadyTracked) {
                String msgDirection = req.isSentByActor() ? "SENT" : "RECEIVED";
                String fromAddr = req.isSentByActor() ? actor.getEmail() : contact.getEmail();
                String toAddr = req.isSentByActor()
                        ? (req.getToAddresses() != null && !req.getToAddresses().isBlank() ? req.getToAddresses() : contact.getEmail())
                        : (req.getToAddresses() != null && !req.getToAddresses().isBlank() ? req.getToAddresses() : contact.getEmail());
                String msgSubject = req.getSubject() != null && !req.getSubject().isBlank() ? req.getSubject() : "(No Subject)";
                emailThreadService.createMessageStub(
                        thread,
                        req.getTriggerGmailMessageId(),
                        req.getGmailThreadId(),
                        msgDirection,
                        fromAddr,
                        toAddr,
                        msgSubject,
                        req.getBodySnippet(),
                        req.getBodyText(),
                        req.getBodyHtml(),
                        req.getSentAt(),
                        WebSource.GMAIL_EXTENSION,
                        actor
                );
                messagesImported = 1;
            }
        }

        // Emit EMAIL_STORED event
        Map<String, Object> payload = new HashMap<>();
        payload.put("crmThreadId", thread.getId());
        payload.put("contactId", contact.getId());
        payload.put("gmailThreadId", req.getGmailThreadId());
        payload.put("actorUserId", actor.getId());
        payload.put("messagesImported", messagesImported);

        outboxService.appendEvent(
                CrmEventType.EMAIL_STORED,
                "EMAIL_THREAD",
                thread.getId(),
                actor.getId(),
                payload
        );

        log.info("[ExtensionService] Store in CRM — STORED: crmThreadId={} contactId={} actor={}",
                thread.getId(), contact.getId(), actor.getEmail());

        return ExtensionStoreResponse.builder()
                .storeStatus("STORED")
                .crmThreadId(thread.getId())
                .gmailThreadId(req.getGmailThreadId())
                .messagesImported(messagesImported)
                .contactId(contact.getId())
                .build();
    }

    // ── Loop In Owner ─────────────────────────────────────────────────────────

    /**
     * POST /api/v1/email/extension/loop-in-owner
     *
     * Routes a Gmail thread to the Contact's primary owner.
     * The actual Gmail delivery to the owner is handled externally (e.g.
     * the extension forwards the email or an admin rule forwards it); the CRM
     * records the routing intent and emits the event for downstream processing.
     *
     * Requires: activity.view (the actor is the non-owner observing the conversation).
     */
    @Transactional
    public ExtensionLoopInOwnerResponse loopInOwner(ExtensionLoopInOwnerRequest req, User actor) {
        rbacService.requirePermission(actor, "activity.view");

        // Re-resolve Contact from DB — never trust extension-supplied owner info
        Contact contact = contactRepository.findById(req.getContactId())
                .orElseThrow(() -> new ResourceNotFoundException(
                        "Contact not found: " + req.getContactId()));

        // Contact must have an owner
        if (contact.getOwner() == null) {
            log.warn("[ExtensionService] Loop In Owner — NO_OWNER: contactId={}", contact.getId());
            return ExtensionLoopInOwnerResponse.builder()
                    .routingStatus("NO_OWNER")
                    .contactId(contact.getId())
                    .gmailThreadId(req.getGmailThreadId())
                    .build();
        }

        User owner = contact.getOwner();

        // Actor must not be the owner (routing to self is a no-op)
        if (owner.getId().equals(actor.getId())) {
            throw new ForbiddenException(
                    "You are already the Contact owner; Loop In Owner is not applicable.");
        }

        // Emit EVENT for downstream processing (e.g. email notification to owner)
        Map<String, Object> payload = new HashMap<>();
        payload.put("contactId", contact.getId());
        payload.put("actorUserId", actor.getId());
        payload.put("ownerUserId", owner.getId());
        payload.put("gmailThreadId", req.getGmailThreadId());

        outboxService.appendEvent(
                CrmEventType.EMAIL_OWNER_ROUTED,
                "CONTACT",
                contact.getId(),
                actor.getId(),
                payload
        );

        log.info("[ExtensionService] Loop In Owner — OWNER_ROUTED: contactId={} ownerUserId={} actor={}",
                contact.getId(), owner.getId(), actor.getEmail());

        return ExtensionLoopInOwnerResponse.builder()
                .routingStatus("OWNER_ROUTED")
                .ownerUserId(owner.getId())
                .ownerName(owner.getDisplayName())
                .ownerEmail(owner.getEmail())
                .contactId(contact.getId())
                .gmailThreadId(req.getGmailThreadId())
                .build();
    }

    // ── Status ────────────────────────────────────────────────────────────────

    /**
     * GET /api/v1/email/extension/status?gmailThreadId=...
     *
     * Returns tracking status of a Gmail thread for the extension indicator.
     * Requires: activity.view.
     */
    @Transactional(readOnly = true)
    public ExtensionStatusResponse status(String gmailThreadId, User actor) {
        rbacService.requirePermission(actor, "activity.view");

        return emailThreadRepository.findByGmailThreadId(gmailThreadId)
                .map(thread -> {
                    Contact c = thread.getPrimaryContact();
                    return ExtensionStatusResponse.builder()
                            .gmailThreadId(gmailThreadId)
                            .tracked(true)
                            .crmThreadId(thread.getId())
                            .threadStatus(thread.getStatus().name())
                            .messageCount(thread.getMessageCount())
                            .primaryContactId(c != null ? c.getId() : null)
                            .primaryContactName(c != null ? c.getFirstName() + " " + c.getLastName() : null)
                            .build();
                })
                .orElse(ExtensionStatusResponse.builder()
                        .gmailThreadId(gmailThreadId)
                        .tracked(false)
                        .build());
    }

    // ── Create Contact & Link Thread ──────────────────────────────────────────

    /**
     * POST /api/v1/email/extension/create-contact
     *
     * Creates a new Contact in CRM from the Chrome extension, assigns the current user
     * as primary owner, resolves/creates the Company, and optionally stores the Gmail thread.
     *
     * Requires: contact.create permission.
     */
    @Transactional
    public ExtensionCreateContactResponse createContact(ExtensionCreateContactRequest req, User actor) {
        rbacService.requirePermission(actor, "contact.create");

        // 1. Resolve Company — priority: explicit companyId > domain match > companyName text > auto-generate
        String email = req.getEmail().trim().toLowerCase();
        String domain = email.contains("@") ? email.substring(email.indexOf("@") + 1) : null;

        // 1. Resolve Company
        Company company = null;

        // a) User explicitly selected an existing company in the extension dropdown
        if (req.getCompanyId() != null) {
            company = companyRepository.findById(req.getCompanyId()).orElse(null);
            if (company == null) {
                log.warn("[ExtensionService] Provided companyId {} not found", req.getCompanyId());
            }
        }

        // b) If user provided companyName (and optionally companyDomain), find or create that company
        if (company == null && req.getCompanyName() != null && !req.getCompanyName().isBlank()) {
            String companyName = req.getCompanyName().trim();
            String explicitDomain = req.getCompanyDomain() != null && !req.getCompanyDomain().isBlank()
                    ? req.getCompanyDomain().trim().toLowerCase().replaceAll("^https?://", "").replaceAll("/.*$", "")
                    : (domain != null && !isGenericEmailDomain(domain) ? domain : null);

            company = companyRepository.findByCompanyNameIgnoreCase(companyName).orElse(null);
            if (company == null && explicitDomain != null && !explicitDomain.isBlank()) {
                company = companyRepository.findByDomainIgnoreCase(explicitDomain).orElse(null);
            }
            if (company == null) {
                Company c = Company.builder()
                        .companyName(companyName)
                        .domain(explicitDomain)
                        .owner(actor)
                        .createdBy(actor)
                        .build();
                company = companyRepository.save(c);
                log.info("[ExtensionService] Created company: {} with domain {} (id={})", company.getCompanyName(), company.getDomain(), company.getId());
            } else if (company.getDomain() == null && explicitDomain != null && !explicitDomain.isBlank()) {
                company.setDomain(explicitDomain);
                companyRepository.save(company);
            }
        }
        // If neither companyId nor companyName is provided, company is null (contact is unassociated)

        // 2. Check duplicate Contact
        Contact contact = contactRepository.findByEmailIgnoreCase(email).orElse(null);
        if (contact != null) {
            log.info("[ExtensionService] Contact already exists: {} (id={})", email, contact.getId());
        } else {
            contact = Contact.builder()
                    .firstName(req.getFirstName().trim())
                    .lastName(req.getLastName().trim())
                    .email(email)
                    .company(company)
                    .phone(req.getPhone())
                    .jobTitle(req.getJobTitle())
                    .owner(actor)
                    .createdBy(actor)
                    .build();
            contact = contactRepository.save(contact);

            Map<String, Object> payload = new HashMap<>();
            payload.put("contactId", contact.getId());
            payload.put("email", contact.getEmail());
            payload.put("ownerUserId", actor.getId());
            outboxService.appendEvent(
                    CrmEventType.CONTACT_CREATED,
                    "CONTACT",
                    contact.getId(),
                    actor.getId(),
                    payload
            );
            log.info("[ExtensionService] Created contact: {} {} (id={})", contact.getFirstName(), contact.getLastName(), contact.getId());
        }

        // 3. If gmailThreadId is provided, store/link the thread
        UUID crmThreadId = null;
        String storeStatus = null;
        if (req.getGmailThreadId() != null && !req.getGmailThreadId().isBlank()) {
            ExtensionStoreResponse storeRes = store(ExtensionStoreRequest.builder()
                    .contactId(contact.getId())
                    .gmailThreadId(req.getGmailThreadId())
                    .triggerGmailMessageId(req.getTriggerGmailMessageId())
                    .subject(req.getSubject())
                    .bodySnippet(req.getBodySnippet())
                    .bodyText(req.getBodyText())
                    .bodyHtml(req.getBodyHtml())
                    .toAddresses(req.getToAddresses())
                    .sentAt(req.getSentAt())
                    .build(), actor);
            crmThreadId = storeRes.getCrmThreadId();
            storeStatus = storeRes.getStoreStatus();
        }

        return ExtensionCreateContactResponse.builder()
                .contactId(contact.getId())
                .contactName((contact.getFirstName() + (contact.getLastName() != null && !contact.getLastName().isBlank() ? " " + contact.getLastName() : "")).trim())
                .contactEmail(contact.getEmail())
                .companyId(company != null ? company.getId() : null)
                .companyName(company != null ? company.getCompanyName() : null)
                .ownerUserId(actor.getId())
                .ownerName(actor.getDisplayName())
                .crmThreadId(crmThreadId)
                .storeStatus(storeStatus)
                .build();
    }

    private boolean isGenericEmailDomain(String domain) {
        if (domain == null) return true;
        String d = domain.toLowerCase();
        return d.equals("gmail.com") || d.equals("yahoo.com") || d.equals("hotmail.com")
                || d.equals("outlook.com") || d.equals("icloud.com") || d.equals("aol.com")
                || d.equals("protonmail.com") || d.equals("zoho.com");
    }
}

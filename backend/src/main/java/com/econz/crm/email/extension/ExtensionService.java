package com.econz.crm.email.extension;

import com.econz.crm.access.RecordAccessService;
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
import com.econz.crm.googleauth.GoogleReauthRequiredException;
import com.econz.crm.outbox.OutboxService;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import com.econz.crm.user.UserRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Chrome extension API actions.
 *
 * The extension only supplies CONTEXT (which email is open). It never carries mail content or Google tokens:
 * whenever a conversation has to be logged, the server reads the whole Gmail thread from the user's own mailbox with
 * the user's server-side Google connection and logs it through {@link EmailIngestionService} (idempotent, one CRM
 * message per real email, all matching Contacts associated).
 *
 * Methods here that talk to Google are deliberately NOT @Transactional (a transaction would hold a database
 * connection while waiting for Google); database steps use short transactions of their own.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class ExtensionService {

    private final EmailRoutingService emailRoutingService;
    private final EmailThreadService emailThreadService;
    private final ContactRepository contactRepository;
    private final com.econz.crm.contact.InternalContactPolicy internalContacts;
    private final CompanyRepository companyRepository;
    private final RbacService rbacService;
    private final OutboxService outboxService;
    private final UserRepository userRepository;
    private final GmailService gmailService;
    private final RecordAccessService recordAccessService;
    private final EmailThreadAccess threadAccess;
    private final TransactionTemplate tx;
    private final com.econz.crm.audit.AuditLogService auditLogService;
    private final com.econz.crm.contract.AccountManagerAssigner accountManagerAssigner;

    // ── Auto-Sync ─────────────────────────────────────────────────────────────

    /**
     * POST /api/v1/email/extension/auto-sync
     *
     * Called when a Gmail conversation is opened. If it involves a known Contact and is not yet fully logged (the push
     * notification normally got there first), the whole conversation is imported from the user's mailbox.
     * If nobody in it is a Contact, nothing is logged and the extension offers "Add Contact".
     */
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
        // 3. Somebody in the conversation is a Contact -> make sure the whole conversation is logged.
        Contact contact = result.getContact();
        if (contact == null && result.getExistingThread() != null) contact = result.getExistingThread().getPrimaryContact();
        if (contact == null) {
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

        String threadId = GmailService.normalizeGmailId(req.getGmailThreadId());
        String messageId = GmailService.normalizeGmailId(req.getGmailMessageId());
        boolean messageIdUsable = messageId != null && !messageId.isBlank() && !messageId.equals(threadId);
        boolean complete = emailThreadService.isThreadTracked(actor, threadId)
                && (!messageIdUsable || emailThreadService.isMessageKnown(actor, messageId));
        if (complete) {
            EmailThread existing = emailThreadService.findForMailbox(actor, threadId).orElse(null);
            return buildAutoSyncResponse(result.getStatus().name(), "ALREADY_SYNCED", contact,
                    existing != null ? existing.getId() : null, req.getGmailThreadId(), 0, true, partRes);
        }

        GmailService.ThreadImportSummary summary;
        try {
            summary = gmailService.importThread(actor, threadId, List.of());
        } catch (GoogleReauthRequiredException e) {
            return buildAutoSyncResponse(result.getStatus().name(), "RECONNECT_REQUIRED", contact, null,
                    req.getGmailThreadId(), 0, false, partRes);
        } catch (Exception e) {
            log.warn("[ExtensionService] Auto-sync import failed for gmailThreadId={} userId={}: {}", threadId, actor.getId(), e.getMessage());
            return buildAutoSyncResponse(result.getStatus().name(), "SYNC_FAILED", contact, null,
                    req.getGmailThreadId(), 0, false, partRes);
        }

        log.info("[ExtensionService] Auto-sync: contactId={} crmThreadId={} created={} existing={} actor={}",
                contact.getId(), summary.crmThreadId(), summary.created(), summary.alreadyInCrm(), actor.getEmail());
        return buildAutoSyncResponse(result.getStatus().name(), summary.created() > 0 ? "SYNCED" : "ALREADY_SYNCED",
                contact, summary.crmThreadId(), req.getGmailThreadId(), summary.created(), true, partRes);
    }

    private ExtensionAutoSyncResponse buildAutoSyncResponse(String routingStatus, String syncStatus,
            Contact contact, UUID crmThreadId, String gmailThreadId, int messagesImported, boolean autoSynced,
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
        if (crmThreadId != null) {
            b.crmThreadId(crmThreadId);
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
     * Imports the WHOLE Gmail conversation from the user's mailbox and links it to the given Contact.
     * Idempotent: messages that are already logged are linked, never duplicated.
     */
    public ExtensionStoreResponse store(ExtensionStoreRequest req, User actor) {
        rbacService.requirePermission(actor, "activity.create");

        Contact contact = contactRepository.findById(req.getContactId())
                .orElseThrow(() -> new ResourceNotFoundException("Contact not found: " + req.getContactId()));
        if (!recordAccessService.canActivityOnContact(actor, contact)) {
            throw new ForbiddenException("You do not have access to this Contact.");
        }
        return importConversation(actor, contact, req.getGmailThreadId());
    }

    private ExtensionStoreResponse importConversation(User actor, Contact contact, String gmailThreadId) {
        String threadId = GmailService.normalizeGmailId(gmailThreadId);
        GmailService.ThreadImportSummary summary;
        try {
            summary = gmailService.importThread(actor, threadId, List.of(contact));
        } catch (GoogleReauthRequiredException e) {
            return ExtensionStoreResponse.builder().storeStatus("RECONNECT_REQUIRED")
                    .gmailThreadId(gmailThreadId).contactId(contact.getId()).build();
        } catch (Exception e) {
            log.warn("[ExtensionService] Conversation import failed gmailThreadId={} contactId={} userId={}: {}",
                    threadId, contact.getId(), actor.getId(), e.getMessage());
            return ExtensionStoreResponse.builder().storeStatus("IMPORT_FAILED")
                    .gmailThreadId(gmailThreadId).contactId(contact.getId()).build();
        }

        boolean stored = summary.created() > 0;
        if (stored) {
            Map<String, Object> payload = new HashMap<>();
            payload.put("crmThreadId", summary.crmThreadId());
            payload.put("contactId", contact.getId());
            payload.put("gmailThreadId", threadId);
            payload.put("actorUserId", actor.getId());
            payload.put("messagesImported", summary.created());
            if (summary.crmThreadId() != null) {
                outboxService.appendEvent(CrmEventType.EMAIL_STORED, "EMAIL_THREAD",
                        summary.crmThreadId(), actor.getId(), payload);
            }
        }
        log.info("[ExtensionService] Conversation import: contactId={} crmThreadId={} created={} existing={} actor={}",
                contact.getId(), summary.crmThreadId(), summary.created(), summary.alreadyInCrm(), actor.getEmail());
        if (stored) {
            auditLogService.log(actor, "EMAIL_THREAD_IMPORTED", "EMAIL_THREAD", summary.crmThreadId(),
                    "Gmail conversation imported for " + contact.getFirstName() + " " + contact.getLastName() + ": " + summary.created() + " message(s)",
                    null, Map.of("contactId", contact.getId().toString(), "gmailThreadId", threadId,
                            "messagesImported", summary.created()), null);
        }

        return ExtensionStoreResponse.builder()
                .storeStatus(stored ? "STORED" : "ALREADY_STORED")
                .crmThreadId(summary.crmThreadId())
                .gmailThreadId(gmailThreadId)
                .messagesImported(summary.created())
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

        return emailThreadService.findForMailbox(actor, gmailThreadId)
                .filter(thread -> threadAccess.canAccess(actor, thread))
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
     * Creates a new Contact from an opened email (current user becomes owner, Company resolved or created), then
     * imports the WHOLE Gmail conversation onto that Contact. The Contact is created even if the import cannot run
     * (for example Google needs to be reconnected); the response says so and the import can be repeated.
     *
     * Requires: contact.create permission.
     */
    public ExtensionCreateContactResponse createContact(ExtensionCreateContactRequest req, User actor) {
        rbacService.requirePermission(actor, "contact.create");

        CreatedRecords created = tx.execute(status -> createContactRecords(req, actor));
        Contact contact = created.contact();
        Company company = created.company();

        UUID crmThreadId = null;
        String storeStatus = null;
        if (req.getGmailThreadId() != null && !req.getGmailThreadId().isBlank()) {
            ExtensionStoreResponse storeRes = importConversation(actor, contact, req.getGmailThreadId());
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

    private record CreatedRecords(Contact contact, Company company) {}

    private CreatedRecords createContactRecords(ExtensionCreateContactRequest req, User actor) {
        // Ground rule, checked first so nothing (not even a company) is created for an internal address.
        internalContacts.requireExternal(req.getEmail());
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
                accountManagerAssigner.assign(company, null, actor, false);
                log.info("[ExtensionService] Created company: {} with domain {} (id={})", company.getCompanyName(), company.getDomain(), company.getId());
                auditLogService.log(actor, "COMPANY_CREATED", "COMPANY", company.getId(),
                        "Company created from Gmail extension: " + company.getCompanyName(),
                        null, Map.of("companyName", company.getCompanyName(), "source", "GMAIL_EXTENSION"), null);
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
            auditLogService.log(actor, "CONTACT_CREATED", "CONTACT", contact.getId(),
                    "Contact created from Gmail extension: " + contact.getFirstName() + " " + contact.getLastName() + " (" + contact.getEmail() + ")",
                    null, Map.of("email", contact.getEmail(), "firstName", contact.getFirstName(),
                            "lastName", contact.getLastName() != null ? contact.getLastName() : "", "source", "GMAIL_EXTENSION"), null);
        }
        return new CreatedRecords(contact, company);
    }

    private boolean isGenericEmailDomain(String domain) {
        if (domain == null) return true;
        String d = domain.toLowerCase();
        return d.equals("gmail.com") || d.equals("yahoo.com") || d.equals("hotmail.com")
                || d.equals("outlook.com") || d.equals("icloud.com") || d.equals("aol.com")
                || d.equals("protonmail.com") || d.equals("zoho.com");
    }
}

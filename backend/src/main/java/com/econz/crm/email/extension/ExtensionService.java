package com.econz.crm.email.extension;

import com.econz.crm.common.exception.ForbiddenException;
import com.econz.crm.common.exception.ResourceNotFoundException;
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

        String senderEmail = req.getSenderEmail().trim().toLowerCase();

        // 1. Resolve routing (contact lookup + ownership check)
        RoutingResult result = emailRoutingService.resolve(
                senderEmail,
                req.getGmailMessageId(),
                req.getGmailThreadId(),
                actor
        );

        // 2. CONTACT_NOT_FOUND — check if sender is an internal CRM User before showing Add Contact
        if (result.getStatus() == RoutingStatus.CONTACT_NOT_FOUND) {
            // Check if sender is an internal CRM team member
            var senderUser = userRepository.findByEmailIgnoreCase(senderEmail).orElse(null);
            if (senderUser != null) {
                log.info("[ExtensionService] Auto-sync: sender is internal CRM user senderEmail={}", senderEmail);
                return ExtensionAutoSyncResponse.builder()
                        .routingStatus("INTERNAL_USER")
                        .syncStatus("NOT_SYNCED")
                        .gmailThreadId(req.getGmailThreadId())
                        .autoSynced(false)
                        .internalSender(true)
                        .internalSenderName(senderUser.getDisplayName())
                        .build();
            }
            log.info("[ExtensionService] Auto-sync: CONTACT_NOT_FOUND senderEmail={} actor={}",
                    senderEmail, actor.getEmail());
            return ExtensionAutoSyncResponse.builder()
                    .routingStatus(RoutingStatus.CONTACT_NOT_FOUND.name())
                    .syncStatus("NOT_SYNCED")
                    .gmailThreadId(req.getGmailThreadId())
                    .autoSynced(false)
                    .build();
        }

        // 3. Thread already tracked — return existing thread info
        if (result.isMessageAlreadyTracked() || result.getExistingThread() != null) {
            EmailThread existing = result.getExistingThread();
            Contact contact = result.getContact() != null ? result.getContact()
                    : (existing != null ? existing.getPrimaryContact() : null);
            return buildAutoSyncResponse(result.getStatus().name(), "ALREADY_SYNCED",
                    contact, existing, req.getGmailThreadId(), 0, false);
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
                    .build();
        }

        // Check activity.create permission for thread creation
        rbacService.requirePermission(actor, "activity.create");

        // Idempotency: check if thread already exists
        if (emailThreadService.isThreadTracked(req.getGmailThreadId())) {
            EmailThread existing = emailThreadService.findByGmailThreadId(req.getGmailThreadId()).orElse(null);
            return buildAutoSyncResponse(result.getStatus().name(), "ALREADY_SYNCED",
                    contact, existing, req.getGmailThreadId(), 0, true);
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
                String toAddr = req.getToAddresses() != null && !req.getToAddresses().isBlank() ? req.getToAddresses() : actor.getEmail();
                emailThreadService.createMessageStub(
                        thread,
                        req.getGmailMessageId(),
                        req.getGmailThreadId(),
                        "RECEIVED",
                        senderEmail,
                        toAddr,
                        (subject != null && !subject.isBlank()) ? subject : "(No Subject)",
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

        // Emit EMAIL_STORED outbox event
        Map<String, Object> payload = new HashMap<>();
        payload.put("crmThreadId", thread.getId());
        payload.put("contactId", contact.getId());
        payload.put("gmailThreadId", req.getGmailThreadId());
        payload.put("actorUserId", actor.getId());
        payload.put("autoSync", true);
        outboxService.appendEvent(CrmEventType.EMAIL_STORED, "EMAIL_THREAD",
                thread.getId(), actor.getId(), payload);

        log.info("[ExtensionService] Auto-sync: SYNCED contactId={} crmThreadId={} actor={}",
                contact.getId(), thread.getId(), actor.getEmail());

        return buildAutoSyncResponse(result.getStatus().name(), "SYNCED",
                contact, thread, req.getGmailThreadId(), messagesImported, true);
    }

    private ExtensionAutoSyncResponse buildAutoSyncResponse(String routingStatus, String syncStatus,
            Contact contact, EmailThread thread, String gmailThreadId, int messagesImported, boolean autoSynced) {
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

        RoutingResult result = emailRoutingService.resolve(
                req.getSenderEmail(),
                req.getGmailMessageId(),
                req.getGmailThreadId(),
                actor
        );

        return buildResolveResponse(result, req.getGmailThreadId());
    }

    private ExtensionResolveResponse buildResolveResponse(RoutingResult result, String gmailThreadId) {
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

        return builder.build();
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
                String toAddr = req.getToAddresses() != null && !req.getToAddresses().isBlank() ? req.getToAddresses() : contact.getEmail();
                String msgSubject = req.getSubject() != null && !req.getSubject().isBlank() ? req.getSubject() : "(No Subject)";
                emailThreadService.createMessageStub(
                        thread,
                        req.getTriggerGmailMessageId(),
                        req.getGmailThreadId(),
                        "RECEIVED",
                        contact.getEmail(),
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

        Company company = null;

        // a) User explicitly selected an existing company in the extension dropdown
        if (req.getCompanyId() != null) {
            company = companyRepository.findById(req.getCompanyId()).orElse(null);
            if (company == null) {
                log.warn("[ExtensionService] Provided companyId {} not found — falling back to domain/name lookup", req.getCompanyId());
            }
        }

        // b) Fall back to domain or name-based resolution
        if (company == null) {
            String companyName = req.getCompanyName();

            if (domain != null && !isGenericEmailDomain(domain)) {
                company = companyRepository.findByDomainIgnoreCase(domain).orElse(null);
            }

            if (company == null) {
                if (companyName == null || companyName.isBlank()) {
                    if (domain != null && !isGenericEmailDomain(domain)) {
                        companyName = capitalizeDomain(domain);
                    } else {
                        companyName = req.getFirstName() + " " + req.getLastName() + " (Individual)";
                    }
                }
                final String finalDomain = domain;
                company = Company.builder()
                        .companyName(companyName.trim())
                        .domain(finalDomain != null && !isGenericEmailDomain(finalDomain) ? finalDomain : null)
                        .owner(actor)
                        .createdBy(actor)
                        .build();
                company = companyRepository.save(company);
                log.info("[ExtensionService] Created company: {} (id={})", company.getCompanyName(), company.getId());
            }
        }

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
                .contactName(contact.getFirstName() + " " + contact.getLastName())
                .contactEmail(contact.getEmail())
                .companyId(company.getId())
                .companyName(company.getCompanyName())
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

    private String capitalizeDomain(String domain) {
        if (domain == null || domain.isBlank()) return "Organization";
        String base = domain.split("\\.")[0];
        if (base.isEmpty()) return "Organization";
        return Character.toUpperCase(base.charAt(0)) + base.substring(1);
    }
}

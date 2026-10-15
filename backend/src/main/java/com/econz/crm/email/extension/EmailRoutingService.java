package com.econz.crm.email.extension;

import com.econz.crm.communication.GmailService;
import com.econz.crm.contact.Contact;
import com.econz.crm.contact.ContactRepository;
import com.econz.crm.email.EmailMessageRepository;
import com.econz.crm.email.EmailThread;
import com.econz.crm.email.EmailThreadRepository;
import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Optional;

/**
 * Implements the V3 Contact Resolution Algorithm (spec §9.3).
 *
 * This service is the single authority for resolving a Gmail sender email
 * address to a CRM routing decision. It must be called before any store,
 * auto-log, or loop-in-owner action to ensure the decision is consistent.
 *
 * Algorithm (spec §9.3):
 * <ol>
 *   <li>Normalize the sender email address to lowercase.</li>
 *   <li>Check if the Gmail message is already tracked → ALREADY_TRACKED.</li>
 *   <li>Check if the Gmail thread is already tracked → ALREADY_TRACKED.</li>
 *   <li>Look up contacts.email with exact unique match (case-insensitive).</li>
 *   <li>No Contact found → CONTACT_NOT_FOUND.</li>
 *   <li>Contact found, owner_id == current user → AUTO_LOG.</li>
 *   <li>Contact found, owner_id is null → CONTACT_NO_OWNER.</li>
 *   <li>Contact found, owner_id differs → OWNER_MISMATCH.</li>
 * </ol>
 *
 * CRM permission and record-access checks are applied in the calling
 * layer ({@link ExtensionService}) which uses this result to gate actions.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class EmailRoutingService {

    private final ContactRepository contactRepository;
    private final EmailMessageRepository emailMessageRepository;
    private final EmailThreadRepository emailThreadRepository;
    private final EmailThreadService emailThreadService;

    /**
     * Resolve the routing decision for a Gmail message/sender combination.
     *
     * @param senderEmail    raw sender email from Gmail (will be normalized)
     * @param gmailMessageId Gmail message ID (dedup check)
     * @param gmailThreadId  Gmail thread ID (thread dedup check)
     * @param currentUser    the authenticated CRM user making the request
     * @return a {@link RoutingResult} with the decision and resolved entities
     */
    @Transactional(readOnly = true)
    public RoutingResult resolve(String senderEmail,
                                 String gmailMessageId,
                                 String gmailThreadId,
                                 User currentUser) {

        // Step 1 – normalize
        String normalized = normalize(senderEmail);
        log.debug("[EmailRouting] Resolving: senderEmail={} gmailMessageId={} gmailThreadId={} actor={}",
                normalized, gmailMessageId, gmailThreadId, currentUser.getEmail());

        // Step 2 – Contact lookup by exact normalized email
        Optional<Contact> contactOpt = contactRepository.findByEmailIgnoreCase(normalized);
        Contact contact = contactOpt.orElse(null);

        // Step 3 – check message-level dedup
        boolean messageTracked = false;
        if (gmailMessageId != null && !gmailMessageId.isBlank()) {
            messageTracked = emailThreadService.isMessageKnown(currentUser, gmailMessageId);
        }

        // Step 4 – check thread-level tracking
        Optional<EmailThread> existingThread = Optional.empty();
        if (gmailThreadId != null && !gmailThreadId.isBlank()) {
            existingThread = emailThreadService.findForMailbox(currentUser, gmailThreadId);
        }

        // If thread entity is present and has primary contact, use that if contact wasn't found by sender email
        if (contact == null && existingThread.isPresent() && existingThread.get().getPrimaryContact() != null) {
            contact = existingThread.get().getPrimaryContact();
        }

        if (messageTracked || existingThread.isPresent()) {
            log.debug("[EmailRouting] ALREADY_TRACKED: messageTracked={} threadPresent={} contactId={}",
                    messageTracked, existingThread.isPresent(), contact != null ? contact.getId() : null);
            return RoutingResult.builder()
                    .status(RoutingStatus.ALREADY_TRACKED)
                    .contact(contact)
                    .existingThread(existingThread.orElse(null))
                    .messageAlreadyTracked(messageTracked)
                    .build();
        }

        // Step 5 – no contact found in CRM
        if (contact == null) {
            log.debug("[EmailRouting] CONTACT_NOT_FOUND: email={}", normalized);
            return RoutingResult.builder()
                    .status(RoutingStatus.CONTACT_NOT_FOUND)
                    .contact(null)
                    .existingThread(null)
                    .messageAlreadyTracked(false)
                    .build();
        }

        // Step 6 – owner == current user → AUTO_LOG
        if (contact.getOwner() != null && currentUser != null && contact.getOwner().getId().equals(currentUser.getId())) {
            log.debug("[EmailRouting] AUTO_LOG: contactId={} ownedByCurrentUser={}", contact.getId(), currentUser.getId());
            return RoutingResult.builder()
                    .status(RoutingStatus.AUTO_LOG)
                    .contact(contact)
                    .existingThread(null)
                    .messageAlreadyTracked(false)
                    .build();
        }

        // Step 7 – no owner
        if (contact.getOwner() == null) {
            log.debug("[EmailRouting] CONTACT_NO_OWNER: contactId={}", contact.getId());
            return RoutingResult.builder()
                    .status(RoutingStatus.CONTACT_NO_OWNER)
                    .contact(contact)
                    .existingThread(null)
                    .messageAlreadyTracked(false)
                    .build();
        }

        // Step 8 – owned by another user (OWNER_MISMATCH)
        log.debug("[EmailRouting] OWNER_MISMATCH: contactId={} ownerId={} actorId={}",
                contact.getId(), contact.getOwner().getId(), currentUser != null ? currentUser.getId() : "null");
        return RoutingResult.builder()
                .status(RoutingStatus.OWNER_MISMATCH)
                .contact(contact)
                .existingThread(null)
                .messageAlreadyTracked(false)
                .build();
    }

    // ── Helper ────────────────────────────────────────────────────────────────

    /**
     * Normalize an email address: extract pure email from display-name format,
     * trim and lowercase. Delegates to GmailService's shared utility.
     */
    public static String normalize(String raw) {
        if (raw == null || raw.isBlank()) return raw;
        String extracted = GmailService.extractPureEmail(raw);
        return extracted != null ? extracted.toLowerCase().trim() : raw.toLowerCase().trim();
    }
}

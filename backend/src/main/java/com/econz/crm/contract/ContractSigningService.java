package com.econz.crm.contract;

import com.econz.crm.common.exception.ForbiddenException;
import com.econz.crm.common.exception.ResourceNotFoundException;
import com.lowagie.text.pdf.PdfReader;
import com.econz.crm.contract.dto.ContractDtos.ContractView;
import com.econz.crm.contract.dto.ContractDtos.SignatureRequest;
import com.econz.crm.notification.NotificationService;
import com.econz.crm.notification.NotificationType;
import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.Base64;
import java.util.List;
import java.util.UUID;

/**
 * Signing: Econz first, then the customer.
 *
 * <ol>
 *   <li>The Head of RevOps signs inside the CRM ({@link #signInternal}): APPROVED to INTERNAL_SIGNED.</li>
 *   <li>The contract is sent ({@link #send}): the customer gets an emailed link, and the account or renewal manager a
 *       copy. INTERNAL_SIGNED to SENT_FOR_SIGNATURE. Reminders can follow ({@link #remind}, and automatically).</li>
 *   <li>The customer opens the link, proves they own the email address with a one-time code, reads the document and
 *       signs ({@link #sign}). The contract completes, the finished document and certificate are made, the signed copy
 *       is emailed, and the renewal Deal is created.</li>
 * </ol>
 * The link, the code and the signing session are stored only as hashes. Customer emails go out through the Gmail of
 * the person who sent the contract.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class ContractSigningService {

    static final Duration LINK_VALID = Duration.ofDays(30);
    static final Duration CODE_VALID = Duration.ofMinutes(10);
    static final Duration SESSION_VALID = Duration.ofMinutes(30);
    static final Duration MIN_BETWEEN_CODES = Duration.ofSeconds(30);
    static final Duration MIN_BETWEEN_MANUAL_REMINDERS = Duration.ofHours(1);
    static final Duration REMINDER_EVERY = Duration.ofDays(3);
    static final int MAX_CODE_ATTEMPTS = 5;
    static final int MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
    /** Code emails per signing link per day. A new link (sender reminder) starts the count again. */
    static final int MAX_CODES_PER_WINDOW = 6;
    static final Duration CODE_WINDOW = Duration.ofHours(24);
    static final int MAX_AUTOMATIC_REMINDERS = 3;
    private static final int MAX_PNG_BYTES = 300_000;
    private static final SecureRandom RANDOM = new SecureRandom();

    /** What the customer sees before they sign in: enough to recognise the contract, nothing commercial. */
    public record PublicInfo(String state, String contractNumber, String title, ContractKind kind, String customerName,
                             String signerName, String maskedEmail, String senderName, int round) {}

    private final ContractService contractService;
    private final ContractRepository contracts;
    private final ContractDocumentService documents;
    private final ContractSignerRepository signers;
    private final ContractMailer mailer;
    private final ContractRenewalService renewals;
    private final NotificationService notifications;
    private final ContractCommentRepository comments;

    // ─── Documents for staff ───────────────────────────────────────────────────

    /** A downloadable file. */
    public record Download(String fileName, byte[] data) {}

    /** Draws the contract as it stands now (watermarked by its status) and keeps it with the other documents. */
    @Transactional
    public ContractDocument preview(UUID id, User actor) {
        Contract c = contractService.requireView(id, actor);
        return documents.generate(c, actor, "Preview");
    }

    @Transactional(readOnly = true)
    public Download download(UUID contractId, UUID documentId, User actor) {
        contractService.requireView(contractId, actor);
        ContractDocument d = documents.get(documentId);
        if (!d.getContractId().equals(contractId)) throw ResourceNotFoundException.of("Document", "id", documentId);
        return new Download(d.getFileName(), documents.bytes(documentId));
    }

    // ─── Econz signs ───────────────────────────────────────────────────────────

    @Transactional
    public ContractView signInternal(UUID id, SignatureRequest sig, User actor, String ip, String userAgent) {
        Contract c = contractService.requireView(id, actor);
        contractService.requireApprover(actor);
        if (c.getStatus() != ContractStatus.APPROVED) {
            throw new IllegalArgumentException("Only an approved contract can be signed for Econz.");
        }
        contractService.requireTransition(c, ContractStatus.INTERNAL_SIGNED);
        // the designation is printed under the signature, so nobody signs for Econz without one
        if (actor.getJobRole() == null || actor.getJobRole().isBlank()) {
            throw new IllegalArgumentException("Add your designation on your Profile before signing for Econz. It is printed under your name on the contract.");
        }
        Parsed parsed = parse(sig, actor.getDisplayName());

        ContractSigner signer = signers.findByContractIdAndRole(id, ContractSigner.Role.INTERNAL).orElseGet(ContractSigner::new);
        signer.setContractId(id);
        signer.setRole(ContractSigner.Role.INTERNAL);
        signer.setUserId(actor.getId());
        signer.setName(actor.getDisplayName());
        signer.setEmail(actor.getEmail());
        signer.setDesignation(actor.getJobRole().trim());
        applySignature(signer, parsed, ip, userAgent);
        signers.save(signer);

        contractService.changeStatus(c, ContractStatus.INTERNAL_SIGNED, actor, "Signed for Econz by " + actor.getDisplayName());
        // a contract revised after the customer's comments goes out as the next round; its document says so
        ContractDocument doc = documents.generate(c, actor, c.getReviewRound() > 0 ? "Signed by Econz, revised for round " + (c.getReviewRound() + 1) : "Signed by Econz");
        signer.setDocumentSha256(doc.getSha256());
        signers.save(signer);
        contractService.notifyOwner(c, actor, "Signed for Econz", c.getContractNumber() + " is signed by Econz and ready to send to the customer.");
        return contractService.toView(contracts.save(c), actor);
    }

    // ─── Sending and reminders ─────────────────────────────────────────────────

    @Transactional
    public ContractView send(UUID id, User actor) {
        Contract c = contractService.requireView(id, actor);
        if (!contractService.canSendOrRemind(actor, c)) throw new ForbiddenException("You do not have permission to send this contract.");
        if (c.getStatus() != ContractStatus.INTERNAL_SIGNED) {
            throw new IllegalArgumentException("Econz has to sign the contract before it can be sent to the customer.");
        }
        if (blank(c.getSignatoryEmail()) || blank(c.getSignatoryName())) {
            throw new IllegalArgumentException("The customer's signing authority needs a name and an email address.");
        }
        ContractDocument doc = documents.latestAt(id, ContractStatus.INTERNAL_SIGNED)
                .orElseGet(() -> documents.generate(c, actor, "Signed by Econz"));

        ContractSigner customer = freshCustomerSigner(c);
        String token = issueLink(customer);
        signers.save(customer);
        c.setSigningMethod(SigningMethod.ONLINE);

        c.setSigningSender(actor);
        c.setSentAt(now());
        c.setReviewRound(c.getReviewRound() + 1); // each time it goes to the customer is a review round
        contractService.changeStatus(c, ContractStatus.SENT_FOR_SIGNATURE, actor, "Sent for signature to " + customer.getEmail()
                + (c.getReviewRound() > 1 ? " (revised, round " + c.getReviewRound() + ")" : ""));

        // The customer's email must go out: if it cannot (Google not connected), nothing is changed.
        mailer.sendRequest(c, customer, token, customer.getTokenExpiresAt(), doc, documents.bytes(doc.getId()), actor, false);

        User manager = renewals.managerFor(c);
        if (manager != null && !manager.getId().equals(actor.getId())) {
            try {
                mailer.sendManagerCopy(c, customer, manager, actor);
                contractService.event(c, "MANAGER_NOTIFIED", c.getStatus(), c.getStatus(), actor, "Copy of the send emailed to " + manager.getDisplayName());
            } catch (Exception e) {
                log.warn("[Contracts] Manager copy for {} failed: {}", c.getContractNumber(), e.getMessage());
                contractService.event(c, "MANAGER_COPY_FAILED", c.getStatus(), c.getStatus(), actor, "The copy to " + manager.getDisplayName() + " could not be sent.");
            }
        }
        return contractService.toView(contracts.save(c), actor);
    }

    @Transactional
    public ContractView remind(UUID id, User actor) {
        Contract c = contractService.requireView(id, actor);
        boolean allowed = contractService.canSendOrRemind(actor, c)
                || (c.getSigningMethod() == SigningMethod.EXTERNAL && contractService.canUseExternalSigning(actor, c));
        if (!allowed) throw new ForbiddenException("You do not have permission to remind about this contract.");
        ContractSigner customer = pendingCustomer(c);
        if (customer.getLastReminderAt() != null && customer.getLastReminderAt().plus(MIN_BETWEEN_MANUAL_REMINDERS).isAfter(now())) {
            throw new IllegalArgumentException("A reminder was sent less than an hour ago.");
        }
        sendReminder(c, customer, c.getSigningSender() != null ? c.getSigningSender() : actor, actor, actor.getDisplayName());
        return contractService.toView(contracts.save(c), actor);
    }

    /** Called by the scheduled job: a reminder every few days, a few times, to customers who have not signed. */
    @Transactional
    public int sendDueReminders() {
        int sent = 0;
        for (ContractSigner s : signers.awaitingCustomer()) {
            if (s.getRemindersSent() >= MAX_AUTOMATIC_REMINDERS) continue;
            Contract c = contracts.findById(s.getContractId()).orElse(null);
            if (c == null) continue;
            LocalDateTime base = s.getLastReminderAt() != null ? s.getLastReminderAt() : c.getSentAt();
            if (base == null || base.plus(REMINDER_EVERY).isAfter(now())) continue;
            User sender = c.getSigningSender() != null ? c.getSigningSender() : c.getOwner();
            try {
                sendReminder(c, s, sender, null, "Automatic reminder");
                contracts.save(c);
                sent++;
            } catch (Exception e) {
                log.warn("[Contracts] Reminder for {} failed: {}", c.getContractNumber(), e.getMessage());
            }
        }
        return sent;
    }

    private void sendReminder(Contract c, ContractSigner customer, User sender, User actor, String by) {
        ContractDocument doc = documents.latestAt(c.getId(), ContractStatus.INTERNAL_SIGNED)
                .orElseThrow(() -> new IllegalStateException("The contract has no document to send."));
        if (c.getSigningMethod() == SigningMethod.EXTERNAL) {
            mailer.sendDocumentForSigning(c, customer, doc, documents.bytes(doc.getId()), sender, true);
        } else {
            String token = issueLink(customer); // the earlier link stops working: only the newest one is valid
            mailer.sendRequest(c, customer, token, customer.getTokenExpiresAt(), doc, documents.bytes(doc.getId()), sender, true);
        }
        customer.setRemindersSent(customer.getRemindersSent() + 1);
        customer.setLastReminderAt(now());
        signers.save(customer);
        contractService.event(c, "REMINDER_SENT", c.getStatus(), c.getStatus(), actor, by, "Reminder " + customer.getRemindersSent() + " emailed to " + customer.getEmail());
    }

    // ─── The customer signs in their own tool ──────────────────────────────────

    /**
     * Instead of the CRM's signing page the customer signs a clean PDF in whatever tool they use and sends it back. Possible
     * any time after Econz has signed, even after the signing link went out (the link then stops working). Open to the
     * company's account or renewal manager, administrators and contract managers; no RevOps confirmation is needed.
     *
     * @param emailCustomer true: the clean document is emailed to the customer now; false: the manager sends it themselves
     *                      (it is kept under the contract's documents)
     */
    @Transactional
    public ContractView switchToOwnTool(UUID id, boolean emailCustomer, User actor) {
        Contract c = contractService.requireView(id, actor);
        requireOwnToolAccess(c, actor);
        if (c.getSigningMethod() == SigningMethod.EXTERNAL) {
            throw new IllegalArgumentException("This contract is already being signed in the customer's own tool.");
        }
        boolean firstSend = c.getStatus() == ContractStatus.INTERNAL_SIGNED;
        if (!firstSend && c.getStatus() != ContractStatus.SENT_FOR_SIGNATURE) {
            throw new IllegalArgumentException("Econz has to sign the contract first, and it must not be completed yet.");
        }
        if (blank(c.getSignatoryEmail()) || blank(c.getSignatoryName())) {
            throw new IllegalArgumentException("The customer's signing authority needs a name and an email address.");
        }

        ContractDocument clean = documents.generateClean(c, actor, "For signing in the customer's own tool (no watermark)");
        ContractSigner customer = freshCustomerSigner(c);
        customer.setTokenHash(null); // the signing link, code and session stop working
        customer.setTokenExpiresAt(null);
        customer.setOtpHash(null);
        customer.setOtpExpiresAt(null);
        customer.setSessionHash(null);
        customer.setSessionExpiresAt(null);
        signers.save(customer);

        c.setSigningMethod(SigningMethod.EXTERNAL);
        if (emailCustomer || c.getSigningSender() == null) c.setSigningSender(actor);
        if (firstSend) {
            c.setSentAt(now());
            contractService.changeStatus(c, ContractStatus.SENT_FOR_SIGNATURE, actor, "Sent as a document for signing in the customer's own tool");
        } else {
            contractService.event(c, "SIGNING_METHOD_CHANGED", c.getStatus(), c.getStatus(), actor,
                    "Switched to the customer's own signing tool. The signing link no longer works.");
        }

        if (emailCustomer) {
            // If the email cannot go out (Google not connected), nothing is changed.
            mailer.sendDocumentForSigning(c, customer, clean, documents.bytes(clean.getId()), actor, false);
            contractService.event(c, "DOCUMENT_EMAILED", c.getStatus(), c.getStatus(), actor,
                    "The document was emailed to " + customer.getEmail() + " without a signing link");
        } else {
            contractService.event(c, "DOCUMENT_NOT_EMAILED", c.getStatus(), c.getStatus(), actor,
                    actor.getDisplayName() + " will send the document to the customer (it is under Documents)");
        }
        User manager = renewals.managerFor(c);
        if (firstSend && manager != null && !manager.getId().equals(actor.getId())) {
            trySend(c, "copy for the manager", () -> mailer.sendManagerCopy(c, customer, manager, actor));
        }
        return contractService.toView(contracts.save(c), actor);
    }

    /**
     * The customer's signed copy, uploaded by the manager. That completes the contract: there is no further confirmation.
     * The file is kept exactly as received and becomes the contract's final document.
     */
    @Transactional
    public ContractView uploadSignedCopy(UUID id, String fileName, byte[] file, User actor, String ip) {
        Contract c = contractService.requireView(id, actor);
        requireOwnToolAccess(c, actor);
        requireWaitingForOwnTool(c);
        validatePdf(file);
        ContractSigner customer = signers.findByContractIdAndRole(id, ContractSigner.Role.CUSTOMER)
                .orElseThrow(() -> new IllegalArgumentException("There is no pending customer signature."));

        ContractDocument doc = documents.storeUploaded(c, actor, "Signed copy from the customer's own signing tool", safeFileName(fileName, c), file);
        customer.setStatus(ContractSigner.Status.SIGNED);
        customer.setSignedAt(now());
        customer.setSignedIp(ip);
        String uploadedBy = "Signed copy uploaded in the CRM by " + actor.getDisplayName();
        customer.setSignedUserAgent(uploadedBy.length() > 500 ? uploadedBy.substring(0, 500) : uploadedBy);
        customer.setDocumentSha256(doc.getSha256());
        customer.setTokenHash(null);
        customer.setTokenExpiresAt(null);
        signers.save(customer);

        contractService.changeStatus(c, ContractStatus.CUSTOMER_SIGNED, actor,
                "Signed copy received from " + customer.getName() + ", uploaded by " + actor.getDisplayName());
        c.setCompletedAt(now());
        contractService.changeStatus(c, ContractStatus.COMPLETED, actor, "Both sides have signed (the customer used their own signing tool)");
        contractService.afterCompleted(c, actor);
        contracts.save(c);
        contractService.notifyOwner(c, actor, "Contract signed", actor.getDisplayName() + " uploaded the customer's signed copy of "
                + c.getContractNumber() + ". It is complete.");

        User manager = renewals.managerFor(c);
        if (manager != null && !manager.getId().equals(actor.getId())) {
            trySend(c, "signed copy for the manager", () -> mailer.sendSignedCopy(c, manager.getDisplayName(), manager.getEmail(), doc, file, actor, false));
        }
        return contractService.toView(c, actor);
    }

    /** The customer told their manager they will not sign. */
    @Transactional
    public ContractView recordCustomerDeclined(UUID id, String reason, User actor) {
        Contract c = contractService.requireView(id, actor);
        requireOwnToolAccess(c, actor);
        requireWaitingForOwnTool(c);
        String why = reason == null ? "" : reason.trim();
        if (why.isEmpty()) throw new IllegalArgumentException("Please say briefly why the customer is not signing.");
        String text = "Declined by the customer (recorded by " + actor.getDisplayName() + "): " + why;
        c.setRejectionReason(text.length() > 1000 ? text.substring(0, 1000) : text);
        contractService.changeStatus(c, ContractStatus.REJECTED, actor, "The customer declined to sign: " + why);
        contractService.notifyOwner(c, actor, "Customer declined to sign", c.getContractNumber() + ": " + why);
        return contractService.toView(contracts.save(c), actor);
    }

    private void requireOwnToolAccess(Contract c, User actor) {
        if (!contractService.canUseExternalSigning(actor, c)) {
            throw new ForbiddenException("Only the company's account manager, its renewal manager or an administrator can do this.");
        }
    }

    private void requireWaitingForOwnTool(Contract c) {
        if (c.getStatus() != ContractStatus.SENT_FOR_SIGNATURE || c.getSigningMethod() != SigningMethod.EXTERNAL) {
            throw new IllegalArgumentException("This only applies while the contract is waiting for a customer who signs in their own tool.");
        }
    }

    /** Only a readable PDF is accepted: size, header and a real parse, so a renamed file or a corrupt download is caught here. */
    static void validatePdf(byte[] file) {
        if (file == null || file.length == 0) throw new IllegalArgumentException("The file is empty.");
        if (file.length > MAX_UPLOAD_BYTES) throw new IllegalArgumentException("The file is larger than 15 MB.");
        int look = Math.min(file.length, 1024);
        String head = new String(file, 0, look, java.nio.charset.StandardCharsets.ISO_8859_1);
        if (!head.contains("%PDF-")) throw new IllegalArgumentException("That file is not a PDF.");
        try {
            PdfReader reader = new PdfReader(file);
            int pages = reader.getNumberOfPages();
            reader.close();
            if (pages < 1) throw new IllegalArgumentException("That PDF has no pages.");
        } catch (IllegalArgumentException e) {
            throw e;
        } catch (Exception e) {
            throw new IllegalArgumentException("That PDF could not be read. If it is password protected, remove the password and try again.");
        }
    }

    static String safeFileName(String given, Contract c) {
        String base = given == null ? "" : given.replace('\\', '/');
        base = base.substring(base.lastIndexOf('/') + 1).replaceAll("[^A-Za-z0-9._ -]", "_").trim();
        if (base.isEmpty() || base.equalsIgnoreCase(".pdf")) return c.getContractNumber() + "-signed.pdf";
        if (base.length() > 120) base = base.substring(base.length() - 120);
        return base.toLowerCase().endsWith(".pdf") ? base : base + ".pdf";
    }

    /** The customer's signer row, made or refreshed from what is on the contract, waiting to sign. */
    private ContractSigner freshCustomerSigner(Contract c) {
        ContractSigner customer = signers.findByContractIdAndRole(c.getId(), ContractSigner.Role.CUSTOMER).orElseGet(ContractSigner::new);
        customer.setContractId(c.getId());
        customer.setRole(ContractSigner.Role.CUSTOMER);
        customer.setName(c.getSignatoryName().trim());
        customer.setEmail(c.getSignatoryEmail().trim());
        customer.setDesignation(c.getSignatoryDesignation());
        customer.setStatus(ContractSigner.Status.PENDING);
        customer.setRemindersSent(0);
        customer.setLastReminderAt(null);
        return customer;
    }

    // ─── The customer, through the emailed link (no CRM account) ───────────────

    @Transactional
    public PublicInfo info(String token) {
        ContractSigner s = byToken(token);
        Contract c = contracts.findById(s.getContractId()).orElseThrow(() -> invalidLink());
        String state = stateOf(s, c);
        if ("READY".equals(state)) {
            s.setLastViewedAt(now());
            signers.save(s);
        }
        User sender = c.getSigningSender() != null ? c.getSigningSender() : c.getOwner();
        return new PublicInfo(state, c.getContractNumber(), c.getTitle(), c.getKind(), c.getCustomerName(), s.getName(),
                mask(s.getEmail()), sender == null ? null : sender.getDisplayName(), Math.max(1, c.getReviewRound()));
    }

    /** Emails a six-digit code to the signer. */
    @Transactional
    public void requestCode(String token) {
        ContractSigner s = byToken(token);
        Contract c = openContract(s);
        if (s.getOtpExpiresAt() != null && s.getOtpExpiresAt().minus(CODE_VALID).plus(MIN_BETWEEN_CODES).isAfter(now())) {
            throw new IllegalArgumentException("A code was just sent. Please wait a moment before asking for another.");
        }
        LocalDateTime t = now();
        if (s.getCodesWindowStartedAt() == null || s.getCodesWindowStartedAt().plus(CODE_WINDOW).isBefore(t)) {
            s.setCodesWindowStartedAt(t);
            s.setCodesSent(0);
        }
        if (s.getCodesSent() >= MAX_CODES_PER_WINDOW) {
            User who = c.getSigningSender() != null ? c.getSigningSender() : c.getOwner();
            throw new IllegalArgumentException("Too many codes have been requested for this link. Please try again tomorrow, or ask "
                    + (who == null ? "the sender" : who.getDisplayName()) + " at Econz to send you a new link.");
        }
        s.setCodesSent(s.getCodesSent() + 1);
        String code = String.format("%06d", RANDOM.nextInt(1_000_000));
        s.setOtpHash(ContractDocumentService.sha256(s.getId() + ":" + code));
        s.setOtpExpiresAt(now().plus(CODE_VALID));
        s.setOtpAttempts(0);
        signers.save(s);
        User sender = c.getSigningSender() != null ? c.getSigningSender() : c.getOwner();
        mailer.sendCode(c, s, code, sender);
    }

    /** Checks the code and opens a short signing session. Wrong guesses count even though the call fails. */
    @Transactional(noRollbackFor = IllegalArgumentException.class)
    public String verifyCode(String token, String code) {
        ContractSigner s = byToken(token);
        openContract(s);
        if (s.getOtpHash() == null || s.getOtpExpiresAt() == null || s.getOtpExpiresAt().isBefore(now())) {
            throw new IllegalArgumentException("That code has expired. Ask for a new one.");
        }
        if (s.getOtpAttempts() >= MAX_CODE_ATTEMPTS) {
            throw new IllegalArgumentException("Too many wrong codes. Ask for a new one.");
        }
        String given = ContractDocumentService.sha256(s.getId() + ":" + (code == null ? "" : code.trim()));
        if (!MessageDigest.isEqual(given.getBytes(), s.getOtpHash().getBytes())) {
            s.setOtpAttempts(s.getOtpAttempts() + 1);
            signers.save(s);
            int left = MAX_CODE_ATTEMPTS - s.getOtpAttempts();
            throw new IllegalArgumentException("That code is not right." + (left > 0 ? " You have " + left + " more tries." : " Ask for a new code."));
        }
        String session = randomToken();
        s.setSessionHash(ContractDocumentService.sha256(session));
        s.setSessionExpiresAt(now().plus(SESSION_VALID));
        s.setOtpHash(null);
        s.setOtpExpiresAt(null);
        s.setOtpAttempts(0);
        signers.save(s);
        return session;
    }

    /** The document the customer is asked to sign: the one Econz already signed. Needs the code to have been confirmed. */
    @Transactional
    public byte[] document(String token, String session) {
        ContractSigner s = byToken(token);
        Contract c = openContract(s);
        requireSession(s, session);
        ContractDocument doc = documents.latestAt(c.getId(), ContractStatus.INTERNAL_SIGNED).orElseThrow(() -> invalidLink());
        return documents.bytes(doc.getId());
    }

    @Transactional
    public void sign(String token, String session, SignatureRequest sig, boolean consent, String ip, String userAgent) {
        ContractSigner s = byToken(token);
        Contract c = openContract(s);
        requireSession(s, session);
        if (!consent) throw new IllegalArgumentException("Please confirm that you have read the document and agree to sign it.");
        Parsed parsed = parse(sig, s.getName());
        ContractDocument shown = documents.latestAt(c.getId(), ContractStatus.INTERNAL_SIGNED).orElseThrow(() -> invalidLink());

        applySignature(s, parsed, ip, userAgent);
        s.setDocumentSha256(shown.getSha256());
        // signing accepts the document as it is: comments the customer wrote but never sent are dropped
        comments.deleteAll(comments.findByContractIdAndAuthorSideAndPublishedFalse(c.getId(), ContractComment.Side.CUSTOMER));
        s.setTokenHash(null);
        s.setTokenExpiresAt(null);
        s.setSessionHash(null);
        s.setSessionExpiresAt(null);
        s.setOtpHash(null);
        signers.save(s);

        String who = s.getName() + " (customer)";
        User system = c.getSigningSender() != null ? c.getSigningSender() : c.getOwner();
        contractService.changeStatus(c, ContractStatus.CUSTOMER_SIGNED, null, who, "Signed by " + s.getName() + " for " + c.getCustomerName());
        c.setCompletedAt(now());
        contractService.changeStatus(c, ContractStatus.COMPLETED, null, who, "Both sides have signed");
        ContractDocument finalDoc = documents.generate(c, null, "Signed by both sides");
        contractService.afterCompleted(c, system);
        contracts.save(c);
        contractService.notifyOwner(c, null, "Contract signed", s.getName() + " signed " + c.getContractNumber() + ". It is complete.");

        // The signature stands even if an email cannot be sent.
        byte[] pdf = documents.bytes(finalDoc.getId());
        trySend(c, "signed copy for the customer", () -> mailer.sendSignedCopy(c, s.getName(), s.getEmail(), finalDoc, pdf, system, true));
        User manager = renewals.managerFor(c);
        if (manager != null) trySend(c, "signed copy for the manager", () -> mailer.sendSignedCopy(c, manager.getDisplayName(), manager.getEmail(), finalDoc, pdf, system, false));
    }

    /**
     * The customer chooses not to sign. The link stops working and the contract goes back to RevOps as Rejected with
     * the customer's reason, from where it can be reopened, changed and sent again. Needs the confirmed session, like
     * signing, so that only the person who owns the address can decline.
     */
    @Transactional
    public void decline(String token, String session, String reason) {
        ContractSigner s = byToken(token);
        Contract c = openContract(s);
        requireSession(s, session);
        String why = reason == null ? "" : reason.trim();
        if (why.isEmpty()) throw new IllegalArgumentException("Please tell us briefly why you are not signing.");
        // comments written before declining go with the decline, so Econz sees what the customer was looking at
        List<ContractComment> drafts = comments.findByContractIdAndAuthorSideAndPublishedFalse(c.getId(), ContractComment.Side.CUSTOMER);
        drafts.forEach(k -> k.setPublished(true));
        comments.saveAll(drafts);

        s.setTokenHash(null);
        s.setTokenExpiresAt(null);
        s.setSessionHash(null);
        s.setSessionExpiresAt(null);
        s.setOtpHash(null);
        s.setOtpExpiresAt(null);
        signers.save(s);

        String who = s.getName() + " (customer)";
        c.setRejectionReason("Declined by " + s.getName() + " (customer): " + why);
        contractService.changeStatus(c, ContractStatus.REJECTED, null, who, "Declined by the customer: " + why);
        contracts.save(c);

        User sender = c.getSigningSender() != null ? c.getSigningSender() : c.getOwner();
        contractService.notifyOwner(c, null, "Customer declined to sign", s.getName() + " declined to sign " + c.getContractNumber() + ": " + why);
        User manager = renewals.managerFor(c);
        if (manager != null && c.getOwner() != null && !manager.getId().equals(c.getOwner().getId())) {
            notifications.notify(manager, null, NotificationService.Draft.of(NotificationType.CONTRACT_UPDATED, "CONTRACT",
                    "Customer declined to sign", s.getName() + " declined to sign " + c.getContractNumber() + ": " + why,
                    c.getId(), c.getContractNumber(), NotificationService.linkFor("CONTRACT", c.getId())));
        }
        if (sender != null) trySend(c, "decline notice", () -> mailer.sendDeclined(c, s, why, sender, sender));
        if (manager != null && (sender == null || !manager.getId().equals(sender.getId()))) {
            trySend(c, "decline notice", () -> mailer.sendDeclined(c, s, why, manager, sender != null ? sender : manager));
        }
    }

    // ─── Helpers ───────────────────────────────────────────────────────────────

    private void trySend(Contract c, String what, Runnable send) {
        try {
            send.run();
        } catch (Exception e) {
            log.warn("[Contracts] Could not send the {} for {}: {}", what, c.getContractNumber(), e.getMessage());
            contractService.event(c, "EMAIL_FAILED", c.getStatus(), c.getStatus(), null, "System", "The " + what + " could not be emailed.");
        }
    }

    private ContractSigner pendingCustomer(Contract c) {
        if (c.getStatus() != ContractStatus.SENT_FOR_SIGNATURE) {
            throw new IllegalArgumentException("Only a contract that is waiting for the customer's signature can be reminded about.");
        }
        return signers.findByContractIdAndRole(c.getId(), ContractSigner.Role.CUSTOMER)
                .filter(s -> s.getStatus() == ContractSigner.Status.PENDING)
                .orElseThrow(() -> new IllegalArgumentException("There is no pending customer signature."));
    }

    /**
     * For the customer's review calls (reading the agreement as a page, commenting): the signer behind a link with a
     * confirmed session. Every call keeps the session alive for another 30 minutes, so a long read does not end it.
     */
    ContractSigner customerSession(String token, String session) {
        ContractSigner s = byToken(token);
        openContract(s);
        requireSession(s, session);
        s.setSessionExpiresAt(now().plus(SESSION_VALID));
        return signers.save(s);
    }

    /** The link, code and session stop working (the customer sent the contract back). Saved by the caller. */
    void closeLink(ContractSigner s) {
        s.setTokenHash(null);
        s.setTokenExpiresAt(null);
        s.setSessionHash(null);
        s.setSessionExpiresAt(null);
        s.setOtpHash(null);
        s.setOtpExpiresAt(null);
    }

    /** A new link for this signer, valid for 30 days. The previous link, code and session stop working. */
    String issueLink(ContractSigner s) {
        String token = randomToken();
        s.setTokenHash(ContractDocumentService.sha256(token));
        s.setTokenExpiresAt(now().plus(LINK_VALID));
        s.setOtpHash(null);
        s.setOtpExpiresAt(null);
        s.setOtpAttempts(0);
        s.setCodesSent(0);
        s.setCodesWindowStartedAt(null);
        s.setSessionHash(null);
        s.setSessionExpiresAt(null);
        return token;
    }

    private ContractSigner byToken(String token) {
        if (token == null || token.length() < 20) throw invalidLink();
        return signers.findByTokenHash(ContractDocumentService.sha256(token)).orElseThrow(() -> invalidLink());
    }

    /** READY, EXPIRED or UNAVAILABLE (cancelled, or no longer waiting for this person). */
    private String stateOf(ContractSigner s, Contract c) {
        if (s.getStatus() != ContractSigner.Status.PENDING || c.getStatus() != ContractStatus.SENT_FOR_SIGNATURE) return "UNAVAILABLE";
        if (s.getTokenExpiresAt() == null || s.getTokenExpiresAt().isBefore(now())) return "EXPIRED";
        return "READY";
    }

    private Contract openContract(ContractSigner s) {
        Contract c = contracts.findById(s.getContractId()).orElseThrow(() -> invalidLink());
        String state = stateOf(s, c);
        if ("EXPIRED".equals(state)) throw new IllegalArgumentException("This link has expired. Ask the sender for a new one.");
        if ("UNAVAILABLE".equals(state)) throw new IllegalArgumentException("This contract is no longer waiting for your signature.");
        return c;
    }

    private void requireSession(ContractSigner s, String session) {
        if (session == null || s.getSessionHash() == null || s.getSessionExpiresAt() == null || s.getSessionExpiresAt().isBefore(now())
                || !MessageDigest.isEqual(ContractDocumentService.sha256(session).getBytes(), s.getSessionHash().getBytes())) {
            throw new IllegalArgumentException("Please confirm your email with the code first.");
        }
    }

    private void applySignature(ContractSigner s, Parsed p, String ip, String userAgent) {
        s.setStatus(ContractSigner.Status.SIGNED);
        s.setSignatureType(p.type());
        s.setSignatureText(p.text());
        s.setSignaturePng(p.png());
        s.setSignedAt(now());
        s.setSignedIp(trim(ip, 64));
        s.setSignedUserAgent(trim(userAgent, 500));
    }

    private record Parsed(ContractSigner.SignatureType type, String text, byte[] png) {}

    /** A drawn or uploaded signature must be a real, reasonably small PNG (the page converts an uploaded image); a typed one is a name. */
    static Parsed parse(SignatureRequest sig, String fallbackName) {
        if (sig == null || sig.type() == null) throw new IllegalArgumentException("Add your signature.");
        if (sig.type() == ContractSigner.SignatureType.TYPED) {
            String name = blank(sig.typedName()) ? fallbackName : sig.typedName().trim();
            if (name == null || name.length() < 2) throw new IllegalArgumentException("Type your full name to sign.");
            return new Parsed(ContractSigner.SignatureType.TYPED, name, null);
        }
        boolean uploaded = sig.type() == ContractSigner.SignatureType.UPLOADED;
        String b64 = sig.pngBase64() == null ? "" : sig.pngBase64().trim();
        int comma = b64.indexOf(',');
        if (b64.startsWith("data:") && comma > 0) b64 = b64.substring(comma + 1);
        byte[] png;
        try {
            png = Base64.getMimeDecoder().decode(b64);
        } catch (IllegalArgumentException e) {
            throw new IllegalArgumentException(uploaded ? "The signature image could not be read. Please upload it again."
                    : "The drawn signature could not be read. Please draw it again.");
        }
        boolean isPng = png.length > 100 && (png[0] & 0xff) == 0x89 && png[1] == 'P' && png[2] == 'N' && png[3] == 'G';
        if (!isPng) throw new IllegalArgumentException(uploaded ? "Upload an image of your signature (PNG or JPG), or draw or type it instead."
                : "Draw your signature in the box, or type your name instead.");
        if (png.length > MAX_PNG_BYTES) throw new IllegalArgumentException(uploaded ? "The signature image is too large. Please use a smaller one."
                : "The drawn signature is too large. Please draw it again.");
        return new Parsed(sig.type(), blank(sig.typedName()) ? fallbackName : sig.typedName().trim(), png);
    }

    private static ResourceNotFoundException invalidLink() {
        return new ResourceNotFoundException("This signing link is not valid.");
    }

    private static String randomToken() {
        byte[] b = new byte[32];
        RANDOM.nextBytes(b);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(b);
    }

    private static LocalDateTime now() {
        return LocalDateTime.now(ZoneOffset.UTC);
    }

    private static String mask(String email) {
        if (email == null) return "";
        int at = email.indexOf('@');
        if (at < 2) return email;
        return email.charAt(0) + "***" + email.substring(at);
    }

    private static String trim(String s, int max) {
        return s == null ? null : (s.length() > max ? s.substring(0, max) : s);
    }

    private static boolean blank(String s) {
        return s == null || s.isBlank();
    }
}

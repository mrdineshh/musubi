package com.econz.crm.contract;

import com.econz.crm.common.exception.ForbiddenException;
import com.econz.crm.common.exception.ResourceNotFoundException;
import com.econz.crm.contract.agreement.AgreementSource;
import com.econz.crm.contract.agreement.AgreementTemplateService;
import com.econz.crm.contract.agreement.AgreementView;
import com.econz.crm.contract.agreement.ContractWording;
import com.econz.crm.contract.agreement.ContractWordingRepository;
import com.econz.crm.contract.dto.ContractDtos.ContractView;
import com.econz.crm.notification.NotificationService;
import com.econz.crm.notification.NotificationType;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import com.econz.crm.user.UserRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.*;

/**
 * Reviewing a contract with the customer, like comments in a Word document.
 *
 * <ol>
 *   <li>The customer opens the signing link and reads the agreement as a page. Instead of signing they can comment on any
 *       part of it (clause 3.2, a product in Schedule A1, a sentence they select) and send it back
 *       ({@link #requestChanges}). Until then their comments are drafts only they see. The contract becomes
 *       CHANGES_REQUESTED and the sender and the account manager are told.</li>
 *   <li>Econz replies in the CRM, resolves threads and adds comments of its own (or internal notes the customer never
 *       sees). Then either it sends the same document back unchanged ({@link #sendBack}), or it reopens the contract to
 *       change it (the contract fields, or this contract's own wording, see {@link #saveWording}), after which the contract
 *       is approved and signed again as usual before it goes back.</li>
 *   <li>Each time the contract goes to the customer is a new review round. Threads carry on across rounds; a thread on a
 *       part the new wording no longer has is shown as being about earlier wording.</li>
 * </ol>
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class ContractReviewService {

    static final int MAX_BODY = 4000;
    static final int MAX_QUOTE = 1000;

    private final ContractService contractService;
    private final ContractSigningService signing;
    private final ContractRepository contracts;
    private final ContractCommentRepository comments;
    private final ContractSignerRepository signers;
    private final ContractDocumentService documents;
    private final ContractWordingRepository wording;
    private final AgreementTemplateService templates;
    private final ContractRenewalService renewals;
    private final ContractMailer mailer;
    private final NotificationService notifications;
    private final ContractPdfRenderer renderer;
    private final UserRepository users;
    private final RbacService rbac;

    // ─── Views ─────────────────────────────────────────────────────────────────

    public record CommentView(UUID id, int round, String anchorKey, String anchorLabel, String quote, String body, String side,
                              String authorName, boolean internal, boolean draft, boolean mine, String status, String resolvedBy,
                              LocalDateTime resolvedAt, LocalDateTime createdAt, List<CommentView> replies) {}

    public record WordingVersion(UUID id, int version, String note, boolean backToTemplate, LocalDateTime createdAt, String createdBy,
                                 String body) {}

    /** What the contract's review page shows to Econz. */
    public record StaffReview(UUID contractId, String contractNumber, String title, String customerName, ContractKind kind,
                              ContractStatus status, String statusLabel, int round, List<AgreementView.Part> parts,
                              List<CommentView> threads, long openThreads, boolean canComment, boolean canSendBack, boolean canRevise,
                              boolean canEditWording, boolean ownWording, String templateName, String wordingText,
                              List<WordingVersion> wordingVersions, List<SignatureMark> signatures) {}

    /** What the customer's signing page shows. */
    public record CustomerReview(int round, List<AgreementView.Part> parts, List<CommentView> threads, int drafts,
                                 List<SignatureMark> signatures) {}

    /**
     * One side's signature, for the signature block of the page view (the same marks the PDF draws). The list is in the
     * block's column order: the customer, then Econz.
     *
     * @param type  DRAWN, TYPED or UPLOADED (null while unsigned)
     * @param text  the typed name, for a typed signature
     * @param image the drawn or uploaded signature as a data: URL (PNG)
     */
    public record SignatureMark(boolean signed, String type, String text, String image, LocalDateTime signedAt) {}

    // ─── Econz ─────────────────────────────────────────────────────────────────

    @Transactional
    public StaffReview review(UUID contractId, User actor) {
        Contract c = contractService.requireView(contractId, actor);
        AgreementSource source = templates.sourceFor(c);
        List<AgreementView.Part> parts = AgreementView.of(c, source, source.econzSigner(), source.econzSignerTitle());
        List<CommentView> threads = threads(c.getId(), false, null, actor.getId());
        long open = threads.stream().filter(t -> t.status().equals("OPEN")).count();
        List<WordingVersion> versions = wordingVersions(c.getId());
        boolean own = templates.customWording(c).isPresent();
        return new StaffReview(c.getId(), c.getContractNumber(), c.getTitle(), c.getCustomerName(), c.getKind(), c.getStatus(),
                c.getStatus().label(), c.getReviewRound(), parts, threads, open, canComment(actor, c),
                c.getStatus() == ContractStatus.CHANGES_REQUESTED && contractService.canSendOrRemind(actor, c),
                c.getStatus() == ContractStatus.CHANGES_REQUESTED && canRevise(actor, c),
                canEditWording(actor, c), own, templates.describe(c),
                own ? templates.customWording(c).orElse("") : templates.templateBody(c), versions, signatureMarks(c.getId()));
    }

    @Transactional
    public CommentView comment(UUID contractId, String anchorKey, String anchorLabel, String quote, String body, boolean internal, User actor) {
        Contract c = contractService.requireView(contractId, actor);
        requireCanComment(actor, c);
        ContractComment k = new ContractComment();
        k.setContractId(c.getId());
        k.setRound(Math.max(1, c.getReviewRound()));
        k.setAnchorKey(trim(anchorKey, 160));
        k.setAnchorLabel(trim(anchorLabel, 200));
        k.setQuote(trim(quote, MAX_QUOTE));
        k.setBody(requireBody(body));
        k.setAuthorSide(ContractComment.Side.ECONZ);
        k.setAuthorUserId(actor.getId());
        k.setAuthorName(actor.getDisplayName());
        k.setInternal(internal);
        k.setPublished(true);
        comments.save(k);
        return view(k, List.of(), actor.getId(), null);
    }

    @Transactional
    public CommentView reply(UUID contractId, UUID threadId, String body, boolean internal, User actor) {
        Contract c = contractService.requireView(contractId, actor);
        requireCanComment(actor, c);
        ContractComment root = requireThread(c, threadId);
        ContractComment k = new ContractComment();
        k.setContractId(c.getId());
        k.setParentId(root.getId());
        k.setRound(Math.max(1, c.getReviewRound()));
        k.setBody(requireBody(body));
        k.setAuthorSide(ContractComment.Side.ECONZ);
        k.setAuthorUserId(actor.getId());
        k.setAuthorName(actor.getDisplayName());
        k.setInternal(root.isInternal() || internal); // a reply in an internal thread stays internal
        k.setPublished(true);
        comments.save(k);
        if (root.getStatus() == ContractComment.Status.RESOLVED) reopenThread(root);
        return view(k, List.of(), actor.getId(), null);
    }

    @Transactional
    public void resolve(UUID contractId, UUID threadId, boolean resolved, User actor) {
        Contract c = contractService.requireView(contractId, actor);
        requireCanComment(actor, c);
        ContractComment root = requireThread(c, threadId);
        if (resolved) {
            root.setStatus(ContractComment.Status.RESOLVED);
            root.setResolvedBy(actor.getDisplayName());
            root.setResolvedAt(now());
            comments.save(root);
        } else {
            reopenThread(root);
        }
    }

    /** Econz deletes a comment it wrote (a thread goes with its replies). The customer's comments stay. */
    @Transactional
    public void delete(UUID contractId, UUID commentId, User actor) {
        Contract c = contractService.requireView(contractId, actor);
        requireCanComment(actor, c);
        ContractComment k = comments.findById(commentId).filter(x -> x.getContractId().equals(c.getId()))
                .orElseThrow(() -> ResourceNotFoundException.of("Comment", "id", commentId));
        if (k.getAuthorSide() != ContractComment.Side.ECONZ || !actor.getId().equals(k.getAuthorUserId())) {
            throw new ForbiddenException("You can only delete your own comments.");
        }
        if (k.getParentId() == null) {
            boolean customerReplied = comments.findByParentId(k.getId()).stream().anyMatch(r -> r.getAuthorSide() == ContractComment.Side.CUSTOMER);
            if (customerReplied) throw new IllegalArgumentException("The customer has replied to this comment, so it stays. Resolve it instead.");
            comments.deleteAll(comments.findByParentId(k.getId()));
        }
        comments.delete(k);
    }

    /**
     * The customer's comments are answered and nothing in the contract changes: the same document, already signed by
     * Econz, goes back with a new link for the next round.
     */
    @Transactional
    public ContractView sendBack(UUID contractId, User actor) {
        Contract c = contractService.requireView(contractId, actor);
        if (!contractService.canSendOrRemind(actor, c)) throw new ForbiddenException("You do not have permission to send this contract.");
        if (c.getStatus() != ContractStatus.CHANGES_REQUESTED) {
            throw new IllegalArgumentException("Only a contract the customer sent back with comments can be sent back to them.");
        }
        ContractSigner customer = signers.findByContractIdAndRole(c.getId(), ContractSigner.Role.CUSTOMER)
                .filter(s -> s.getStatus() == ContractSigner.Status.PENDING)
                .orElseThrow(() -> new IllegalArgumentException("There is no pending customer signature. Reopen the contract and send it again."));
        ContractDocument doc = documents.latestAt(c.getId(), ContractStatus.INTERNAL_SIGNED)
                .orElseThrow(() -> new IllegalArgumentException("The contract has no signed document to send. Reopen it and send it again."));

        long replies = comments.findByContractIdOrderByCreatedAtAsc(c.getId()).stream()
                .filter(k -> k.getAuthorSide() == ContractComment.Side.ECONZ && !k.isInternal() && k.getRound() == c.getReviewRound()).count();
        String token = signing.issueLink(customer);
        customer.setRemindersSent(0);
        customer.setLastReminderAt(null);
        signers.save(customer);
        c.setReviewRound(c.getReviewRound() + 1);
        c.setSigningSender(actor);
        c.setSentAt(now());
        contractService.changeStatus(c, ContractStatus.SENT_FOR_SIGNATURE, actor,
                "Sent back to " + customer.getEmail() + " unchanged, with " + replies + " " + (replies == 1 ? "reply" : "replies") + " (round " + c.getReviewRound() + ")");
        // If the email cannot go out (Google not connected), nothing is changed.
        mailer.sendReviewAnswered(c, customer, token, customer.getTokenExpiresAt(), doc, documents.bytes(doc.getId()), actor);
        contracts.save(c);
        return contractService.toView(c, actor);
    }

    // ─── The contract's own wording ────────────────────────────────────────────

    @Transactional
    public WordingVersion saveWording(UUID contractId, String body, String note, User actor) {
        Contract c = contractService.requireView(contractId, actor);
        requireCanEditWording(actor, c);
        String text = body == null ? "" : body.replace("\r\n", "\n");
        if (text.isBlank()) throw new IllegalArgumentException("The wording is empty.");
        if (text.length() > 200_000) throw new IllegalArgumentException("The wording is too long.");
        AgreementTemplateService.requireKnownNames(text);
        if (text.equals(templates.customWording(c).orElseGet(() -> templates.templateBody(c)))) {
            throw new IllegalArgumentException("Nothing has changed.");
        }
        ContractWording w = newWording(c, text, note, actor);
        contractService.event(c, "WORDING_CHANGED", c.getStatus(), c.getStatus(), actor,
                "Wording changed for this contract (version " + w.getVersion() + ")" + (blank(note) ? "" : ": " + note.trim()));
        return wordingView(w, names(List.of(actor.getId())));
    }

    @Transactional
    public WordingVersion resetWording(UUID contractId, User actor) {
        Contract c = contractService.requireView(contractId, actor);
        requireCanEditWording(actor, c);
        if (templates.customWording(c).isEmpty()) throw new IllegalArgumentException("The contract already uses its template's wording.");
        ContractWording w = newWording(c, null, "Back to the template's wording", actor);
        contractService.event(c, "WORDING_CHANGED", c.getStatus(), c.getStatus(), actor, "Back to the template's wording (version " + w.getVersion() + ")");
        return wordingView(w, names(List.of(actor.getId())));
    }

    /** A PDF of the contract with the given wording (not saved), to check an edit before saving it. */
    @Transactional(readOnly = true)
    public byte[] previewWording(UUID contractId, String body, User actor) {
        Contract c = contractService.requireView(contractId, actor);
        String text = blank(body) ? templates.customWording(c).orElseGet(() -> templates.templateBody(c)) : body;
        AgreementTemplateService.requireKnownNames(text);
        return renderer.render(c, templates.sourceWithBody(c, text), "PREVIEW", null, null, List.of());
    }

    private ContractWording newWording(Contract c, String body, String note, User actor) {
        int next = wording.findFirstByContractIdOrderByVersionDesc(c.getId()).map(w -> w.getVersion() + 1).orElse(1);
        if (next == 1 && body != null) {
            // version 1 is the template's text the contract started from, so the first change can be compared with it
            ContractWording base = new ContractWording();
            base.setContractId(c.getId());
            base.setVersion(1);
            base.setBody(templates.templateBody(c));
            base.setNote("Started from the template: " + templates.describe(c));
            base.setCreatedBy(actor.getId());
            wording.save(base);
            next = 2;
        }
        ContractWording w = new ContractWording();
        w.setContractId(c.getId());
        w.setVersion(next);
        w.setBody(body);
        w.setNote(trim(blank(note) ? null : note.trim(), 500));
        w.setCreatedBy(actor.getId());
        return wording.save(w);
    }

    private List<WordingVersion> wordingVersions(UUID contractId) {
        List<ContractWording> all = wording.findByContractIdOrderByVersionDesc(contractId);
        Map<UUID, String> names = names(all.stream().map(ContractWording::getCreatedBy).filter(Objects::nonNull).distinct().toList());
        return all.stream().map(w -> wordingView(w, names)).toList();
    }

    private WordingVersion wordingView(ContractWording w, Map<UUID, String> names) {
        return new WordingVersion(w.getId(), w.getVersion(), w.getNote(), w.getBody() == null, w.getCreatedAt(),
                w.getCreatedBy() == null ? null : names.get(w.getCreatedBy()), w.getBody());
    }

    /** The customer's and Econz's signatures as they stand, in the signature block's column order. */
    private List<SignatureMark> signatureMarks(UUID contractId) {
        return List.of(mark(signers.findByContractIdAndRole(contractId, ContractSigner.Role.CUSTOMER).orElse(null)),
                mark(signers.findByContractIdAndRole(contractId, ContractSigner.Role.INTERNAL).orElse(null)));
    }

    private static SignatureMark mark(ContractSigner s) {
        if (s == null || s.getStatus() != ContractSigner.Status.SIGNED || s.getSignatureType() == null) {
            return new SignatureMark(false, null, null, null, null);
        }
        String image = s.getSignaturePng() == null || s.getSignaturePng().length == 0 ? null
                : "data:image/png;base64," + java.util.Base64.getEncoder().encodeToString(s.getSignaturePng());
        return new SignatureMark(true, s.getSignatureType().name(), s.getSignatureText(), image, s.getSignedAt());
    }

    // ─── The customer, through the signing link ────────────────────────────────

    @Transactional
    public CustomerReview customerReview(String token, String session) {
        ContractSigner s = signing.customerSession(token, session);
        Contract c = contracts.findById(s.getContractId()).orElseThrow();
        AgreementSource source = templates.sourceFor(c);
        List<AgreementView.Part> parts = AgreementView.of(c, source, source.econzSigner(), source.econzSignerTitle());
        List<CommentView> threads = threads(c.getId(), true, s.getId(), null);
        int drafts = comments.findByContractIdAndAuthorSideAndPublishedFalse(c.getId(), ContractComment.Side.CUSTOMER).size();
        return new CustomerReview(Math.max(1, c.getReviewRound()), parts, threads, drafts, signatureMarks(c.getId()));
    }

    @Transactional
    public CommentView customerComment(String token, String session, String anchorKey, String anchorLabel, String quote, String body) {
        ContractSigner s = signing.customerSession(token, session);
        Contract c = contracts.findById(s.getContractId()).orElseThrow();
        ContractComment k = new ContractComment();
        k.setContractId(c.getId());
        k.setRound(Math.max(1, c.getReviewRound()));
        k.setAnchorKey(trim(anchorKey, 160));
        k.setAnchorLabel(trim(anchorLabel, 200));
        k.setQuote(trim(quote, MAX_QUOTE));
        k.setBody(requireBody(body));
        k.setAuthorSide(ContractComment.Side.CUSTOMER);
        k.setAuthorName(s.getName());
        k.setPublished(false);
        comments.save(k);
        return view(k, List.of(), null, s.getId());
    }

    @Transactional
    public CommentView customerReply(String token, String session, UUID threadId, String body) {
        ContractSigner s = signing.customerSession(token, session);
        Contract c = contracts.findById(s.getContractId()).orElseThrow();
        ContractComment root = requireThread(c, threadId);
        if (root.isInternal() || (!root.isPublished() && root.getAuthorSide() != ContractComment.Side.CUSTOMER)) {
            throw ResourceNotFoundException.of("Comment", "id", threadId);
        }
        ContractComment k = new ContractComment();
        k.setContractId(c.getId());
        k.setParentId(root.getId());
        k.setRound(Math.max(1, c.getReviewRound()));
        k.setBody(requireBody(body));
        k.setAuthorSide(ContractComment.Side.CUSTOMER);
        k.setAuthorName(s.getName());
        k.setPublished(false);
        comments.save(k);
        return view(k, List.of(), null, s.getId());
    }

    /** The customer removes or rewrites one of their comments that has not been sent yet. */
    @Transactional
    public void customerDelete(String token, String session, UUID commentId) {
        ContractSigner s = signing.customerSession(token, session);
        ContractComment k = customerDraft(s, commentId);
        if (k.getParentId() == null) comments.deleteAll(comments.findByParentId(k.getId()));
        comments.delete(k);
    }

    @Transactional
    public CommentView customerEdit(String token, String session, UUID commentId, String body) {
        ContractSigner s = signing.customerSession(token, session);
        ContractComment k = customerDraft(s, commentId);
        k.setBody(requireBody(body));
        comments.save(k);
        return view(k, List.of(), null, s.getId());
    }

    /**
     * The customer sends the contract back with their comments instead of signing. Their drafts are published, the link
     * stops working, and the sender and the account manager are told. A message alone (no comment on a part) is a
     * comment on the whole document.
     */
    @Transactional
    public void requestChanges(String token, String session, String message) {
        ContractSigner s = signing.customerSession(token, session);
        Contract c = contracts.findById(s.getContractId()).orElseThrow();
        List<ContractComment> drafts = comments.findByContractIdAndAuthorSideAndPublishedFalse(c.getId(), ContractComment.Side.CUSTOMER);
        String msg = message == null ? "" : message.trim();
        if (drafts.isEmpty() && msg.isEmpty()) {
            throw new IllegalArgumentException("Add at least one comment, or write what you would like changed, before sending it back.");
        }
        if (!msg.isEmpty()) {
            ContractComment k = new ContractComment();
            k.setContractId(c.getId());
            k.setRound(Math.max(1, c.getReviewRound()));
            k.setAnchorLabel("The whole agreement");
            k.setBody(requireBody(msg));
            k.setAuthorSide(ContractComment.Side.CUSTOMER);
            k.setAuthorName(s.getName());
            drafts = new ArrayList<>(drafts);
            drafts.add(k);
        }
        for (ContractComment k : drafts) k.setPublished(true);
        comments.saveAll(drafts);
        long newThreads = drafts.stream().filter(k -> k.getParentId() == null).count();
        long replies = drafts.size() - newThreads;

        signing.closeLink(s);
        signers.save(s);

        String who = s.getName() + " (customer)";
        String summary = describeCount(newThreads, "comment", "comments") + (replies > 0 ? " and " + describeCount(replies, "reply", "replies") : "");
        contractService.changeStatus(c, ContractStatus.CHANGES_REQUESTED, null, who, "Sent back by the customer with " + summary + " (round " + Math.max(1, c.getReviewRound()) + ")");
        contracts.save(c);

        String title = "Customer asked for changes";
        String text = s.getName() + " sent " + c.getContractNumber() + " back with " + summary + ".";
        contractService.notifyOwner(c, null, title, text);
        User sender = c.getSigningSender() != null ? c.getSigningSender() : c.getOwner();
        User manager = renewals.managerFor(c);
        for (User u : distinct(sender, manager)) {
            if (c.getOwner() != null && u.getId().equals(c.getOwner().getId())) continue;
            notifications.notify(u, null, NotificationService.Draft.of(NotificationType.CONTRACT_UPDATED, "CONTRACT", title, text,
                    c.getId(), c.getContractNumber(), NotificationService.linkFor("CONTRACT", c.getId())));
        }
        User from = sender != null ? sender : manager;
        if (from != null) {
            for (User u : distinct(sender, manager)) {
                try {
                    mailer.sendChangesRequested(c, s, summary, msg, u, from);
                } catch (Exception e) {
                    log.warn("[Contracts] Could not email the change request for {} to {}: {}", c.getContractNumber(), u.getEmail(), e.getMessage());
                    contractService.event(c, "EMAIL_FAILED", c.getStatus(), c.getStatus(), null, "System", "The change request could not be emailed to " + u.getDisplayName() + ".");
                }
            }
        }
    }

    // ─── Helpers ───────────────────────────────────────────────────────────────

    /**
     * The threads of a contract, oldest first, each with its replies. For the customer: what Econz published (no
     * internal notes) and their own drafts.
     */
    private List<CommentView> threads(UUID contractId, boolean forCustomer, UUID signerId, UUID userId) {
        List<ContractComment> all = comments.findByContractIdOrderByCreatedAtAsc(contractId);
        List<ContractComment> visible = all.stream().filter(k -> !forCustomer
                ? k.isPublished()
                : !k.isInternal() && (k.isPublished() || k.getAuthorSide() == ContractComment.Side.CUSTOMER)).toList();
        Map<UUID, List<ContractComment>> byParent = new HashMap<>();
        for (ContractComment k : visible) if (k.getParentId() != null) byParent.computeIfAbsent(k.getParentId(), x -> new ArrayList<>()).add(k);
        List<CommentView> out = new ArrayList<>();
        for (ContractComment root : visible) {
            if (root.getParentId() != null) continue;
            List<CommentView> replies = byParent.getOrDefault(root.getId(), List.of()).stream().map(r -> view(r, List.of(), userId, signerId)).toList();
            out.add(view(root, replies, userId, signerId));
        }
        return out;
    }

    private static CommentView view(ContractComment k, List<CommentView> replies, UUID userId, UUID signerId) {
        boolean mine = k.getAuthorSide() == ContractComment.Side.ECONZ ? userId != null && userId.equals(k.getAuthorUserId())
                : signerId != null; // the customer has one signer, so every customer comment is theirs
        return new CommentView(k.getId(), k.getRound(), k.getAnchorKey(), k.getAnchorLabel(), k.getQuote(), k.getBody(),
                k.getAuthorSide().name(), k.getAuthorName(), k.isInternal(), !k.isPublished(), mine, k.getStatus().name(),
                k.getResolvedBy(), k.getResolvedAt(), k.getCreatedAt(), replies);
    }

    private ContractComment requireThread(Contract c, UUID threadId) {
        ContractComment root = comments.findById(threadId).filter(k -> k.getContractId().equals(c.getId()))
                .orElseThrow(() -> ResourceNotFoundException.of("Comment", "id", threadId));
        if (root.getParentId() != null) throw new IllegalArgumentException("Reply to the comment that starts the thread.");
        return root;
    }

    private ContractComment customerDraft(ContractSigner s, UUID commentId) {
        return comments.findById(commentId)
                .filter(k -> k.getContractId().equals(s.getContractId()) && k.getAuthorSide() == ContractComment.Side.CUSTOMER && !k.isPublished())
                .orElseThrow(() -> new IllegalArgumentException("Only comments you have not sent yet can be changed."));
    }

    private void reopenThread(ContractComment root) {
        root.setStatus(ContractComment.Status.OPEN);
        root.setResolvedBy(null);
        root.setResolvedAt(null);
        comments.save(root);
    }

    /** Commenting on Econz's side: anyone who works on the contract, approves contracts, manages them, or manages the company. */
    boolean canComment(User actor, Contract c) {
        if (c.getStatus() == ContractStatus.COMPLETED || c.getStatus() == ContractStatus.CANCELLED) return false;
        return contractService.canEdit(actor, c) || contractService.canApprove(actor) || rbac.hasPermission(actor, "contract.manage")
                || rbac.isAdmin(actor) || renewals.isManager(c, actor);
    }

    private void requireCanComment(User actor, Contract c) {
        if (c.getStatus() == ContractStatus.COMPLETED || c.getStatus() == ContractStatus.CANCELLED) {
            throw new IllegalArgumentException("This contract is " + c.getStatus().label().toLowerCase() + "; its comments can no longer change.");
        }
        if (!canComment(actor, c)) throw new ForbiddenException("You do not have permission to comment on this contract.");
    }

    /** Reopening a contract the customer sent back: whoever may reopen it (approvers, and people who can edit it). */
    private boolean canRevise(User actor, Contract c) {
        return contractService.canApprove(actor) || contractService.canEdit(actor, c);
    }

    /** A contract's own wording is changed by RevOps (approvers and contract managers), only while it is being prepared. */
    boolean canEditWording(User actor, Contract c) {
        return c.getStatus().isEditable()
                && (contractService.canApprove(actor) || rbac.hasPermission(actor, "contract.manage") || rbac.isAdmin(actor));
    }

    private void requireCanEditWording(User actor, Contract c) {
        if (!c.getStatus().isEditable()) {
            throw new IllegalArgumentException("The wording can be changed only while the contract is a draft. Reopen it first.");
        }
        if (!canEditWording(actor, c)) throw new ForbiddenException("Only RevOps can change a contract's wording.");
    }

    private Map<UUID, String> names(List<UUID> ids) {
        Map<UUID, String> out = new HashMap<>();
        if (ids.isEmpty()) return out;
        users.findAllById(ids).forEach(u -> out.put(u.getId(), u.getDisplayName()));
        return out;
    }

    private static List<User> distinct(User a, User b) {
        List<User> out = new ArrayList<>();
        if (a != null) out.add(a);
        if (b != null && (a == null || !a.getId().equals(b.getId()))) out.add(b);
        return out;
    }

    private static String requireBody(String body) {
        String b = body == null ? "" : body.trim();
        if (b.isEmpty()) throw new IllegalArgumentException("Write a comment first.");
        if (b.length() > MAX_BODY) throw new IllegalArgumentException("The comment is longer than " + MAX_BODY + " characters.");
        return b;
    }

    private static String describeCount(long n, String one, String many) {
        return n + " " + (n == 1 ? one : many);
    }

    private static String trim(String s, int max) {
        if (s == null || s.isBlank()) return null;
        String t = s.trim();
        return t.length() > max ? t.substring(0, max) : t;
    }

    private static boolean blank(String s) { return s == null || s.isBlank(); }

    private static LocalDateTime now() {
        return LocalDateTime.now(ZoneOffset.UTC);
    }
}

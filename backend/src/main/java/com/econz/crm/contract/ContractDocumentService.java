package com.econz.crm.contract;

import com.econz.crm.access.VisibilityScopeHelper;
import com.econz.crm.common.exception.ResourceNotFoundException;
import com.econz.crm.contract.ContractPdfRenderer.CertificateRow;
import com.econz.crm.contract.ContractPdfRenderer.SignatureBlock;
import com.econz.crm.contract.dto.ContractDtos.DocumentRow;
import com.econz.crm.contract.dto.ContractDtos.DocumentView;
import com.econz.crm.contract.dto.ContractDtos.SignerView;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.*;

/**
 * Makes, stores and lists contract documents. A document is a snapshot: it is drawn from the contract as it is at that
 * moment, with the signatures given so far, and never changes afterwards. The watermark follows the contract's status;
 * the finished document has none and carries a certificate page.
 */
@Service
@RequiredArgsConstructor
public class ContractDocumentService {

    private final ContractPdfRenderer renderer;
    private final ContractDocumentRepository documents;
    private final ContractDocumentDataRepository documentData;
    private final ContractSignerRepository signers;
    private final ContractRepository contracts;
    private final ContractDocumentSearchRepository documentSearch;
    private final VisibilityScopeHelper visibilityScope;
    private final RbacService rbac;
    private final com.econz.crm.contract.agreement.AgreementTemplateService templates;

    /** Draws and stores the document for the contract as it stands (its status decides the watermark). */
    @Transactional
    public ContractDocument generate(Contract c, User actor, String label) {
        return generate(c, actor, label, true);
    }

    /** The document as it goes to a customer who signs in their own tool: no watermark of any kind. */
    public ContractDocument generateClean(Contract c, User actor, String label) {
        return generate(c, actor, label, false);
    }

    private ContractDocument generate(Contract c, User actor, String label, boolean watermarked) {
        List<ContractSigner> all = signers.findByContractId(c.getId());
        ContractSigner internal = find(all, ContractSigner.Role.INTERNAL);
        ContractSigner customer = find(all, ContractSigner.Role.CUSTOMER);

        SignatureBlock econz = internal != null && internal.getStatus() == ContractSigner.Status.SIGNED
                ? signedBlock("For Econz", internal)
                : new SignatureBlock("For Econz", null, null, null, false, null, null, null, null);
        SignatureBlock cust = customer != null && customer.getStatus() == ContractSigner.Status.SIGNED
                ? signedBlock("For the customer", customer)
                : new SignatureBlock("For the customer", nz(c.getSignatoryName()), c.getSignatoryDesignation(),
                        c.getSignatoryEmail(), false, null, null, null, null);

        List<CertificateRow> certificate = new ArrayList<>();
        if (c.getStatus() == ContractStatus.COMPLETED) {
            if (internal != null && internal.getStatus() == ContractSigner.Status.SIGNED) certificate.add(row("Econz", internal));
            if (customer != null && customer.getStatus() == ContractSigner.Status.SIGNED) certificate.add(row("Customer", customer));
        }
        // the contract keeps the template version of its first document, so its wording never changes under it
        templates.recordTemplate(c);
        byte[] pdf = renderer.render(c, templates.sourceFor(c), watermarked ? watermark(c.getStatus()) : null, econz, cust, certificate);

        ContractDocument d = new ContractDocument();
        d.setContractId(c.getId());
        d.setLabel(label);
        d.setStage(c.getStatus());
        d.setFileName(c.getContractNumber() + (watermarked ? "-" + c.getStatus().name().toLowerCase().replace('_', '-') : "-for-signing") + ".pdf");
        d.setSizeBytes(pdf.length);
        d.setSha256(sha256(pdf));
        d.setCreatedBy(actor == null ? null : actor.getId());
        documents.save(d);
        ContractDocumentData data = new ContractDocumentData();
        data.setDocumentId(d.getId());
        data.setData(pdf);
        documentData.save(data);
        return d;
    }

    @Transactional(readOnly = true)
    /** Keeps a file as it was handed to us, for example the customer's signed copy. */
    public ContractDocument storeUploaded(Contract c, User actor, String label, String fileName, byte[] file) {
        ContractDocument d = new ContractDocument();
        d.setContractId(c.getId());
        d.setLabel(label);
        d.setStage(ContractStatus.COMPLETED);
        d.setFileName(fileName);
        d.setSizeBytes(file.length);
        d.setSha256(sha256(file));
        d.setCreatedBy(actor == null ? null : actor.getId());
        documents.save(d);
        ContractDocumentData data = new ContractDocumentData();
        data.setDocumentId(d.getId());
        data.setData(file);
        documentData.save(data);
        return d;
    }

    public byte[] bytes(UUID documentId) {
        return documentData.findById(documentId).map(ContractDocumentData::getData)
                .orElseThrow(() -> ResourceNotFoundException.of("Document", "id", documentId));
    }

    @Transactional(readOnly = true)
    public ContractDocument get(UUID documentId) {
        return documents.findById(documentId).orElseThrow(() -> ResourceNotFoundException.of("Document", "id", documentId));
    }

    /** The newest document a contract has at the given stage, if any. */
    @Transactional(readOnly = true)
    public Optional<ContractDocument> latestAt(UUID contractId, ContractStatus stage) {
        return documents.findFirstByContractIdAndStageOrderByCreatedAtDesc(contractId, stage);
    }

    @Transactional(readOnly = true)
    public List<DocumentView> forContract(UUID contractId) {
        return documents.findByContractIdOrderByCreatedAtDesc(contractId).stream()
                .map(d -> new DocumentView(d.getId(), d.getLabel(), d.getStage(), d.getSizeBytes(), d.getCreatedAt())).toList();
    }

    @Transactional(readOnly = true)
    public List<SignerView> signersOf(UUID contractId) {
        return signers.findByContractId(contractId).stream()
                .sorted(Comparator.comparing(ContractSigner::getRole))
                .map(s -> new SignerView(s.getRole(), s.getName(), s.getEmail(), s.getDesignation(), s.getStatus(),
                        s.getSignedAt(), s.getRemindersSent(), s.getLastReminderAt(), s.getLastViewedAt())).toList();
    }

    /** Documents of every contract the user may see, newest first, for the Documents page. */
    @Transactional(readOnly = true)
    public Page<DocumentRow> search(String search, ContractKind kind, Pageable pageable, User actor) {
        rbac.requirePermission(actor, "contract.view");
        String q = search == null || search.isBlank() ? null : search.trim();
        VisibilityScopeHelper.VisibilityFlags vf = visibilityScope.resolveFlags(actor);
        boolean all = vf.canSeeAll() || rbac.hasPermission(actor, "contract.approve");
        Page<ContractDocument> page = documentSearch.search(q, kind, all, vf.canSeeOwned(), vf.canSeeCreated(), vf.canSeeShared(),
                vf.canSeeTeam(), vf.actorId(), pageable);
        Map<UUID, Contract> byId = new HashMap<>();
        contracts.findAllById(page.getContent().stream().map(ContractDocument::getContractId).distinct().toList())
                .forEach(c -> byId.put(c.getId(), c));
        return page.map(d -> {
            Contract c = byId.get(d.getContractId());
            return new DocumentRow(d.getId(), d.getContractId(), c.getContractNumber(), c.getTitle(), c.getCustomerName(),
                    c.getKind(), d.getLabel(), d.getStage(), d.getSizeBytes(), d.getCreatedAt());
        });
    }

    // ─── Helpers ───────────────────────────────────────────────────────────────

    /** DRAFT, PENDING APPROVAL or AWAITING SIGNATURE across the page; none once the contract is complete. */
    static String watermark(ContractStatus status) {
        return switch (status) {
            case DRAFT, REJECTED -> "DRAFT";
            case PENDING_MANAGER_APPROVAL, PENDING_APPROVAL -> "PENDING APPROVAL";
            case APPROVED, INTERNAL_SIGNED, SENT_FOR_SIGNATURE, CHANGES_REQUESTED, CUSTOMER_SIGNED -> "AWAITING SIGNATURE";
            case CANCELLED -> "CANCELLED";
            case COMPLETED -> null;
        };
    }

    private static SignatureBlock signedBlock(String heading, ContractSigner s) {
        // A customer who signed in their own tool has no drawn or typed signature here: their signed copy is the document
        String text = s.getSignatureType() == null ? "(signed separately)" : s.getSignatureText();
        return new SignatureBlock(heading, s.getName(), s.getDesignation(), s.getEmail(), true, s.getSignatureType(),
                text, s.getSignaturePng(), s.getSignedAt());
    }

    private static CertificateRow row(String role, ContractSigner s) {
        String method = s.getSignatureType() == null ? "Signed in the customer's own signing tool"
                : switch (s.getSignatureType()) {
                    case DRAWN -> "Drawn signature";
                    case UPLOADED -> "Uploaded signature image";
                    case TYPED -> "Typed name";
                };
        return new CertificateRow(role, s.getName(), s.getEmail(), s.getSignedAt(), s.getSignedIp(), s.getSignedUserAgent(),
                s.getSignatureType() == null ? method + ", signed copy uploaded to the CRM"
                        : method + (s.getRole() == ContractSigner.Role.CUSTOMER ? ", email confirmed with a one-time code" : ", signed in the CRM"),
                s.getDocumentSha256());
    }

    private static ContractSigner find(List<ContractSigner> all, ContractSigner.Role role) {
        return all.stream().filter(s -> s.getRole() == role).findFirst().orElse(null);
    }

    static String sha256(byte[] data) {
        try {
            byte[] h = MessageDigest.getInstance("SHA-256").digest(data);
            StringBuilder sb = new StringBuilder();
            for (byte b : h) sb.append(String.format("%02x", b));
            return sb.toString();
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    static String sha256(String text) {
        return sha256(text.getBytes(StandardCharsets.UTF_8));
    }

    private static String nz(String s) { return s == null ? "" : s; }

    /** A contract reopened for changes starts its signatures again: the earlier ones were given on a different text. */
    public void clearSigners(UUID contractId) {
        signers.deleteAll(signers.findByContractId(contractId));
    }
}

package com.econz.crm.contract;

import com.econz.crm.access.RecordAccessService;
import com.econz.crm.access.VisibilityScopeHelper;
import com.econz.crm.audit.AuditLogService;
import com.econz.crm.common.exception.ForbiddenException;
import com.econz.crm.common.exception.ResourceNotFoundException;
import com.econz.crm.company.Company;
import com.econz.crm.company.CompanyRepository;
import com.econz.crm.contact.Contact;
import com.econz.crm.contact.ContactRepository;
import com.econz.crm.contract.dto.ContractDtos.*;
import com.econz.crm.deal.Deal;
import com.econz.crm.deal.DealRepository;
import com.econz.crm.notification.NotificationService;
import com.econz.crm.notification.NotificationType;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import com.econz.crm.user.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.Period;
import java.util.*;

/**
 * Orders and NDAs: create, edit, list, and the preparation part of the workflow (draft, approval, rejection,
 * cancellation). Sending for signature and signing arrive with the e-signature release.
 *
 * <ul>
 *   <li>Seeing a contract follows the CRM's record visibility. People with contract.approve (the Head of RevOps)
 *       see every contract, because they must be able to open whatever is sent to them.</li>
 *   <li>Details can be changed only while the contract is a draft or rejected; changing, deleting or submitting needs
 *       the matching contract.* permission plus edit access to the record (or contract.manage).</li>
 *   <li>The customer and signatory details are copied onto the contract; empty fields are filled from the company's
 *       account profile and the chosen contact.</li>
 *   <li>Every change of status is written to the contract's timeline and the audit log.</li>
 * </ul>
 */
@Service
@RequiredArgsConstructor
public class ContractService {

    private static final BigDecimal HUNDRED = BigDecimal.valueOf(100);
    private static final int EXPIRING_SOON_DAYS = 60;

    private final ContractRepository contracts;
    private final ContractSupportRepositories.Events events;
    private final ContractSupportRepositories.DealTypes dealTypes;
    private final ContractSupportRepositories.Skus skus;
    private final ContractSupportRepositories.Domains domains;
    private final ContractCatalogService catalog;
    private final ContractRenewalService renewals;
    private final ContractDocumentService documentService;
    private final ContractSupportRepositories.Profiles profiles;
    private final CompanyRepository companyRepository;
    private final ContactRepository contactRepository;
    private final DealRepository dealRepository;
    private final UserRepository userRepository;
    private final RbacService rbac;
    private final RecordAccessService access;
    private final VisibilityScopeHelper visibilityScope;
    private final AuditLogService audit;
    private final NotificationService notifications;
    private final JdbcTemplate jdbc;

    // ─── Read ──────────────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public Page<ContractSummary> list(String search, ContractKind kind, ContractStatus status, ContractRegion region,
                                      UUID companyId, UUID ownerId, Pageable pageable, User actor) {
        String q = search == null || search.isBlank() ? null : search.trim();
        VisibilityScopeHelper.VisibilityFlags vf = visibilityScope.resolveFlags(actor);
        boolean all = vf.canSeeAll() || canApprove(actor);
        return contracts.search(q, kind, status, region, companyId, ownerId, all, vf.canSeeOwned(), vf.canSeeCreated(),
                vf.canSeeShared(), vf.canSeeTeam(), vf.actorId(), pageable).map(this::toSummary);
    }

    @Transactional(readOnly = true)
    public Overview overview(User actor) {
        VisibilityScopeHelper.VisibilityFlags vf = visibilityScope.resolveFlags(actor);
        boolean all = vf.canSeeAll() || canApprove(actor);
        Map<ContractKind, List<StatusCount>> byKind = new EnumMap<>(ContractKind.class);
        for (ContractKind kind : ContractKind.values()) {
            Map<ContractStatus, Long> counts = new EnumMap<>(ContractStatus.class);
            for (Object[] row : contracts.countByStatus(kind, all, vf.canSeeOwned(), vf.canSeeCreated(),
                    vf.canSeeShared(), vf.canSeeTeam(), vf.actorId())) {
                counts.put((ContractStatus) row[0], (Long) row[1]);
            }
            List<StatusCount> list = new ArrayList<>();
            for (ContractStatus s : ContractStatus.values()) list.add(new StatusCount(s, s.label(), counts.getOrDefault(s, 0L)));
            byKind.put(kind, list);
        }
        return new Overview(byKind);
    }

    @Transactional(readOnly = true)
    public ContractView get(UUID id, User actor) {
        return toView(requireView(id, actor), actor);
    }

    @Transactional(readOnly = true)
    public List<ContractSummary> forCompany(UUID companyId, User actor) {
        Company company = companyRepository.findById(companyId)
                .orElseThrow(() -> ResourceNotFoundException.of("Company", "id", companyId));
        if (!rbac.isAdmin(actor) && !access.canViewCompany(actor, company)) {
            throw new ForbiddenException("You do not have access to this company.");
        }
        return contracts.findByCompanyIdOrderByCreatedAtDesc(companyId).stream()
                .filter(c -> canView(actor, c)).map(this::toSummary).toList();
    }

    // ─── Create / update / delete ──────────────────────────────────────────────

    @Transactional
    public ContractView create(ContractRequest req, User actor) {
        rbac.requirePermission(actor, "contract.create");
        Contract c = new Contract();
        c.setKind(req.kind());
        c.setStatus(ContractStatus.DRAFT);
        c.setCreatedBy(actor);
        c.setOwner(resolveOwner(req.ownerId(), actor, actor));
        apply(c, req, actor);
        c.setContractNumber(nextNumber(c.getKind(), c.getRegion()));
        Contract saved = contracts.save(c);
        event(saved, "CREATED", null, ContractStatus.DRAFT, actor, saved.getContractNumber() + " created");
        audit.log(actor, "CONTRACT_CREATED", "CONTRACT", saved.getId(),
                "Contract created: " + saved.getContractNumber() + " (" + saved.getTitle() + ")", null,
                Map.of("kind", saved.getKind().name(), "company", saved.getCustomerName()), null);
        return toView(saved, actor);
    }

    @Transactional
    public ContractView update(UUID id, ContractRequest req, User actor) {
        Contract c = requireView(id, actor);
        requireCanEdit(c, actor);
        if (!c.getStatus().isEditable()) {
            throw new IllegalArgumentException("A contract can be changed only while it is a draft or rejected.");
        }
        if (req.kind() != c.getKind()) throw new IllegalArgumentException("The kind of a contract cannot be changed.");
        if (req.ownerId() != null && !req.ownerId().equals(c.getOwner().getId())) {
            if (!rbac.isAdmin(actor) && !rbac.hasPermission(actor, "contract.manage")) {
                throw new ForbiddenException("Only administrators can change the owner of a contract.");
            }
            c.setOwner(resolveOwner(req.ownerId(), actor, actor));
        }
        apply(c, req, actor);
        Contract saved = contracts.save(c);
        event(saved, "UPDATED", saved.getStatus(), saved.getStatus(), actor, "Details updated");
        audit.log(actor, "CONTRACT_UPDATED", "CONTRACT", saved.getId(),
                "Contract updated: " + saved.getContractNumber(), null, null, null);
        return toView(saved, actor);
    }

    @Transactional
    public void delete(UUID id, User actor) {
        Contract c = requireView(id, actor);
        rbac.requirePermission(actor, "contract.delete");
        requireCanEdit(c, actor);
        if (c.getStatus() != ContractStatus.DRAFT && c.getStatus() != ContractStatus.CANCELLED) {
            throw new IllegalArgumentException("Only a draft or cancelled contract can be deleted. Cancel it first.");
        }
        contracts.delete(c);
        audit.log(actor, "CONTRACT_DELETED", "CONTRACT", id, "Contract deleted: " + c.getContractNumber(), null, null, null);
    }

    // ─── Workflow ──────────────────────────────────────────────────────────────

    @Transactional
    public ContractView submit(UUID id, User actor) {
        Contract c = requireView(id, actor);
        requireCanEdit(c, actor);
        requireTransition(c, ContractStatus.PENDING_APPROVAL);
        validateReadyToSubmit(c);
        changeStatus(c, ContractStatus.PENDING_APPROVAL, actor, "Submitted for approval");
        c.setRejectionReason(null);
        documentService.generate(c, actor, "Submitted for approval");
        for (User approver : userRepository.findByIsActiveTrue()) {
            if (rbac.hasPermission(approver, "contract.approve")) {
                notifications.notify(approver, actor, NotificationService.Draft.of(NotificationType.CONTRACT_SUBMITTED, "CONTRACT",
                        "Contract waiting for your approval",
                        actor.getDisplayName() + " submitted " + c.getContractNumber() + " (" + c.getCustomerName() + ").",
                        c.getId(), c.getContractNumber(), NotificationService.linkFor("CONTRACT", c.getId())));
            }
        }
        return toView(contracts.save(c), actor);
    }

    @Transactional
    public ContractView approve(UUID id, User actor) {
        Contract c = requireView(id, actor);
        requireApprover(actor);
        requireTransition(c, ContractStatus.APPROVED);
        changeStatus(c, ContractStatus.APPROVED, actor, "Approved");
        notifyOwner(c, actor, "Contract approved", actor.getDisplayName() + " approved " + c.getContractNumber() + ".");
        return toView(contracts.save(c), actor);
    }

    @Transactional
    public ContractView reject(UUID id, String reason, User actor) {
        Contract c = requireView(id, actor);
        requireApprover(actor);
        requireTransition(c, ContractStatus.REJECTED);
        c.setRejectionReason(reason.trim());
        changeStatus(c, ContractStatus.REJECTED, actor, "Rejected: " + reason.trim());
        notifyOwner(c, actor, "Contract rejected",
                actor.getDisplayName() + " rejected " + c.getContractNumber() + ": " + reason.trim());
        return toView(contracts.save(c), actor);
    }

    /** Back to draft: the owner pulls a submitted contract back, an approver sends it back, or a rejected one is reopened. */
    @Transactional
    public ContractView reopen(UUID id, User actor) {
        Contract c = requireView(id, actor);
        if (!(canApprove(actor) && c.getStatus() != ContractStatus.REJECTED)) requireCanEdit(c, actor);
        requireTransition(c, ContractStatus.DRAFT);
        changeStatus(c, ContractStatus.DRAFT, actor, c.getStatus() == ContractStatus.REJECTED ? "Reopened for changes" : "Returned to draft");
        return toView(contracts.save(c), actor);
    }

    /**
     * The Head of RevOps records a contract that was signed outside the system (on paper, or before the CRM). It
     * completes the contract and starts what follows a completed order: the renewal Deal.
     */
    @Transactional
    public ContractView completeOffline(UUID id, String note, User actor) {
        Contract c = requireView(id, actor);
        requireApprover(actor);
        requireTransition(c, ContractStatus.COMPLETED);
        if (c.getStatus() == ContractStatus.CUSTOMER_SIGNED) {
            throw new IllegalArgumentException("A contract the customer has signed in the system completes on its own.");
        }
        if (blank(note)) throw new IllegalArgumentException("Say how it was signed, for example \"Signed on paper on 12 March\".");
        c.setCompletedAt(java.time.LocalDateTime.now(java.time.ZoneOffset.UTC));
        changeStatus(c, ContractStatus.COMPLETED, actor, "Completed outside the system: " + note.trim());
        afterCompleted(c, actor);
        notifyOwner(c, actor, "Contract completed", c.getContractNumber() + " was recorded as signed.");
        return toView(contracts.save(c), actor);
    }

    /** Everything that follows a completed contract. Called whenever a contract reaches COMPLETED. */
    void afterCompleted(Contract c, User actor) {
        ContractRenewalService.Result r = renewals.createRenewal(c, actor);
        if (r.deal() != null) {
            event(c, "RENEWAL_DEAL_CREATED", c.getStatus(), c.getStatus(), actor,
                    "Renewal deal created: " + r.deal().getDealName() + (r.contactCreated() ? " (new contact made from the signing authority)" : ""));
        } else if (r.reason() != null) {
            event(c, "RENEWAL_DEAL_SKIPPED", c.getStatus(), c.getStatus(), actor, "No renewal deal was created: " + r.reason() + ".");
        }
    }

    @Transactional
    public ContractView cancel(UUID id, String note, User actor) {
        Contract c = requireView(id, actor);
        if (!canApprove(actor) && !rbac.hasPermission(actor, "contract.manage")) requireCanEdit(c, actor);
        requireTransition(c, ContractStatus.CANCELLED);
        changeStatus(c, ContractStatus.CANCELLED, actor, note == null || note.isBlank() ? "Cancelled" : "Cancelled: " + note.trim());
        notifyOwner(c, actor, "Contract cancelled", actor.getDisplayName() + " cancelled " + c.getContractNumber() + ".");
        return toView(contracts.save(c), actor);
    }

    // ─── Access ────────────────────────────────────────────────────────────────

    boolean canApprove(User actor) {
        return rbac.hasPermission(actor, "contract.approve");
    }

    boolean canView(User actor, Contract c) {
        if (!rbac.hasPermission(actor, "contract.view")) return false;
        return rbac.isAdmin(actor) || canApprove(actor) || access.canViewContract(actor, c);
    }

    boolean canEdit(User actor, Contract c) {
        if (!rbac.hasPermission(actor, "contract.edit")) return false;
        return rbac.isAdmin(actor) || rbac.hasPermission(actor, "contract.manage") || access.canEditContract(actor, c);
    }

    /** A contract the user may not see answers "not found", so its existence is not revealed. */
    Contract requireView(UUID id, User actor) {
        rbac.requirePermission(actor, "contract.view");
        Contract c = contracts.findById(id).orElseThrow(() -> ResourceNotFoundException.of("Contract", "id", id));
        if (!canView(actor, c)) throw ResourceNotFoundException.of("Contract", "id", id);
        return c;
    }

    void requireCanEdit(Contract c, User actor) {
        if (!canEdit(actor, c)) throw new ForbiddenException("You do not have permission to change this contract.");
    }

    void requireApprover(User actor) {
        if (!canApprove(actor)) throw new ForbiddenException("Only the Head of RevOps can approve or reject contracts.");
    }

    // ─── Workflow helpers ──────────────────────────────────────────────────────

    void requireTransition(Contract c, ContractStatus target) {
        if (!c.getStatus().allowedNext().contains(target)) {
            throw new IllegalArgumentException("A contract that is " + c.getStatus().label().toLowerCase()
                    + " cannot move to " + target.label().toLowerCase() + ".");
        }
    }

    void changeStatus(Contract c, ContractStatus target, User actor, String detail) {
        changeStatus(c, target, actor, actor == null ? null : actor.getDisplayName(), detail);
    }

    /** actorName is written on the timeline; it differs from the user for someone who signs without a CRM account. */
    void changeStatus(Contract c, ContractStatus target, User actor, String actorName, String detail) {
        ContractStatus from = c.getStatus();
        c.setStatus(target);
        if (actor != null) c.setUpdatedBy(actor);
        event(c, "STATUS_CHANGED", from, target, actor, actorName, detail);
        audit.log(actor, "CONTRACT_STATUS_CHANGED", "CONTRACT", c.getId(),
                c.getContractNumber() + ": " + from.label() + " -> " + target.label(), null,
                Map.of("from", from.name(), "to", target.name()), null);
    }

    void event(Contract c, String type, ContractStatus from, ContractStatus to, User actor, String detail) {
        event(c, type, from, to, actor, actor == null ? null : actor.getDisplayName(), detail);
    }

    void event(Contract c, String type, ContractStatus from, ContractStatus to, User actor, String actorName, String detail) {
        ContractEvent e = new ContractEvent();
        e.setContractId(c.getId());
        e.setEventType(type);
        e.setFromStatus(from);
        e.setToStatus(to);
        e.setActorId(actor != null ? actor.getId() : null);
        e.setActorName(actorName);
        e.setDetail(detail);
        events.save(e);
    }

    void notifyOwner(Contract c, User actor, String title, String message) {
        notifications.notify(c.getOwner(), actor, NotificationService.Draft.of(NotificationType.CONTRACT_UPDATED, "CONTRACT",
                title, message, c.getId(), c.getContractNumber(), NotificationService.linkFor("CONTRACT", c.getId())));
    }

    /** What must be filled in before a contract may go for approval. */
    private void validateReadyToSubmit(Contract c) {
        List<String> missing = new ArrayList<>();
        if (blank(c.getSignatoryName())) missing.add("signing authority name");
        if (blank(c.getSignatoryEmail())) missing.add("signing authority email");
        if (c.getStartDate() == null) missing.add("start date");
        if (c.getKind() == ContractKind.ORDER) {
            if (c.getEndDate() == null) missing.add("end date");
            if (blank(c.getDealType())) missing.add("deal type");
            if (c.getDomain() == null) missing.add("the customer domain the order is for");
            if (c.getLineItems().isEmpty()) missing.add("at least one product");
            else if (c.getTotalValue() == null || c.getTotalValue().signum() <= 0) missing.add("a contract value above zero");
        } else {
            if (c.getNdaMutual() == null) missing.add("whether the NDA is mutual or one-way");
            if (c.getNdaConfidentialityYears() == null) missing.add("confidentiality period");
        }
        if (!missing.isEmpty()) {
            throw new IllegalArgumentException("Before submitting, add: " + String.join(", ", missing) + ".");
        }
    }

    // ─── Applying a request ────────────────────────────────────────────────────

    private void apply(Contract c, ContractRequest req, User actor) {
        Company company = companyRepository.findById(req.companyId())
                .orElseThrow(() -> ResourceNotFoundException.of("Company", "id", req.companyId()));
        if (!rbac.isAdmin(actor) && !access.canViewCompany(actor, company)) {
            throw new ForbiddenException("You do not have access to this company.");
        }
        c.setCompany(company);
        c.setTitle(req.title().trim());
        c.setRegion(req.region());
        c.setCurrency(req.currency());
        c.setStartDate(req.startDate());
        c.setEndDate(req.endDate());
        if (req.startDate() != null && req.endDate() != null && req.endDate().isBefore(req.startDate())) {
            throw new IllegalArgumentException("The end date cannot be before the start date.");
        }
        c.setTermMonths(req.termMonths() != null ? req.termMonths() : monthsBetween(req.startDate(), req.endDate()));
        c.setDescription(blankToNull(req.description()));
        c.setUpdatedBy(actor);

        // Deal link (optional): the deal must belong to the same company and be visible to the user.
        if (req.dealId() == null) {
            c.setDeal(null);
        } else {
            Deal deal = dealRepository.findById(req.dealId())
                    .orElseThrow(() -> ResourceNotFoundException.of("Deal", "id", req.dealId()));
            if (!deal.getCompany().getId().equals(company.getId())) {
                throw new IllegalArgumentException("The deal belongs to a different company.");
            }
            if (!rbac.isAdmin(actor) && !(rbac.hasPermission(actor, "deal.view") && access.canViewDeal(actor, deal))) {
                throw new ForbiddenException("You do not have access to this deal.");
            }
            c.setDeal(deal);
        }

        // Deal type and its incentive rate (orders only).
        if (req.kind() == ContractKind.ORDER && !blank(req.dealType())) {
            ContractDealType type = dealTypes.findById(req.dealType().trim().toUpperCase())
                    .filter(ContractDealType::isActive)
                    .orElseThrow(() -> new IllegalArgumentException("Unknown deal type: " + req.dealType()));
            c.setDealType(type.getCode());
            c.setIncentiveRate(type.getIncentiveRate());
        } else {
            c.setDealType(null);
            c.setIncentiveRate(null);
        }

        applyDomain(c, req, company);
        applyCustomer(c, req, company);
        applySignatory(c, req, company);

        if (req.kind() == ContractKind.NDA) {
            c.setNdaMutual(req.ndaMutual());
            c.setNdaConfidentialityYears(req.ndaConfidentialityYears());
            c.setNdaGoverningLaw(blankToNull(req.ndaGoverningLaw()));
            c.setNdaPurpose(blankToNull(req.ndaPurpose()));
            c.getLineItems().clear();
            recalculate(c);
        } else {
            c.setNdaMutual(null);
            c.setNdaConfidentialityYears(null);
            c.setNdaGoverningLaw(null);
            c.setNdaPurpose(null);
            applyLineItems(c, req.lineItems());
            recalculate(c);
        }
    }

    /** The customer's domain the order is for; it must belong to the same company. */
    private void applyDomain(Contract c, ContractRequest req, Company company) {
        if (req.domainId() == null) {
            c.setDomain(null);
            return;
        }
        CompanyDomain d = domains.findById(req.domainId())
                .orElseThrow(() -> ResourceNotFoundException.of("Domain", "id", req.domainId()));
        if (!d.getCompanyId().equals(company.getId())) throw new IllegalArgumentException("The domain belongs to a different company.");
        if (d.getStatus() == CompanyDomain.Status.LOST && (c.getDomain() == null || !c.getDomain().getId().equals(d.getId()))) {
            throw new IllegalArgumentException(d.getDomain() + " is marked as lost. Mark it active again before making a contract for it.");
        }
        c.setDomain(d);
    }

    /** Customer details: what the request says, otherwise the company's account profile, otherwise the company itself. */
    private void applyCustomer(Contract c, ContractRequest req, Company company) {
        CompanyAccountProfile p = profiles.findById(company.getId()).orElse(null);
        String name = firstNonBlank(req.customerName(), p != null ? p.getLegalName() : null, company.getCompanyName());
        c.setCustomerName(name);
        c.setCustomerIndustry(firstNonBlank(req.customerIndustry(), p != null ? p.getIndustry() : null, company.getIndustry()));
        c.setCustomerAddress(firstNonBlank(req.customerAddress(), p != null ? p.getLegalAddress() : null, null));
        String profileTax = p == null ? null : (c.getRegion() == ContractRegion.IND
                ? firstNonBlank(p.getGstNumber(), p.getVatNumber(), null) : firstNonBlank(p.getVatNumber(), p.getGstNumber(), null));
        c.setCustomerTaxId(firstNonBlank(req.customerTaxId(), profileTax, null));
        c.setVatPercent(req.vatPercent() != null ? req.vatPercent() : (p != null ? p.getDefaultVatPercent() : null));
    }

    private void applySignatory(Contract c, ContractRequest req, Company company) {
        Contact contact = null;
        if (req.signatoryContactId() != null) {
            contact = contactRepository.findById(req.signatoryContactId())
                    .orElseThrow(() -> ResourceNotFoundException.of("Contact", "id", req.signatoryContactId()));
            if (contact.getCompany() == null || !contact.getCompany().getId().equals(company.getId())) {
                throw new IllegalArgumentException("The signing authority must be a contact of this company.");
            }
        }
        c.setSignatoryContact(contact);
        String contactName = contact == null ? null : (contact.getFirstName() + " " + contact.getLastName()).trim();
        c.setSignatoryName(firstNonBlank(req.signatoryName(), contactName, null));
        c.setSignatoryEmail(firstNonBlank(req.signatoryEmail(), contact != null ? contact.getEmail() : null, null));
        c.setSignatoryPhone(firstNonBlank(req.signatoryPhone(), contact != null ? firstNonBlank(contact.getPhone(), contact.getMobilePhone(), null) : null, null));
        c.setSignatoryDesignation(firstNonBlank(req.signatoryDesignation(), contact != null ? contact.getJobTitle() : null, null));
        c.setSignatoryAddress(firstNonBlank(req.signatoryAddress(), contact != null ? contact.getAddress() : null, null));
    }

    /**
     * Replaces the lines. A catalogue SKU takes its names, price (in the contract's currency) and cost from the
     * catalogue unless a price is given; they are copied onto the line so a later catalogue change never alters it.
     */
    private void applyLineItems(Contract c, List<LineItemRequest> items) {
        c.getLineItems().clear();
        if (items == null) return;
        int pos = 0;
        for (LineItemRequest r : items) {
            ContractLineItem li = new ContractLineItem();
            li.setContract(c);
            li.setPosition(pos++);
            li.setQuantity(r.quantity());
            li.setDiscountPercent(r.discountPercent() == null ? BigDecimal.ZERO : r.discountPercent());
            if (r.skuId() != null) {
                ProductSku sku = skus.findById(r.skuId()).orElseThrow(() -> ResourceNotFoundException.of("SKU", "id", r.skuId()));
                ProductSkuPrice price = sku.priceIn(c.getCurrency());
                if (price == null && r.unitPrice() == null) {
                    throw new IllegalArgumentException(sku.getCode() + " has no price in " + c.getCurrency() + ".");
                }
                li.setSkuId(sku.getId());
                li.setSkuCode(sku.getCode());
                li.setProductName(sku.getName());
                li.setFamilyName(sku.getFamily().getName());
                li.setCategoryName(sku.getFamily().getCategory().getName());
                li.setUnitPrice(r.unitPrice() != null ? r.unitPrice() : price.getUnitPrice());
                li.setUnitCost(price != null ? price.getUnitCost() : null);
            } else {
                if (blank(r.productName()) || r.unitPrice() == null) {
                    throw new IllegalArgumentException("A line without a catalogue SKU needs a product name and a price.");
                }
                li.setProductName(r.productName().trim());
                li.setUnitPrice(r.unitPrice());
            }
            li.setLineTotal(r.quantity().multiply(li.getUnitPrice())
                    .multiply(HUNDRED.subtract(li.getDiscountPercent())).divide(HUNDRED, 2, RoundingMode.HALF_UP));
            c.getLineItems().add(li);
        }
    }

    /**
     * Contract value = sum of the lines; ACV = value spread over the term in years (at least one year); cost is known
     * only when every line has one.
     */
    private void recalculate(Contract c) {
        if (c.getKind() != ContractKind.ORDER || c.getLineItems().isEmpty()) {
            c.setTotalValue(c.getKind() == ContractKind.ORDER ? BigDecimal.ZERO : null);
            c.setTotalCost(null);
            c.setAcv(null);
            return;
        }
        BigDecimal total = BigDecimal.ZERO;
        BigDecimal cost = BigDecimal.ZERO;
        boolean allCosts = true;
        for (ContractLineItem l : c.getLineItems()) {
            total = total.add(l.getLineTotal());
            if (l.getUnitCost() == null) allCosts = false;
            else cost = cost.add(l.getQuantity().multiply(l.getUnitCost()));
        }
        c.setTotalValue(total);
        c.setTotalCost(allCosts ? cost.setScale(2, RoundingMode.HALF_UP) : null);
        BigDecimal years = c.getTermMonths() == null ? BigDecimal.ONE
                : BigDecimal.valueOf(c.getTermMonths()).divide(BigDecimal.valueOf(12), 6, RoundingMode.HALF_UP).max(BigDecimal.ONE);
        c.setAcv(total.divide(years, 2, RoundingMode.HALF_UP));
    }

    private User resolveOwner(UUID ownerId, User actor, User fallback) {
        if (ownerId == null) return fallback;
        User owner = userRepository.findById(ownerId)
                .orElseThrow(() -> ResourceNotFoundException.of("User", "id", ownerId));
        if (!owner.isActive()) throw new IllegalArgumentException("The owner is not an active user.");
        return owner;
    }

    /** ORD-IN-2026-0001: one running number per kind, region and year, taken atomically in the database. */
    private String nextNumber(ContractKind kind, ContractRegion region) {
        int year = LocalDate.now().getYear();
        Integer value = jdbc.queryForObject(
                "INSERT INTO contract_number_counters (kind, region, year, last_value) VALUES (?, ?, ?, 1) "
                        + "ON CONFLICT (kind, region, year) DO UPDATE SET last_value = contract_number_counters.last_value + 1 "
                        + "RETURNING last_value",
                Integer.class, kind.name(), region.name(), year);
        String regionCode = region == ContractRegion.IND ? "IN" : region.name();
        return String.format("%s-%s-%d-%04d", kind.numberPrefix(), regionCode, year, value == null ? 1 : value);
    }

    // ─── Mapping ───────────────────────────────────────────────────────────────

    private ContractSummary toSummary(Contract c) {
        return new ContractSummary(c.getId(), c.getContractNumber(), c.getKind(), c.getTitle(), c.getStatus(),
                c.getStatus().label(), c.getCompany().getId(), c.getCompany().getCompanyName(), c.getCustomerName(),
                c.getDomain() != null ? c.getDomain().getDomain() : null, c.getRegion(), c.getDealType(), c.getCurrency(), c.getTotalValue(), c.getStartDate(), c.getEndDate(),
                person(c.getOwner()), c.getSignatoryName(), c.getCreatedAt(), c.getUpdatedAt(), lifecycle(c));
    }

    ContractView toView(Contract c, User actor) {
        BigDecimal incentive = c.getIncentiveRate() != null && c.getTotalValue() != null
                ? c.getTotalValue().multiply(c.getIncentiveRate()).divide(HUNDRED, 2, RoundingMode.HALF_UP) : null;
        boolean costs = catalog.canSeeCosts(actor);
        BigDecimal total = c.getTotalValue();
        List<LineItemView> lines = c.getLineItems().stream()
                .map(l -> new LineItemView(l.getId(), l.getSkuId(), l.getSkuCode(), l.getProductName(), l.getCategoryName(),
                        l.getFamilyName(), l.getQuantity(), l.getUnitPrice(), l.getDiscountPercent(), costs ? l.getUnitCost() : null,
                        l.getLineTotal(),
                        total != null && total.signum() > 0 ? l.getLineTotal().multiply(HUNDRED).divide(total, 2, RoundingMode.HALF_UP) : null))
                .toList();
        BigDecimal margin = costs && total != null && c.getTotalCost() != null ? total.subtract(c.getTotalCost()) : null;
        BigDecimal marginPct = margin != null && total.signum() > 0 ? margin.multiply(HUNDRED).divide(total, 2, RoundingMode.HALF_UP) : null;
        List<EventView> timeline = events.findByContractIdOrderByCreatedAtDesc(c.getId()).stream()
                .map(e -> new EventView(e.getId(), e.getEventType(), e.getFromStatus(), e.getToStatus(), e.getActorName(),
                        e.getDetail(), e.getCreatedAt())).toList();
        boolean editable = c.getStatus().isEditable() && canEdit(actor, c);
        boolean deletable = (c.getStatus() == ContractStatus.DRAFT || c.getStatus() == ContractStatus.CANCELLED)
                && rbac.hasPermission(actor, "contract.delete") && canEdit(actor, c);
        return new ContractView(toSummary(c),
                c.getDomain() != null ? c.getDomain().getId() : null,
                c.getDeal() != null ? c.getDeal().getId() : null, c.getDeal() != null ? c.getDeal().getDealName() : null,
                c.getRenewalDealId(),
                c.getIncentiveRate(), incentive, c.getAcv(),
                costs ? c.getTotalCost() : null, margin, marginPct, margin == null ? null : margin.signum() < 0,
                c.getFxRateToInr(), c.getTermMonths(),
                c.getCustomerIndustry(), c.getCustomerAddress(), c.getCustomerTaxId(), c.getVatPercent(),
                c.getSignatoryContact() != null ? c.getSignatoryContact().getId() : null, c.getSignatoryEmail(),
                c.getSignatoryPhone(), c.getSignatoryDesignation(), c.getSignatoryAddress(),
                c.getNdaMutual(), c.getNdaConfidentialityYears(), c.getNdaGoverningLaw(), c.getNdaPurpose(),
                c.getDescription(), c.getRejectionReason(), c.getSentAt(), c.getCompletedAt(),
                lines, timeline, List.copyOf(c.getStatus().allowedNext()),
                editable, canApprove(actor) && c.getStatus() == ContractStatus.PENDING_APPROVAL, deletable,
                canApprove(actor) && (c.getStatus() == ContractStatus.APPROVED || c.getStatus() == ContractStatus.INTERNAL_SIGNED
                        || c.getStatus() == ContractStatus.SENT_FOR_SIGNATURE),
                documentService.signersOf(c.getId()), documentService.forContract(c.getId()),
                canApprove(actor) && c.getStatus() == ContractStatus.APPROVED,
                c.getStatus() == ContractStatus.INTERNAL_SIGNED && canSendOrRemind(actor, c),
                c.getStatus() == ContractStatus.SENT_FOR_SIGNATURE && canSendOrRemind(actor, c));
    }

    /** Sending a contract to the customer and nudging them: contract.send plus a hand in the contract. */
    boolean canSendOrRemind(User actor, Contract c) {
        return rbac.hasPermission(actor, "contract.send")
                && (canEdit(actor, c) || canApprove(actor) || rbac.hasPermission(actor, "contract.manage") || rbac.isAdmin(actor));
    }

    private static PersonRef person(User u) {
        return u == null ? null : new PersonRef(u.getId(), u.getDisplayName(), u.getEmail());
    }

    /** For a completed contract: ACTIVE, EXPIRING_SOON or EXPIRED, from its end date. */
    private static String lifecycle(Contract c) {
        if (c.getStatus() != ContractStatus.COMPLETED) return null;
        if (c.getEndDate() == null) return "ACTIVE";
        LocalDate today = LocalDate.now();
        if (c.getEndDate().isBefore(today)) return "EXPIRED";
        return c.getEndDate().isBefore(today.plusDays(EXPIRING_SOON_DAYS + 1L)) ? "EXPIRING_SOON" : "ACTIVE";
    }

    private static Integer monthsBetween(LocalDate start, LocalDate end) {
        if (start == null || end == null) return null;
        Period p = Period.between(start, end.plusDays(1));
        int months = p.getYears() * 12 + p.getMonths();
        return months > 0 ? months : null;
    }

    private static boolean blank(String s) { return s == null || s.isBlank(); }

    private static String blankToNull(String s) { return blank(s) ? null : s.trim(); }

    private static String firstNonBlank(String a, String b, String c) {
        if (!blank(a)) return a.trim();
        if (!blank(b)) return b.trim();
        return blank(c) ? null : c.trim();
    }
}

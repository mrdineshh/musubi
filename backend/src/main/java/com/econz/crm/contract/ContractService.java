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
    private final ContractEventRepository events;
    private final ContractDealTypeRepository dealTypes;
    private final ProductSkuRepository skus;
    private final CompanyDomainRepository domains;
    private final ContractRenewalService renewals;
    private final ContractDealSync dealSync;
    private final OrderDealCreator orderDeals;
    private final ContractLineItemRepository lineRepo;
    private final ContractFxService fx;
    private final ContractDocumentService documentService;
    private final CompanyAccountProfileRepository profiles;
    private final CompanyRepository companyRepository;
    private final ContactRepository contactRepository;
    private final DealRepository dealRepository;
    private final UserRepository userRepository;
    private final RbacService rbac;
    private final RecordAccessService access;
    private final VisibilityScopeHelper visibilityScope;
    private final com.econz.crm.contract.agreement.AgreementTemplateService agreementTemplates;
    private final AuditLogService audit;
    private final NotificationService notifications;
    private final JdbcTemplate jdbc;

    // ─── Read ──────────────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public Page<ContractSummary> list(String search, ContractKind kind, ContractStatus status, ContractRegion region,
                                      UUID companyId, UUID ownerId, Pageable pageable, User actor) {
        return list(search, kind, status, region, companyId, ownerId, false, pageable, actor);
    }

    /** openOnly: contracts still in progress, that is not completed, rejected or cancelled. */
    @Transactional(readOnly = true)
    public Page<ContractSummary> list(String search, ContractKind kind, ContractStatus status, ContractRegion region,
                                      UUID companyId, UUID ownerId, boolean openOnly, Pageable pageable, User actor) {
        return list(search, kind, status, region, companyId, ownerId, openOnly, false, pageable, actor);
    }

    /** autoOnly: only the drafts the system made for deals. */
    @Transactional(readOnly = true)
    public Page<ContractSummary> list(String search, ContractKind kind, ContractStatus status, ContractRegion region,
                                      UUID companyId, UUID ownerId, boolean openOnly, boolean autoOnly, Pageable pageable, User actor) {
        String q = search == null || search.isBlank() ? null : search.trim();
        VisibilityScopeHelper.VisibilityFlags vf = visibilityScope.resolveFlags(actor);
        boolean all = vf.canSeeAll() || canApprove(actor);
        return contracts.search(q, kind, status, region, companyId, ownerId, openOnly, autoOnly, all, vf.canSeeOwned(), vf.canSeeCreated(),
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

    /** The contracts linked to one deal (a deal page lists only these). Needs access to the deal, like the deal itself. */
    @Transactional(readOnly = true)
    public List<ContractSummary> forDeal(UUID dealId, User actor) {
        Deal deal = dealRepository.findById(dealId)
                .orElseThrow(() -> ResourceNotFoundException.of("Deal", "id", dealId));
        if (!rbac.isAdmin(actor) && !(rbac.hasPermission(actor, "deal.view") && access.canViewDeal(actor, deal))) {
            throw new ForbiddenException("You do not have access to this deal.");
        }
        return contracts.findByDealIdOrderByCreatedAtDesc(dealId).stream()
                .filter(c -> canView(actor, c)).map(this::toSummary).toList();
    }

    /** The contracts one contact signs (a contact page lists only these). Needs access to the contact, like the contact itself. */
    @Transactional(readOnly = true)
    public List<ContractSummary> forContact(UUID contactId, User actor) {
        Contact contact = contactRepository.findById(contactId)
                .orElseThrow(() -> ResourceNotFoundException.of("Contact", "id", contactId));
        if (!rbac.isAdmin(actor) && !(rbac.hasPermission(actor, "contact.view") && access.canViewContact(actor, contact))) {
            throw new ForbiddenException("You do not have access to this contact.");
        }
        return contracts.findBySignatoryContactIdOrderByCreatedAtDesc(contactId).stream()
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
        c.setOwner(actor);   // whoever creates a contract owns it, and that does not change
        apply(c, req, actor, false);
        requireFirstSection(c);
        c.setContractNumber(nextNumber(c.getKind(), c.getRegion()));
        Contract saved = contracts.save(c);
        event(saved, "CREATED", null, ContractStatus.DRAFT, actor, saved.getContractNumber() + " created");
        noteNewContact(saved, actor);
        Deal dealMade = orderDeals.ensureDeal(saved, req.dealBusinessType(), req.dealName(), req.dealCloseDate(), actor);
        if (dealMade != null && req.dealId() == null) {
            event(saved, "DEAL_CREATED", saved.getStatus(), saved.getStatus(), actor, "Deal \"" + dealMade.getDealName() + "\" created for this order");
        }
        dealSync.syncAmounts(saved, actor);
        audit.log(actor, "CONTRACT_CREATED", "CONTRACT", saved.getId(),
                "Contract created: " + saved.getContractNumber() + " (" + saved.getTitle() + ")", null,
                Map.of("kind", saved.getKind().name(), "company", saved.getCustomerName()), null);
        return toView(saved, actor);
    }

    /**
     * A contract made by hand starts with its first section complete: the company's legal details and the signing authority.
     * (The form makes the user fill it in; this keeps every other way in the same.) A draft the system makes for a deal is
     * exempt, and cannot move on until it is complete.
     */
    private void requireFirstSection(Contract c) {
        List<String> company = new ArrayList<>(), signing = new ArrayList<>();
        if (blank(c.getCustomerName())) company.add("legal name");
        if (blank(c.getCustomerShortName())) company.add("short name");
        if (blank(c.getCustomerTaxId())) company.add(c.getRegion() == ContractRegion.IND ? "PAN or GST number" : "VAT / tax number");
        if (blank(c.getCustomerIndustry())) company.add("industry");
        if (blank(c.getCustomerAddress())) company.add("address");
        if (blank(c.getSignatoryName())) signing.add("name");
        if (blank(c.getSignatoryEmail())) signing.add("email");
        if (blank(c.getSignatoryPhone())) signing.add("mobile number");
        if (blank(c.getSignatoryDesignation())) signing.add("designation");
        if (c.getKind() == ContractKind.ORDER && blank(c.getDealType())) signing.add("deal type");
        if (company.isEmpty() && signing.isEmpty()) return;
        StringBuilder msg = new StringBuilder();
        if (!company.isEmpty()) {
            msg.append("The company's ").append(String.join(", ", company)).append(" is missing. These come from the company record and cannot be typed on a contract: ")
                    .append("ask the company's account manager to add them on the company page. ");
        }
        if (!signing.isEmpty()) {
            msg.append("Fill in the signing authority's / deal's ").append(String.join(", ", signing)).append(".");
        }
        throw new IllegalArgumentException(msg.toString().trim());
    }

    /**
     * A draft order made by the system for a deal that entered Negotiation (see {@link DealDraftCreator}). No permission or
     * visibility checks: the deal owner (or account manager) gets it whatever their own access to the company.
     *
     * @param owner who owns the draft
     * @param actor who moved the deal (written on the timeline and the audit log)
     */
    @Transactional
    public Contract createDraftForDeal(ContractRequest req, User owner, User actor, String detail) {
        Contract c = new Contract();
        c.setAutoCreated(true);
        c.setKind(req.kind());
        c.setStatus(ContractStatus.DRAFT);
        c.setCreatedBy(actor != null ? actor : owner);
        c.setOwner(owner);
        apply(c, req, actor != null ? actor : owner, true);
        c.setContractNumber(nextNumber(c.getKind(), c.getRegion()));
        Contract saved = contracts.save(c);
        event(saved, "CREATED", null, ContractStatus.DRAFT, actor, saved.getContractNumber() + " created automatically. " + detail);
        noteNewContact(saved, actor);
        orderDeals.ensureDeal(saved, null, actor);
        dealSync.syncAmounts(saved, actor);
        audit.log(actor, "CONTRACT_CREATED", "CONTRACT", saved.getId(),
                "Contract created automatically: " + saved.getContractNumber() + " (" + saved.getTitle() + ")", null,
                Map.of("kind", saved.getKind().name(), "company", saved.getCustomerName(), "deal", saved.getDeal() != null ? saved.getDeal().getId().toString() : ""), null);
        return saved;
    }

    /** The timeline says so when saving made a CRM contact of the signing authority. */
    private void noteNewContact(Contract c, User actor) {
        if (!c.isSignatoryContactCreated()) return;
        c.setSignatoryContactCreated(false);
        event(c, "CONTACT_CREATED", c.getStatus(), c.getStatus(), actor,
                "Contact " + c.getSignatoryName() + " (" + c.getSignatoryEmail() + ") added to " + c.getCompany().getCompanyName() + " in the CRM");
    }

    @Transactional
    public ContractView update(UUID id, ContractRequest req, User actor) {
        Contract c = requireView(id, actor);
        requireCanEdit(c, actor);
        if (!c.getStatus().isEditable()) {
            throw new IllegalArgumentException("A contract can be changed only while it is a draft or rejected.");
        }
        if (req.kind() != c.getKind()) throw new IllegalArgumentException("The kind of a contract cannot be changed.");
        List<ContractLineItem> dropped = renewalLocked(c) ? requireRenewalEditsOnly(c, req) : List.of();
        apply(c, req, actor, false);
        Contract saved = contracts.save(c);
        event(saved, "UPDATED", saved.getStatus(), saved.getStatus(), actor, "Details updated");
        noteNewContact(saved, actor);
        if (!dropped.isEmpty()) markDroppedFromRenewal(saved, dropped, actor);
        boolean hadDeal = saved.getDeal() != null;
        Deal dealMade = orderDeals.ensureDeal(saved, req.dealBusinessType(), req.dealName(), req.dealCloseDate(), actor);
        if (dealMade != null && !hadDeal) {
            event(saved, "DEAL_CREATED", saved.getStatus(), saved.getStatus(), actor, "Deal \"" + dealMade.getDealName() + "\" created for this order");
        }
        dealSync.syncAmounts(saved, actor);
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
        Deal autoDeal = c.getDeal();
        contracts.delete(c);
        contracts.flush();
        audit.log(actor, "CONTRACT_DELETED", "CONTRACT", id, "Contract deleted: " + c.getContractNumber(), null, null, null);
        removeAutoCreatedDeal(autoDeal, c, actor);
    }

    /**
     * An order made on the Contracts page brings its own deal ({@link OrderDealCreator}). When that order is deleted, the deal the
     * system made for it goes too, so no empty deal is left behind (and a new order does not leave two deals with one name). It only
     * goes when it was made by the system for this order, it is still at Lead or Negotiation, and no other contract uses it. A deal
     * someone made themselves, or one that has moved on, is never touched.
     */
    private void removeAutoCreatedDeal(Deal deal, Contract deleted, User actor) {
        if (deal == null || deleted.getKind() != ContractKind.ORDER) return;
        String description = deal.getDescription();
        if (description == null || !description.startsWith("Created automatically with the order ")) return;
        String stage = deal.getDealStage() == null ? "" : deal.getDealStage().trim();
        if (!ContractDealSync.LEAD.equalsIgnoreCase(stage) && !ContractDealSync.NEGOTIATION.equalsIgnoreCase(stage)) return;
        if (!contracts.findByDealIdOrderByCreatedAtDesc(deal.getId()).isEmpty()) return;
        UUID dealId = deal.getId();
        String dealName = deal.getDealName();
        dealRepository.delete(deal);
        audit.log(actor, "DEAL_DELETED", "DEAL", dealId,
                "Deal deleted with its order " + deleted.getContractNumber() + ": " + dealName,
                Map.of("id", dealId.toString(), "name", String.valueOf(dealName)), null, null);
    }

    // ─── Workflow ──────────────────────────────────────────────────────────────

    @Transactional
    public ContractView submit(UUID id, User actor) {
        Contract c = requireView(id, actor);
        requireCanEdit(c, actor);
        validateReadyToSubmit(c);
        User manager = renewals.approvalManager(c);
        boolean managerFirst = manager != null && !manager.getId().equals(actor.getId());
        ContractStatus target = managerFirst ? ContractStatus.PENDING_MANAGER_APPROVAL : ContractStatus.PENDING_APPROVAL;
        requireTransition(c, target);
        c.setManagerApproverId(managerFirst ? manager.getId() : null);
        c.setManagerWaitSince(managerFirst ? java.time.LocalDateTime.now(java.time.ZoneOffset.UTC) : null);
        c.setManagerRemindedAt(null);
        c.setManagerEscalatedAt(null);
        String role = "account manager";
        changeStatus(c, target, actor, managerFirst
                ? actor.getDisplayName() + " submitted it to " + manager.getDisplayName() + " for approval as the company's " + role + ". After that it goes to RevOps."
                : "Submitted for approval");
        if (manager == null) {
            event(c, "MANAGER_APPROVAL_SKIPPED", c.getStatus(), c.getStatus(), actor, "The company has no " + role + ", so there was no manager approval.");
        } else if (!managerFirst) {
            event(c, "MANAGER_APPROVAL_SKIPPED", c.getStatus(), c.getStatus(), actor, "Sent by the " + role + ", so there was no separate manager approval.");
        }
        c.setRejectionReason(null);
        documentService.generate(c, actor, "Submitted for approval");
        if (managerFirst) {
            notifications.notify(manager, actor, NotificationService.Draft.of(NotificationType.CONTRACT_SUBMITTED, "CONTRACT",
                    "Contract waiting for your approval",
                    actor.getDisplayName() + " submitted " + c.getContractNumber() + " (" + c.getCustomerName() + ") for your approval as " + role + ".",
                    c.getId(), c.getContractNumber(), NotificationService.linkFor("CONTRACT", c.getId())));
        } else {
            notifyApprovers(c, actor);
        }
        return toView(contracts.save(c), actor);
    }

    void notifyApprovers(Contract c, User actor, String title, String message) {
        for (User approver : userRepository.findAll()) {
            if (rbac.hasPermission(approver, "contract.approve")) {
                notifications.notify(approver, actor, NotificationService.Draft.of(NotificationType.CONTRACT_SUBMITTED, "CONTRACT",
                        title, message, c.getId(), c.getContractNumber(), NotificationService.linkFor("CONTRACT", c.getId())));
            }
        }
    }

    void notifyApprovers(Contract c, User actor) {
        for (User approver : userRepository.findAll()) {
            if (rbac.hasPermission(approver, "contract.approve")) {
                notifications.notify(approver, actor, NotificationService.Draft.of(NotificationType.CONTRACT_SUBMITTED, "CONTRACT",
                        "Contract waiting for your approval",
                        actor.getDisplayName() + " submitted " + c.getContractNumber() + " (" + c.getCustomerName() + ").",
                        c.getId(), c.getContractNumber(), NotificationService.linkFor("CONTRACT", c.getId())));
            }
        }
    }

    /** True when the user may decide at the manager step: the approving manager, an administrator or a contract manager. */
    boolean canDecideAsManager(User actor, Contract c) {
        if (c.getStatus() != ContractStatus.PENDING_MANAGER_APPROVAL) return false;
        User m = renewals.approvalManager(c);
        return (m != null && m.getId().equals(actor.getId())) || rbac.isAdmin(actor) || rbac.hasPermission(actor, "contract.manage");
    }

    private void requireManagerDecision(Contract c, User actor) {
        if (!canDecideAsManager(actor, c)) {
            throw new ForbiddenException("Only the company's account manager can approve or reject this at this step.");
        }
    }

    @Transactional
    public ContractView approve(UUID id, User actor) {
        Contract c = requireView(id, actor);
        if (c.getStatus() == ContractStatus.PENDING_MANAGER_APPROVAL) {
            requireManagerDecision(c, actor);
            requireTransition(c, ContractStatus.PENDING_APPROVAL);
            User expected = renewals.approvalManager(c);
            String role = "account manager";
            boolean inPlace = expected != null && !expected.getId().equals(actor.getId());
            changeStatus(c, ContractStatus.PENDING_APPROVAL, actor, inPlace
                    ? actor.getDisplayName() + " approved it in place of " + expected.getDisplayName() + ", the company's " + role + ". Now with RevOps."
                    : actor.getDisplayName() + " approved it as the company's " + role + ". Now with RevOps.");
            notifyApprovers(c, actor);
            notifyOwner(c, actor, "Manager approved", actor.getDisplayName() + " approved " + c.getContractNumber() + ". It is now with RevOps.");
            return toView(contracts.save(c), actor);
        }
        requireApprover(actor);
        requireTransition(c, ContractStatus.APPROVED);
        changeStatus(c, ContractStatus.APPROVED, actor, "Approved");
        notifyOwner(c, actor, "Contract approved", actor.getDisplayName() + " approved " + c.getContractNumber() + ".");
        return toView(contracts.save(c), actor);
    }

    @Transactional
    public ContractView reject(UUID id, String reason, User actor) {
        Contract c = requireView(id, actor);
        if (c.getStatus() == ContractStatus.PENDING_MANAGER_APPROVAL) requireManagerDecision(c, actor);
        else {
            requireApprover(actor);
            if (c.getStatus() != ContractStatus.PENDING_APPROVAL) {
                throw new IllegalArgumentException("Only a contract that is waiting for approval can be rejected.");
            }
        }
        requireTransition(c, ContractStatus.REJECTED);
        c.setRejectionReason(reason.trim());
        changeStatus(c, ContractStatus.REJECTED, actor, "Rejected: " + reason.trim());
        notifyOwner(c, actor, "Contract rejected",
                actor.getDisplayName() + " rejected " + c.getContractNumber() + ": " + reason.trim());
        return toView(contracts.save(c), actor);
    }

    /** Contracts waiting for this person as the company's manager (an administrator or contract manager sees all of them). */
    @Transactional(readOnly = true)
    public List<ContractSummary> awaitingManager(User actor) {
        rbac.requirePermission(actor, "contract.view");
        return contracts.findByStatusOrderByUpdatedAtAsc(ContractStatus.PENDING_MANAGER_APPROVAL).stream()
                .filter(c -> canDecideAsManager(actor, c)).map(this::toSummary).toList();
    }

    /** Back to draft: the owner pulls a submitted contract back, an approver sends it back, or a rejected one is reopened. */
    @Transactional
    public ContractView reopen(UUID id, User actor) {
        Contract c = requireView(id, actor);
        boolean managerSendsBack = c.getStatus() == ContractStatus.PENDING_MANAGER_APPROVAL && canDecideAsManager(actor, c);
        if (!managerSendsBack && !(canApprove(actor) && c.getStatus() != ContractStatus.REJECTED)) requireCanEdit(c, actor);
        requireTransition(c, ContractStatus.DRAFT);
        documentService.clearSigners(c.getId()); // signatures given on an earlier version no longer apply
        c.setTemplateId(null);                     // the next documents use the latest wording
        changeStatus(c, ContractStatus.DRAFT, actor, c.getStatus() == ContractStatus.REJECTED ? "Reopened for changes"
                : c.getStatus() == ContractStatus.CHANGES_REQUESTED ? "Reopened to make the changes the customer asked for; it is approved and signed again before it goes back"
                : "Returned to draft");
        return toView(contracts.save(c), actor);
    }

    @Transactional(readOnly = true)
    public String numberOf(UUID id, User actor) {
        return requireView(id, actor).getContractNumber();
    }

    /** The agreement as an editable Word document, drawn from the contract as it stands (no watermark, no signatures). */
    @Transactional(readOnly = true)
    public byte[] wordCopy(UUID id, User actor) {
        Contract c = requireView(id, actor);
        return com.econz.crm.contract.agreement.AgreementDocx.render(c, agreementTemplates.sourceFor(c));
    }

    /** Everything that follows a completed contract. Called whenever a contract reaches COMPLETED. */
    void afterCompleted(Contract c, User actor) {
        fx.lockOn(c); // the contract keeps the exchange rate of the day it was completed
        ContractRenewalService.Result r = renewals.createRenewals(c, actor);
        boolean first = true;
        for (Deal d : r.deals()) {
            event(c, "RENEWAL_DEAL_CREATED", c.getStatus(), c.getStatus(), actor,
                    "Renewal deal created: " + d.getDealName() + (first && r.contactCreated() ? " (new contact made from the signing authority)" : ""));
            first = false;
        }
        if (r.deals().isEmpty() && r.reason() != null) {
            event(c, "RENEWAL_DEAL_SKIPPED", c.getStatus(), c.getStatus(), actor, "No renewal deal was created: " + r.reason() + ".");
        }
        // the renewal deals still to come are made ContractRenewalService.RENEWAL_LEAD_DAYS days before each renewal date
        java.util.TreeSet<LocalDate> later = new java.util.TreeSet<>();
        for (ContractLineItem l : c.getLineItems()) {
            if (l.isRenewalEnabled() && l.getRenewalDealId() == null && l.getRenewalDate() != null
                    && (l.getDomain() == null || l.getDomain().getStatus() != CompanyDomain.Status.LOST)) later.add(l.getRenewalDate());
        }
        if (!later.isEmpty()) {
            java.time.format.DateTimeFormatter f = java.time.format.DateTimeFormatter.ofPattern("dd/MM/yyyy");
            event(c, "RENEWAL_SCHEDULED", c.getStatus(), c.getStatus(), actor,
                    "Renewal deals will be created " + ContractRenewalService.RENEWAL_LEAD_DAYS + " days before each renewal date (next renewal: "
                            + later.first().format(f) + ").");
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

    /**
     * Cancels the unfinished order of a deal, for a system action (a domain marked lost): no permission checks, because the
     * person acting need not work on contracts. A finished order (completed, cancelled) is left alone.
     *
     * @return the number of the order that was cancelled, or null when there was nothing to cancel
     */
    @Transactional
    public String cancelOrderOfDeal(UUID dealId, User actor, String reason) {
        Contract c = contracts.findLiveOrderOfDeal(dealId).orElse(null);
        if (c == null || !c.getStatus().allowedNext().contains(ContractStatus.CANCELLED)) return null;
        changeStatus(c, ContractStatus.CANCELLED, actor, "Cancelled: " + reason);
        notifyOwner(c, actor, "Contract cancelled", c.getContractNumber() + " was cancelled: " + reason);
        contracts.save(c);
        return c.getContractNumber();
    }

    /**
     * Deletes a deal's contract when it is still an untouched draft (no products yet), for a system action: the deal is being
     * deleted and takes its empty draft with it. Anything further along is left alone.
     *
     * @return true when the draft was deleted
     */
    @Transactional
    public boolean deleteIfUntouchedDraft(Contract c, User actor) {
        if (c == null || c.getStatus() != ContractStatus.DRAFT || !c.getLineItems().isEmpty()) return false;
        String number = c.getContractNumber();
        contracts.delete(c);
        audit.log(actor, "CONTRACT_DELETED", "CONTRACT", c.getId(), "Draft contract deleted with its deal: " + number, null, null, null);
        return true;
    }

    /**
     * A renewal contract (made from a renewal deal, so it has source products) keeps those products: their SKU, domain, plan and
     * dates are fixed. The quantity, prices, discount, credit and payment plan can change, a product can be removed (not the
     * last one), and whether it renews again is still the user's choice. New products belong in a new deal.
     */
    boolean renewalLocked(Contract c) {
        return c.getKind() == ContractKind.ORDER && c.getStatus().isEditable() && c.getDeal() != null && c.getId() != null
                && lineRepo.existsByRenewalDealId(c.getDeal().getId());
    }

    /** @return the products of the renewal that the request leaves out (the customer is not renewing them) */
    private List<ContractLineItem> requireRenewalEditsOnly(Contract c, ContractRequest req) {
        String rule = "On a renewal the products, domains, plans and dates are fixed. Change the quantity and prices, or remove a product.";
        if (!"RENEWAL".equalsIgnoreCase(c.getDealType()) || !"RENEWAL".equalsIgnoreCase(req.dealType())) throw new IllegalArgumentException(rule);
        List<LineItemRequest> items = req.lineItems() == null ? List.of() : req.lineItems();
        if (items.isEmpty()) throw new IllegalArgumentException("A renewal needs at least one product. To drop the renewal, cancel the contract.");
        List<ContractLineItem> pool = new ArrayList<>(c.getLineItems());
        for (LineItemRequest r : items) {
            ContractLineItem match = pool.stream().filter(l -> l.getSkuId().equals(r.skuId())
                    && l.getSubscriptionPlan() == r.subscriptionPlan()
                    && java.util.Objects.equals(l.getDomain() == null ? null : l.getDomain().getId(), r.domainId())
                    && java.util.Objects.equals(l.getStartDate(), r.startDate())
                    && (r.endDate() == null || java.util.Objects.equals(l.getEndDate(), r.endDate()))).findFirst().orElse(null);
            if (match == null) throw new IllegalArgumentException(rule);
            pool.remove(match);
        }
        return pool;
    }

    /**
     * Products taken off a renewal contract were not renewed: the order they came from says so ("Dropped from the renewal"), so it
     * does not look as if they had been.
     */
    private void markDroppedFromRenewal(Contract renewal, List<ContractLineItem> dropped, User actor) {
        if (renewal.getDeal() == null) return;
        List<ContractLineItem> sources = lineRepo.findByRenewalDealId(renewal.getDeal().getId());
        for (ContractLineItem gone : dropped) {
            UUID goneDomain = gone.getDomain() == null ? null : gone.getDomain().getId();
            for (ContractLineItem src : sources) {
                if (!src.isRenewalEnabled() || !java.util.Objects.equals(src.getSkuId(), gone.getSkuId())
                        || src.getSubscriptionPlan() != gone.getSubscriptionPlan()
                        || !java.util.Objects.equals(src.getDomain() == null ? null : src.getDomain().getId(), goneDomain)
                        || !java.util.Objects.equals(src.getRenewalDate(), gone.getStartDate())) {
                    continue;
                }
                src.setRenewalEnabled(false);
                String where = gone.getDomain() != null ? " (" + gone.getDomain().getDomain() + ")" : "";
                event(src.getContract(), "RENEWAL_DROPPED", src.getContract().getStatus(), src.getContract().getStatus(), actor,
                        gone.getProductName() + where + " was dropped from the renewal " + renewal.getContractNumber() + ": the customer is not renewing it.");
                break;
            }
        }
    }

    /** Taking a product off renewal after the order is completed: the owner, the company's account manager, and those who manage contracts. */
    boolean canStopRenewal(User actor, Contract c) {
        if (c.getKind() != ContractKind.ORDER || c.getStatus() != ContractStatus.COMPLETED || actor == null) return false;
        if (c.getLineItems().stream().noneMatch(l -> l.isRenewalEnabled() && l.getRenewalDealId() == null)) return false;
        return rbac.hasPermission(actor, "contract.view") && (rbac.isAdmin(actor) || canApprove(actor) || rbac.hasPermission(actor, "contract.manage")
                || renewals.isManager(c, actor) || (c.getOwner() != null && c.getOwner().getId().equals(actor.getId())));
    }

    /**
     * The customer will not renew one product: its renewal is turned off, so no renewal deal is made for it. Only while its renewal
     * deal does not exist yet; once it does, the renewal's own contract decides (cancel it, or close the deal as lost).
     */
    @Transactional
    public ContractView stopRenewal(UUID contractId, UUID lineId, User actor) {
        Contract c = requireView(contractId, actor);
        if (!canStopRenewal(actor, c)) throw new ForbiddenException("You cannot take products off renewal on this contract.");
        ContractLineItem line = c.getLineItems().stream().filter(l -> l.getId().equals(lineId)).findFirst()
                .orElseThrow(() -> ResourceNotFoundException.of("Product", "id", lineId));
        if (!line.isRenewalEnabled() || line.getRenewalDealId() != null) {
            throw new IllegalArgumentException("This product is not waiting for a renewal deal, so there is nothing to stop.");
        }
        line.setRenewalEnabled(false);
        line.setRenewalDate(null);
        String where = line.getDomain() != null ? " (" + line.getDomain().getDomain() + ")" : "";
        event(c, "RENEWAL_STOPPED", c.getStatus(), c.getStatus(), actor, "Renewal stopped for " + line.getProductName() + where + ": the customer will not renew it.");
        audit.log(actor, "CONTRACT_RENEWAL_STOPPED", "CONTRACT", c.getId(),
                c.getContractNumber() + ": renewal stopped for " + line.getProductName() + where, null, null, null);
        return toView(contracts.save(c), actor);
    }

    /** True when the deal has a contract that is not finished and can still be dropped (used to tell what marking a domain lost will do). */
    @Transactional(readOnly = true)
    public boolean hasCancellableOrderOfDeal(UUID dealId) {
        return contracts.findLiveOrderOfDeal(dealId)
                .filter(c -> c.getStatus() != ContractStatus.COMPLETED && c.getStatus().allowedNext().contains(ContractStatus.CANCELLED)).isPresent();
    }

    /** What happened to the unfinished order of a deal when one of its domains was marked lost. */
    public record DomainDrop(String contractNumber, boolean removed, boolean locked) {}

    /**
     * A domain was marked lost: its products leave the unfinished order of the deal (system action, no permission checks).
     * Only a draft or rejected order can be changed; one further along is left as it is and reported as locked, so the owner
     * can pull it back. Returns null when the deal has no order or the order has nothing of that domain.
     */
    @Transactional
    public DomainDrop dropDomainFromOrderOfDeal(UUID dealId, UUID domainId, User actor, String reason) {
        Contract c = contracts.findLiveOrderOfDeal(dealId).orElse(null);
        if (c == null || c.getStatus() == ContractStatus.COMPLETED) return null;
        boolean has = c.getLineItems().stream().anyMatch(l -> l.getDomain() != null && l.getDomain().getId().equals(domainId));
        if (!has) return null;
        if (!c.getStatus().isEditable()) return new DomainDrop(c.getContractNumber(), false, true);
        c.getLineItems().removeIf(l -> l.getDomain() != null && l.getDomain().getId().equals(domainId));
        recalculate(c);
        event(c, "UPDATED", c.getStatus(), c.getStatus(), actor, "Products of a lost domain removed: " + reason);
        Contract saved = contracts.save(c);
        dealSync.syncAmounts(saved, actor);
        notifyOwner(saved, actor, "Products removed from the contract", saved.getContractNumber() + ": " + reason);
        return new DomainDrop(saved.getContractNumber(), true, false);
    }

    // ─── Access ────────────────────────────────────────────────────────────────

    boolean canApprove(User actor) {
        return rbac.hasPermission(actor, "contract.approve");
    }

    boolean canView(User actor, Contract c) {
        if (!rbac.hasPermission(actor, "contract.view")) return false;
        return rbac.isAdmin(actor) || canApprove(actor) || access.canViewContract(actor, c) || renewals.isManager(c, actor);
    }

    /**
     * Switching a contract to the customer's own signing tool, uploading their signed copy and recording a decline:
     * the company's account manager, an administrator, or someone who manages contracts.
     */
    boolean canUseExternalSigning(User actor, Contract c) {
        return rbac.hasPermission(actor, "contract.view")
                && (rbac.isAdmin(actor) || rbac.hasPermission(actor, "contract.manage") || renewals.isManager(c, actor));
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
        String dealNote = dealSync.onStatusChange(c, from, target, actor);
        if (dealNote != null) event(c, "DEAL_UPDATED", target, target, actor, actorName, dealNote);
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
        if (blank(c.getSignatoryPhone())) missing.add("signing authority mobile number");
        if (blank(c.getSignatoryDesignation())) missing.add("signing authority designation");
        // the customer's legal details come from the company record, for orders and NDAs alike
        if (blank(c.getCustomerName())) missing.add("customer company name");
        if (blank(c.getCustomerShortName())) missing.add("company short name");
        if (blank(c.getCustomerTaxId())) missing.add(c.getRegion() == ContractRegion.IND ? "PAN or GST number" : "VAT / tax number");
        if (blank(c.getCustomerIndustry())) missing.add("industry");
        if (blank(c.getCustomerAddress())) missing.add("customer company address");
        if (c.getKind() == ContractKind.ORDER) {
            if (blank(c.getDealType())) missing.add("deal type");
            if (c.getLineItems().isEmpty()) {
                missing.add("at least one product");
            } else {
                for (ContractLineItem l : c.getLineItems()) {
                    String what = l.getProductName();
                    if (l.getDomain() == null) missing.add("the domain of " + what);
                    if (l.getStartDate() == null) missing.add("the start date of " + what);
                    if (l.getSubscriptionPlan().recurring()) {
                        if (l.getSubscriptionPlan().fixedMonths() != null && l.getEndDate() == null) missing.add("the end date of " + what);
                        if (l.isRenewalEnabled() && l.getRenewalDate() == null) missing.add("the renewal date of " + what);
                    }
                }
                if (c.getTotalValue() == null || c.getTotalValue().signum() <= 0) missing.add("a selling price above zero");
            }
        } else {
            if (c.getStartDate() == null) missing.add("start date");
            if (c.getNdaMutual() == null) missing.add("whether the NDA is mutual or one-way");
            if (c.getNdaConfidentialityYears() == null) missing.add("confidentiality period");
            if (blank(c.getNdaGoverningLaw())) missing.add("governing law");
            if (blank(c.getNdaPurpose())) missing.add("purpose");
        }
        if (!missing.isEmpty()) {
            throw new IllegalArgumentException("Before submitting, add: " + String.join(", ", missing) + ".");
        }
    }

    // ─── Applying a request ────────────────────────────────────────────────────

    /** @param system made by the system for a deal: no access checks for the user */
    private void apply(Contract c, ContractRequest req, User actor, boolean system) {
        Company company = companyRepository.findById(req.companyId())
                .orElseThrow(() -> ResourceNotFoundException.of("Company", "id", req.companyId()));
        if (!system && !rbac.isAdmin(actor) && !access.canViewCompany(actor, company)) {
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

        // Deal link (orders only, optional): the deal must belong to the same company and be visible to the user, and a
        // deal has one order at a time (its stage and amounts follow that order). NDAs are not connected to deals.
        if (req.kind() == ContractKind.NDA) {
            c.setDeal(null);
        } else if (req.dealId() == null) {
            // an order keeps its deal; one without any gets one made when it is saved (OrderDealCreator)
        } else {
            Deal deal = dealRepository.findById(req.dealId())
                    .orElseThrow(() -> ResourceNotFoundException.of("Deal", "id", req.dealId()));
            if (!deal.getCompany().getId().equals(company.getId())) {
                throw new IllegalArgumentException("The deal belongs to a different company.");
            }
            if (!system && !rbac.isAdmin(actor) && !(rbac.hasPermission(actor, "deal.view") && access.canViewDeal(actor, deal))) {
                throw new ForbiddenException("You do not have access to this deal.");
            }
            for (Contract other : contracts.findLiveOrdersOfDeal(deal.getId())) {
                if (!other.getId().equals(c.getId())) {
                    throw new IllegalArgumentException("The deal \"" + deal.getDealName() + "\" already has the order " + other.getContractNumber()
                            + ". A deal has one order: cancel that one first, or create a new deal for this order.");
                }
            }
            c.setDeal(deal);
        }

        // Deal type and its partner discount, the percent off the list price (orders only).
        if (req.kind() == ContractKind.ORDER && !blank(req.dealType())) {
            ContractDealType type = dealTypes.findById(req.dealType().trim().toUpperCase())
                    .filter(ContractDealType::isActive)
                    .orElseThrow(() -> new IllegalArgumentException("Unknown deal type: " + req.dealType()));
            c.setDealType(type.getCode());
            c.setPartnerDiscount(type.getPartnerDiscount());
        } else {
            c.setDealType(null);
            c.setPartnerDiscount(null);
        }

        applyCustomer(c, req, company);
        applySignatory(c, req, company, actor);

        if (req.kind() == ContractKind.NDA) {
            c.setNdaMutual(req.ndaMutual());
            c.setNdaConfidentialityYears(req.ndaConfidentialityYears());
            c.setNdaGoverningLaw(blankToNull(req.ndaGoverningLaw()));
            c.setNdaPurpose(blankToNull(req.ndaPurpose()));
            c.getLineItems().clear();
            c.setBillTo(null);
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

    /** Customer details: what the request says, otherwise the company's account profile, otherwise the company itself. */
    private void applyCustomer(Contract c, ContractRequest req, Company company) {
        CompanyAccountProfile p = profiles.findById(company.getId()).orElse(null);
        // The legal details belong to the company record and are not edited on a contract: the record wins, and what the request
        // carries is used only for a company that has no record of them (and such a contract cannot be made by hand).
        String name = firstNonBlank(p != null ? p.getLegalName() : null, req.customerName(), company.getCompanyName());
        c.setCustomerName(name);
        c.setCustomerShortName(firstNonBlank(p != null ? p.getShortName() : null, req.customerShortName(), null));
        c.setCustomerIndustry(firstNonBlank(p != null ? p.getIndustry() : null, req.customerIndustry(), company.getIndustry()));
        c.setCustomerAddress(firstNonBlank(p != null ? p.getLegalAddress() : null, req.customerAddress(), null));
        // Which of the company's numbers goes on the contract (PAN or GST for India) is the user's choice; the number itself is the record's.
        String wanted = blank(req.customerTaxType()) ? "" : req.customerTaxType().trim().toUpperCase();
        String profileTax = null, pickedType = null;
        if (p != null) {
            if ("PAN".equals(wanted) && !blank(p.getPanNumber())) { profileTax = p.getPanNumber(); pickedType = "PAN"; }
            else if ("GST".equals(wanted) && !blank(p.getGstNumber())) { profileTax = p.getGstNumber(); pickedType = "GST"; }
            else if ("VAT".equals(wanted) && !blank(p.getVatNumber())) { profileTax = p.getVatNumber(); pickedType = "VAT"; }
            else {
                profileTax = c.getRegion() == ContractRegion.IND
                        ? firstNonBlank(p.getGstNumber(), p.getVatNumber(), null) : firstNonBlank(p.getVatNumber(), p.getGstNumber(), null);
            }
        }
        c.setCustomerTaxId(firstNonBlank(profileTax, req.customerTaxId(), null));
        c.setCustomerTaxType(pickedType != null ? pickedType : taxType(profileTax != null ? null : req.customerTaxType(), c.getRegion(), c.getCustomerTaxId(), p));
        c.setVatPercent(req.vatPercent() != null ? req.vatPercent() : (p != null ? p.getDefaultVatPercent() : null));
        c.setBillTo(req.kind() == ContractKind.ORDER ? (req.billTo() != null ? req.billTo() : BillTo.DIRECT) : null);
        c.setCcEmails(normalizeEmails(req.ccEmails()));
        // the agreement template: a change on a draft means its next documents use the newly chosen one
        UUID chosen = agreementTemplates.validChoice(req.templateDocId(), c.getKind() != null ? c.getKind() : req.kind());
        if (!java.util.Objects.equals(chosen, c.getTemplateDocId())) {
            c.setTemplateDocId(chosen);
            c.setTemplateId(null);
        }
    }

    private void applySignatory(Contract c, ContractRequest req, Company company, User actor) {
        Contact contact = null;
        if (req.signatoryContactId() != null) {
            contact = contactRepository.findById(req.signatoryContactId())
                    .orElseThrow(() -> ResourceNotFoundException.of("Contact", "id", req.signatoryContactId()));
            if (contact.getCompany() == null || !contact.getCompany().getId().equals(company.getId())) {
                throw new IllegalArgumentException("The signing authority must be a contact of this company.");
            }
            // a contract that belongs to a deal is signed by one of that deal's contacts
            if (c.getDeal() != null && !c.getDeal().getDealContacts().isEmpty()) {
                UUID picked = contact.getId();
                if (c.getDeal().getDealContacts().stream().noneMatch(dc -> dc.getContact().getId().equals(picked))) {
                    throw new IllegalArgumentException("The signing authority must be one of the deal's contacts. Add the person to the deal first, or choose one of its contacts.");
                }
            }
        }
        c.setSignatoryContact(contact);
        String contactName = contact == null ? null : (contact.getFirstName() + " " + contact.getLastName()).trim();
        c.setSignatoryName(firstNonBlank(req.signatoryName(), contactName, null));
        c.setSignatoryEmail(firstNonBlank(req.signatoryEmail(), contact != null ? contact.getEmail() : null, null));
        c.setSignatoryPhone(firstNonBlank(req.signatoryPhone(), contact != null ? firstNonBlank(contact.getPhone(), contact.getMobilePhone(), null) : null, null));
        c.setSignatoryDesignation(firstNonBlank(req.signatoryDesignation(), contact != null ? contact.getJobTitle() : null, null));
        c.setSignatoryAddress(firstNonBlank(req.signatoryAddress(), contact != null ? contact.getAddress() : null, null));
        // typed in by hand: the person gets a CRM contact right away (or is linked to the company's contact with that email)
        if (contact == null) renewals.ensureSignatoryContact(c, actor);
    }

    /**
     * Replaces the lines. Each line takes its names and its list price (in the contract's currency) from the catalogue and
     * works out the rest with {@link LinePricing}; all of it is copied onto the line, so a later catalogue or deal type change
     * never alters a contract. End and renewal dates fill themselves in from the plan. The contract's value, cost, ACV and
     * dates are then the totals of the lines.
     */
    private void applyLineItems(Contract c, List<LineItemRequest> items) {
        Set<UUID> keptDomains = new HashSet<>();
        for (ContractLineItem old : c.getLineItems()) if (old.getDomain() != null) keptDomains.add(old.getDomain().getId());
        c.getLineItems().clear();
        if (items == null) return;
        BigDecimal dealTypeDiscount = c.getPartnerDiscount() == null ? BigDecimal.ZERO : c.getPartnerDiscount();
        int pos = 0;
        for (LineItemRequest r : items) {
            ProductSku sku = skus.findById(r.skuId()).orElseThrow(() -> ResourceNotFoundException.of("SKU", "id", r.skuId()));
            ProductSkuPrice price = sku.priceFor(c.getCurrency(), r.subscriptionPlan());
            if (price == null) {
                throw new IllegalArgumentException(sku.getName() + " has no " + r.subscriptionPlan().label() + " price in " + c.getCurrency()
                        + ". Add it in Contracts > Products & rates, or choose another plan.");
            }
            int creditDays = r.creditDays() == null ? 0 : r.creditDays();
            if (!LinePricing.CREDIT_DAYS.contains(creditDays)) {
                throw new IllegalArgumentException("Credit limit must be one of " + LinePricing.CREDIT_DAYS + " days.");
            }

            SubscriptionPlan plan = r.subscriptionPlan();
            LocalDate start = r.startDate();
            LocalDate end = r.endDate();
            LocalDate renewal = r.renewalDate();
            // a recurring product is considered for renewal unless the user turned that off; only then does it have a renewal date
            boolean renews = plan.recurring() && (r.renewalEnabled() == null || r.renewalEnabled());
            if (!plan.recurring()) {
                end = null;
                renewal = null;
            } else {
                // a committed plan ends when the commitment does; Flex runs month to month and has an end date only if given
                if (end == null && start != null && plan.fixedMonths() != null) end = start.plusMonths(plan.fixedMonths()).minusDays(1);
                // as in Orbit, a line that renews comes up for renewal a year after it starts unless a date was given
                if (!renews) renewal = null;
                else if (renewal == null) renewal = LinePricing.renewalDate(plan, start);
            }
            if (start != null && end != null && end.isBefore(start)) {
                throw new IllegalArgumentException("The end date of " + sku.getName() + " cannot be before its start date.");
            }
            Integer months = LinePricing.termMonths(plan, start, end);

            ContractLineItem li = new ContractLineItem();
            li.setContract(c);
            li.setPosition(pos++);
            li.setSkuId(sku.getId());
            li.setSkuCode(sku.getCode());
            li.setProductName(sku.getName());
            li.setFamilyName(sku.getFamily().getName());
            li.setCategoryName(sku.getFamily().getCategory().getName());
            li.setQuantity(r.quantity());
            li.setSubscriptionPlan(plan);
            li.setPaymentPlan(r.paymentPlan());
            li.setCreditDays(creditDays);
            li.setDomain(lineDomain(r.domainId(), c, keptDomains));
            li.setStartDate(start);
            li.setEndDate(end);
            li.setRenewalDate(renewal);
            li.setRenewalEnabled(renews);
            li.setTermMonths(months);

            BigDecimal partner = sku.isPartnerDiscount() ? dealTypeDiscount : BigDecimal.ZERO;
            BigDecimal google = r.googleDiscountPercent() == null ? BigDecimal.ZERO : r.googleDiscountPercent();
            BigDecimal unitSell = r.unitSellPrice().setScale(2, RoundingMode.HALF_UP);
            LinePricing.Result res = LinePricing.compute(price.getUnitPrice(), plan, r.quantity(), partner, google, unitSell);
            li.setUnitPrice(res.unitList());
            li.setListTotal(res.listTotal());
            li.setPartnerDiscountPercent(partner);
            li.setGoogleDiscountPercent(google);
            li.setBuyPrice(res.buyPrice());
            li.setUnitSellPrice(unitSell);
            li.setSchedule(sku.getSchedule());
            li.setLineTotal(res.sell());
            BigDecimal discount = res.customerDiscountPercent() == null ? BigDecimal.ZERO : res.customerDiscountPercent();
            li.setDiscountPercent(discount.max(BigDecimal.ZERO).min(HUNDRED));
            c.getLineItems().add(li);
        }
    }

    /** The domain a line is for: it must belong to the contract's company and must not be lost (unless the line already had it). */
    private CompanyDomain lineDomain(UUID domainId, Contract c, Set<UUID> keptDomains) {
        if (domainId == null) return null;
        CompanyDomain d = domains.findById(domainId).orElseThrow(() -> ResourceNotFoundException.of("Domain", "id", domainId));
        if (!d.getCompanyId().equals(c.getCompany().getId())) throw new IllegalArgumentException("The domain belongs to a different company.");
        if (d.getStatus() == CompanyDomain.Status.LOST && !keptDomains.contains(d.getId())) {
            throw new IllegalArgumentException(d.getDomain() + " is marked as lost. Mark it active again before making a contract for it.");
        }
        return d;
    }

    /**
     * Contract value = sum of the selling prices; cost = sum of the buy prices; ACV = sum of the lines' annual values (a
     * one-time line has none). The contract runs from the first start date to the last end date, and its domain is the
     * first line's.
     */
    private void recalculate(Contract c) {
        if (c.getKind() != ContractKind.ORDER || c.getLineItems().isEmpty()) {
            c.setTotalValue(c.getKind() == ContractKind.ORDER ? BigDecimal.ZERO : null);
            c.setTotalCost(null);
            c.setAcv(null);
            if (c.getKind() == ContractKind.ORDER) {
                c.setStartDate(null);
                c.setEndDate(null);
                c.setTermMonths(null);
                c.setDomain(null);
            }
            return;
        }
        BigDecimal total = BigDecimal.ZERO;
        BigDecimal cost = BigDecimal.ZERO;
        BigDecimal acv = BigDecimal.ZERO;
        LocalDate start = null;
        LocalDate end = null;
        for (ContractLineItem l : c.getLineItems()) {
            total = total.add(l.getLineTotal());
            cost = cost.add(l.getBuyPrice() == null ? BigDecimal.ZERO : l.getBuyPrice());
            acv = acv.add(LinePricing.acv(l.getSubscriptionPlan(), l.getLineTotal()));
            if (l.getStartDate() != null && (start == null || l.getStartDate().isBefore(start))) start = l.getStartDate();
            LocalDate last = l.getEndDate() != null ? l.getEndDate() : l.getStartDate();
            if (last != null && (end == null || last.isAfter(end))) end = last;
        }
        c.setTotalValue(total);
        c.setTotalCost(cost.setScale(2, RoundingMode.HALF_UP));
        c.setAcv(acv.setScale(2, RoundingMode.HALF_UP));
        c.setStartDate(start);
        c.setEndDate(end);
        c.setTermMonths(monthsBetween(start, end));
        c.setDomain(c.getLineItems().get(0).getDomain());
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
                person(c.getOwner()), c.getSignatoryName(), c.getCreatedAt(), c.getUpdatedAt(), lifecycle(c), c.isAutoCreated());
    }

    /**
     * What a contract costs Econz (buy price, profit, margin) is shown to the people who work on it or decide on it: whoever can
     * edit it, its owner, and the people who approve or manage contracts.
     */
    boolean canSeeCosts(User actor, Contract c) {
        if (rbac.isAdmin(actor) || canApprove(actor) || rbac.hasPermission(actor, "contract.manage")) return true;
        return canEdit(actor, c) || (c.getOwner() != null && c.getOwner().getId().equals(actor.getId()));
    }

    ContractView toView(Contract c, User actor) {
        boolean costs = canSeeCosts(actor, c);
        BigDecimal total = c.getTotalValue();
        List<LineItemView> lines = c.getLineItems().stream().map(l -> lineView(l, total, costs)).toList();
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
                c.getPartnerDiscount(), c.getAcv(),
                costs ? c.getTotalCost() : null, margin, marginPct, margin == null ? null : margin.signum() < 0,
                c.getFxRateToInr(), c.getTermMonths(),
                c.getCustomerShortName(), c.getCustomerIndustry(), c.getCustomerAddress(), c.getCustomerTaxId(), c.getCustomerTaxType(),
                c.getVatPercent(), c.getBillTo(), c.getCcEmails(),
                c.getSignatoryContact() != null ? c.getSignatoryContact().getId() : null, c.getSignatoryEmail(),
                c.getSignatoryPhone(), c.getSignatoryDesignation(), c.getSignatoryAddress(),
                c.getNdaMutual(), c.getNdaConfidentialityYears(), c.getNdaGoverningLaw(), c.getNdaPurpose(),
                c.getDescription(), c.getRejectionReason(), c.getSentAt(), c.getCompletedAt(),
                lines, timeline, List.copyOf(c.getStatus().allowedNext()),
                editable, (canApprove(actor) && c.getStatus() == ContractStatus.PENDING_APPROVAL) || canDecideAsManager(actor, c), deletable,
                c.getDomain() != null ? c.getDomain().getStatus().name() : null,
                documentService.signersOf(c.getId()), documentService.forContract(c.getId()),
                canApprove(actor) && c.getStatus() == ContractStatus.APPROVED,
                c.getStatus() == ContractStatus.INTERNAL_SIGNED && canSendOrRemind(actor, c),
                c.getStatus() == ContractStatus.SENT_FOR_SIGNATURE
                        && (canSendOrRemind(actor, c) || (c.getSigningMethod() == SigningMethod.EXTERNAL && canUseExternalSigning(actor, c))),
                c.getSigningMethod(),
                c.getSigningMethod() == SigningMethod.ONLINE && canUseExternalSigning(actor, c)
                        && (c.getStatus() == ContractStatus.INTERNAL_SIGNED || c.getStatus() == ContractStatus.SENT_FOR_SIGNATURE),
                c.getSigningMethod() == SigningMethod.EXTERNAL && c.getStatus() == ContractStatus.SENT_FOR_SIGNATURE && canUseExternalSigning(actor, c),
                c.getStatus().isEditable() ? renewals.missingManagerWarning(c) : null,
                c.getStatus() == ContractStatus.PENDING_MANAGER_APPROVAL ? person(renewals.approvalManager(c)) : null,
                c.getTemplateDocId(), agreementTemplates.describe(c),
                canStopRenewal(actor, c), renewalLocked(c));
    }

    private LineItemView lineView(ContractLineItem l, BigDecimal total, boolean costs) {
        BigDecimal partnerPrice = costs && l.getListTotal() != null ? LinePricing.afterDiscount(l.getListTotal(), l.getPartnerDiscountPercent()) : null;
        BigDecimal buy = costs ? l.getBuyPrice() : null;
        BigDecimal profit = buy != null ? l.getLineTotal().subtract(buy) : null;
        BigDecimal share = total != null && total.signum() > 0 ? l.getLineTotal().multiply(HUNDRED).divide(total, 2, RoundingMode.HALF_UP) : null;
        return new LineItemView(l.getId(), l.getSkuId(), l.getSkuCode(), l.getProductName(), l.getCategoryName(), l.getFamilyName(),
                l.getQuantity(), l.getSubscriptionPlan(), l.getPaymentPlan(), l.getCreditDays(),
                l.getDomain() == null ? null : l.getDomain().getId(), l.getDomain() == null ? null : l.getDomain().getDomain(),
                l.getDomain() == null ? null : l.getDomain().getStatus().name(),
                l.getStartDate(), l.getEndDate(), l.getRenewalDate(), l.getTermMonths(), l.getUnitPrice(), l.getListTotal(),
                costs ? l.getPartnerDiscountPercent() : null, partnerPrice, costs ? l.getGoogleDiscountPercent() : null, buy,
                l.getLineTotal(), profit, profit == null ? null : LinePricing.margin(profit, l.getLineTotal()),
                LinePricing.customerDiscount(l.getListTotal(), l.getLineTotal()),
                LinePricing.acv(l.getSubscriptionPlan(), l.getLineTotal()), l.getRenewalDealId(), share,
                unitSell(l), buy != null && l.getQuantity().signum() > 0 ? buy.divide(l.getQuantity(), 2, RoundingMode.HALF_UP) : null,
                l.getSchedule(), l.getUnitPrice(), l.isRenewalEnabled());
    }

    /** The unit selling price of a line; older lines without one get what their total implies. */
    static BigDecimal unitSell(ContractLineItem l) {
        if (l.getUnitSellPrice() != null) return l.getUnitSellPrice();
        return l.getQuantity().signum() > 0 ? l.getLineTotal().divide(l.getQuantity(), 2, RoundingMode.HALF_UP) : l.getLineTotal();
    }

    /** What the tax number is: what was chosen, else GST for India and VAT elsewhere, else the profile's. */
    private static String taxType(String requested, ContractRegion region, String taxId, CompanyAccountProfile p) {
        if (blank(taxId)) return null;
        String t = blank(requested) ? "" : requested.trim().toUpperCase();
        if (t.equals("PAN") || t.equals("GST") || t.equals("VAT")) return t;
        if (region == ContractRegion.IND) return p != null && blank(p.getGstNumber()) && !blank(p.getPanNumber()) ? "PAN" : "GST";
        return "VAT";
    }

    private static final java.util.regex.Pattern EMAIL = java.util.regex.Pattern.compile("^[^\\s@,;]+@[^\\s@,;]+\\.[^\\s@,;]+$");

    /** "A@x.com; b@y.com" becomes "a@x.com,b@y.com". At most five, each a plausible address. */
    static String normalizeEmails(String raw) {
        if (blank(raw)) return null;
        List<String> out = new ArrayList<>();
        for (String part : raw.split("[,;\\s]+")) {
            String e = part.trim().toLowerCase();
            if (e.isEmpty()) continue;
            if (!EMAIL.matcher(e).matches()) throw new IllegalArgumentException("\"" + part.trim() + "\" is not a valid email address in the CC list.");
            if (!out.contains(e)) out.add(e);
        }
        if (out.size() > 5) throw new IllegalArgumentException("The CC list can have at most 5 addresses.");
        return out.isEmpty() ? null : String.join(",", out);
    }

    /** Sending a contract to the customer and nudging them: contract.send plus a hand in the contract. */
    boolean canSendOrRemind(User actor, Contract c) {
        return rbac.hasPermission(actor, "contract.send")
                && (canEdit(actor, c) || canApprove(actor) || rbac.hasPermission(actor, "contract.manage") || rbac.isAdmin(actor));
    }

    private static PersonRef person(User u) {
        return u == null ? null : new PersonRef(u.getId(), u.getDisplayName(), u.getEmail(), u.getProfilePicture());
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

package com.econz.crm.deal;

import com.econz.crm.access.RecordAccessService;
import com.econz.crm.audit.AuditLogService;
import com.econz.crm.common.exception.ForbiddenException;
import com.econz.crm.common.exception.RelationshipConflictException;
import com.econz.crm.common.exception.ResourceNotFoundException;
import com.econz.crm.company.Company;
import com.econz.crm.company.CompanyService;
import com.econz.crm.contact.Contact;
import com.econz.crm.contact.ContactRepository;
import com.econz.crm.contract.Contract;
import com.econz.crm.contract.ContractDealSync;
import com.econz.crm.contract.ContractOwnerFollower;
import com.econz.crm.contract.ContractRepository;
import com.econz.crm.contract.ContractService;
import com.econz.crm.contract.ContractStatus;
import com.econz.crm.deal.dto.DealCreateRequest;
import com.econz.crm.deal.dto.DealResponse;
import com.econz.crm.deal.dto.DealUpdateRequest;
import com.econz.crm.event.CrmEventType;
import com.econz.crm.outbox.OutboxService;
import com.econz.crm.ownership.OwnershipService;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.team.Team;
import com.econz.crm.team.TeamMemberRepository;
import com.econz.crm.team.TeamRepository;
import com.econz.crm.user.User;
import com.econz.crm.user.UserRepository;
import com.econz.crm.user.UserVisibilityConfig;
import com.econz.crm.user.UserVisibilityConfigRepository;
import com.econz.crm.user.UserVisibilityService;
import com.econz.crm.view.SavedView;
import com.econz.crm.view.SavedViewAccessService;
import com.econz.crm.view.SavedViewService;
import com.econz.crm.view.ViewFilterExecutor;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;


@Service
@RequiredArgsConstructor
public class DealService {

    private final DealRepository dealRepository;
    private final com.econz.crm.notification.NotificationService notificationService;
    private final CompanyService companyService;
    private final ContactRepository contactRepository;
    private final TeamRepository teamRepository;
    private final TeamMemberRepository teamMemberRepository;
    private final UserRepository userRepository;
    private final OutboxService outboxService;
    private final OwnershipService ownershipService;
    private final RbacService rbacService;
    private final RecordAccessService recordAccessService;
    private final UserVisibilityConfigRepository visibilityConfigRepository;
    private final UserVisibilityService visibilityService;
    private final AuditLogService auditLogService;
    private final SavedViewService savedViewService;
    private final SavedViewAccessService savedViewAccessService;
    private final ViewFilterExecutor viewFilterExecutor;
    private final ContractRepository contractRepository;
    private final ApplicationEventPublisher events;
    private final ContractService contractService;
    private final ContractOwnerFollower contractOwnerFollower;

    // ─── Create ───────────────────────────────────────────────────────────────

    @Transactional
    public DealResponse create(DealCreateRequest req, User actor) {
        Company company = companyService.findOrThrow(req.getCompanyId());
        User dealOwner = resolveOwner(req.getDealOwnerId(), actor);
        Team assignedTeam = resolveAssignedTeam(req.getAssignedTeamId(), actor);

        // Validate all contactIds belong to company
        List<Contact> contacts = resolveAndValidateContacts(req.getContactIds(), company);

        // A new deal always starts at Lead, and its amount, top line, bottom line and currency come from its contract
        // (made for it as soon as it exists), so whatever a client sends for those is not used.
        Deal deal = Deal.builder()
                .dealName(req.getDealName().trim())
                .company(company)
                .pipeline(req.getPipeline())
                .dealStage(ContractDealSync.LEAD)
                .closeDate(req.getCloseDate())
                .dealOwner(dealOwner)
                .assignedTeam(assignedTeam)
                .dealType(req.getDealType())
                .description(req.getDescription())
                .createdBy(actor)
                .build();

        for (Contact c : contacts) {
            DealContact dc = DealContact.builder()
                    .deal(deal)
                    .contact(c)
                    .id(new DealContactId(deal.getId(), c.getId()))
                    .build();
            deal.getDealContacts().add(dc);
        }

        Deal saved = dealRepository.save(deal); // cascade saves deal_contacts
        ownershipService.recordInitialOwnership("DEAL", saved.getId(), dealOwner, actor);
        // its draft contract is made right after this transaction commits
        events.publishEvent(new DealCreatedEvent(saved.getId(), actor.getId()));
        notificationService.notify(dealOwner, actor, com.econz.crm.notification.NotificationService.Draft.of(
                com.econz.crm.notification.NotificationType.NEW_DEAL, "DEAL", "New deal assigned to you",
                actor.getDisplayName() + " created deal \"" + saved.getDealName() + "\" with you as the owner.",
                saved.getId(), saved.getDealName(), com.econz.crm.notification.NotificationService.linkFor("DEAL", saved.getId())));
        DealResponse response = DealResponse.from(saved);
        outboxService.appendEvent(
                CrmEventType.DEAL_CREATED, "DEAL", response.getId(),
                actor.getId(),
                java.util.Map.of("dealName", response.getDealName(),
                        "companyId", response.getCompanyId() != null ? response.getCompanyId().toString() : ""));
        auditLogService.log(actor, "DEAL_CREATED", "DEAL", saved.getId(),
                "Deal created: " + saved.getDealName(),
                null,
                java.util.Map.of("dealName", saved.getDealName(),
                        "ownerId", dealOwner.getId().toString(),
                        "companyId", saved.getCompany().getId().toString()),
                null);
        return response;
    }

    // ─── Read ─────────────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public DealResponse getById(UUID id, User actor) {
        Deal d = findOrThrow(id);
        if (!rbacService.isAdmin(actor) && !recordAccessService.canViewDeal(actor, d)) {
            throw new ForbiddenException("You do not have access to this deal.");
        }
        DealResponse response = DealResponse.from(d, actor, recordAccessService, rbacService);
        response.setLinkedOrder(linkedOrder(d.getId()));
        return response;
    }

    /** A deal list says which deals already have an order (the contract form marks them), in one query for the page. */
    private Page<DealResponse> withOrders(Page<DealResponse> page) {
        if (page.isEmpty()) return page;
        Map<UUID, Contract> byDeal = new HashMap<>();
        for (Contract c : contractRepository.findLiveOrdersOfDeals(page.getContent().stream().map(DealResponse::getId).toList())) {
            byDeal.merge(c.getDeal().getId(), c, (a, b) -> a.getStatus() == ContractStatus.COMPLETED ? a : b);
        }
        page.getContent().forEach(r -> {
            Contract o = byDeal.get(r.getId());
            if (o != null) r.setLinkedOrder(toLinked(o));
        });
        return page;
    }

    private static DealResponse.LinkedOrder toLinked(Contract o) {
        return new DealResponse.LinkedOrder(o.getId(), o.getContractNumber(), o.getStatus().name(), o.getStatus().label(),
                o.getTotalValue(), o.getCurrency().name(),
                !o.getLineItems().isEmpty() && o.getTotalValue() != null && o.getTotalValue().signum() > 0);
    }

    /** The order the deal follows, for the deal page (its card, and which fields are locked). */
    private DealResponse.LinkedOrder linkedOrder(UUID dealId) {
        return contractRepository.findLiveOrderOfDeal(dealId).map(DealService::toLinked).orElse(null);
    }


    @Transactional(readOnly = true)
    public Page<DealResponse> getAll(String search, UUID companyId, UUID contactId,
                                     String pipeline, String dealStage, String dealType,
                                     UUID ownerId, String teamId, UUID viewId, User actor, Pageable pageable) {
        UUID teamUuid = parseTeamFilter(teamId);
        boolean filterUnassignedTeam = "unassigned".equalsIgnoreCase(teamId);

        boolean canSeeAll, canSeeOwned, canSeeCreated, canSeeShared, canSeeTeam;
        if (rbacService.isAdmin(actor)) {
            canSeeAll = true; canSeeOwned = true; canSeeCreated = true;
            canSeeShared = true; canSeeTeam = true;
        } else {
            UserVisibilityConfig cfg = visibilityConfigRepository.findByUserId(actor.getId())
                    .orElse(visibilityService.buildDefaultConfig(actor));
            canSeeAll = cfg.isCanSeeAll();
            canSeeOwned = cfg.isCanSeeOwned();
            canSeeCreated = cfg.isCanSeeCreated();
            canSeeShared = cfg.isCanSeeShared();
            canSeeTeam = cfg.isCanSeeTeam();
        }

        if (viewId == null) {
            return withOrders(dealRepository.findAllVisibilityScoped(
                    actor.getId(),
                    canSeeAll, canSeeOwned, canSeeCreated, canSeeShared, canSeeTeam,
                    blankToNull(search), companyId, contactId, blankToNull(pipeline),
                    blankToNull(dealStage), blankToNull(dealType), ownerId,
                    teamUuid, filterUnassignedTeam,
                    pageable
            ).map(d -> DealResponse.from(d, actor, recordAccessService, rbacService)));
        }

        SavedView view = savedViewService.findOrThrow(viewId);
        if (!savedViewAccessService.canReadView(actor, view)) {
            throw new ForbiddenException("You do not have access to this view.");
        }

        final boolean fCanSeeAll = canSeeAll, fCanSeeOwned = canSeeOwned,
            fCanSeeCreated = canSeeCreated, fCanSeeShared = canSeeShared, fCanSeeTeam = canSeeTeam;
        final UUID actorId = actor.getId();

        Specification<Deal> visibilitySpec = (root, query, cb) -> {
            if (fCanSeeAll) return cb.conjunction();
            var orParts = new java.util.ArrayList<jakarta.persistence.criteria.Predicate>();
            if (fCanSeeOwned)   orParts.add(cb.equal(root.get("dealOwner").get("id"), actorId));
            if (fCanSeeCreated) orParts.add(cb.equal(root.get("createdBy").get("id"), actorId));
            if (fCanSeeShared) {
                var sub = query.subquery(com.econz.crm.sharing.RecordUserShare.class);
                var rus = sub.from(com.econz.crm.sharing.RecordUserShare.class);
                sub.select(rus).where(cb.equal(rus.get("objectType"), "DEAL"),
                    cb.equal(rus.get("recordId"), root.get("id")),
                    cb.equal(rus.get("user").get("id"), actorId));
                orParts.add(cb.exists(sub));
            }
            if (fCanSeeTeam) {
                var sub = query.subquery(com.econz.crm.sharing.RecordTeamAccess.class);
                var rta = sub.from(com.econz.crm.sharing.RecordTeamAccess.class);
                var tm = sub.from(com.econz.crm.team.TeamMember.class);
                sub.select(rta).where(cb.equal(rta.get("objectType"), "DEAL"),
                    cb.equal(rta.get("recordId"), root.get("id")),
                    cb.equal(tm.get("team").get("id"), rta.get("team").get("id")),
                    cb.equal(tm.get("user").get("id"), actorId),
                    cb.isTrue(rta.get("team").get("isActive")));
                orParts.add(cb.exists(sub));
            }
            if (orParts.isEmpty()) return cb.disjunction();
            return cb.or(orParts.toArray(new jakarta.persistence.criteria.Predicate[0]));
        };

        Specification<Deal> viewSpec = viewFilterExecutor.buildSpec(view, "DEAL", actor.getId());
        Specification<Deal> urlSpec = (root, query, cb) -> {
            var preds = new java.util.ArrayList<jakarta.persistence.criteria.Predicate>();
            if (search != null && !search.isBlank())
                preds.add(cb.or(
                    cb.like(cb.lower(root.get("dealName")), "%" + search.toLowerCase() + "%"),
                    cb.like(cb.lower(root.get("company").get("companyName")), "%" + search.toLowerCase() + "%")));
            if (companyId != null)  preds.add(cb.equal(root.get("company").get("id"), companyId));
            if (pipeline != null)   preds.add(cb.equal(root.get("pipeline"), pipeline));
            if (dealStage != null)  preds.add(cb.equal(root.get("dealStage"), dealStage));
            if (dealType != null)   preds.add(cb.equal(root.get("dealType"), dealType));
            if (ownerId != null)    preds.add(cb.equal(root.get("dealOwner").get("id"), ownerId));
            if (filterUnassignedTeam) preds.add(cb.isNull(root.get("assignedTeam")));
            else if (teamUuid != null) preds.add(cb.equal(root.get("assignedTeam").get("id"), teamUuid));
            return preds.isEmpty() ? cb.conjunction()
                : cb.and(preds.toArray(new jakarta.persistence.criteria.Predicate[0]));
        };

        return withOrders(dealRepository.findAll(visibilitySpec.and(viewSpec).and(urlSpec), pageable)
            .map(d -> DealResponse.from(d, actor, recordAccessService, rbacService)));
    }

    @Transactional(readOnly = true)
    public List<DealResponse> getByCompanyId(UUID companyId) {
        return getByCompanyId(companyId, null);
    }

    @Transactional(readOnly = true)
    public List<DealResponse> getByCompanyId(UUID companyId, User actor) {
        companyService.findOrThrow(companyId);
        if (actor != null && !rbacService.hasPermission(actor, "deal.view")) return List.of();
        return dealRepository.findByCompanyId(companyId).stream()
                .map(d -> DealResponse.from(d, actor, recordAccessService, rbacService)).toList();
    }

    @Transactional(readOnly = true)
    public List<DealResponse> getByContactId(UUID contactId) {
        return getByContactId(contactId, null);
    }

    @Transactional(readOnly = true)
    public List<DealResponse> getByContactId(UUID contactId, User actor) {
        if (actor != null && !rbacService.hasPermission(actor, "deal.view")) return List.of();
        return dealRepository.findByContactId(contactId).stream()
                .map(d -> DealResponse.from(d, actor, recordAccessService, rbacService)).toList();
    }

    // ─── Update ───────────────────────────────────────────────────────────────

    @Transactional
    public DealResponse update(UUID id, DealUpdateRequest req, User actor) {
        Deal deal = findOrThrow(id);
        final String previousStage = deal.getDealStage();
        final User previousOwner = deal.getDealOwner();

        // Enforce edit access
        if (!rbacService.isAdmin(actor) && !recordAccessService.canEditDeal(actor, deal)) {
            throw new ForbiddenException("You do not have permission to edit this deal.");
        }

        // First, before anything changes: it queries the contract, and a query flushes whatever is half changed
        boolean cancelContract = guardContractControlledFields(deal, req);
        if (cancelContract) {
            // closing a deal as lost by hand, before its contract was sent, cancels the draft (which puts the deal back in
            // Negotiation for a moment: the stage set below wins)
            contractService.cancelOrderOfDeal(deal.getId(), actor, "The deal was closed as lost");
        }

        if (req.getDealName() != null) {
            if (req.getDealName().isBlank()) throw new IllegalArgumentException("Deal name cannot be blank.");
            deal.setDealName(req.getDealName().trim());
        }

        // Determine the effective company (may be changing)
        Company effectiveCompany = deal.getCompany();
        if (req.getCompanyId() != null && !req.getCompanyId().equals(deal.getCompany().getId())) {
            effectiveCompany = companyService.findOrThrow(req.getCompanyId());
        }

        // If contacts are being replaced
        if (req.getContactIds() != null) {
            if (req.getContactIds().isEmpty()) {
                throw new RelationshipConflictException("At least one contact is required.");
            }
            List<Contact> newContacts = resolveAndValidateContacts(req.getContactIds(), effectiveCompany);
            // Change only what differs: removing and re-adding a contact that stays would put two objects with the same
            // id in the session, which fails as soon as anything flushes in between.
            Set<UUID> wanted = new HashSet<>();
            for (Contact c : newContacts) wanted.add(c.getId());
            deal.getDealContacts().removeIf(dc -> !wanted.contains(dc.getContact().getId())); // orphanRemoval deletes them
            Set<UUID> kept = new HashSet<>();
            for (DealContact dc : deal.getDealContacts()) kept.add(dc.getContact().getId());
            for (Contact c : newContacts) {
                if (kept.contains(c.getId())) continue;
                deal.getDealContacts().add(DealContact.builder()
                        .deal(deal)
                        .contact(c)
                        .id(new DealContactId(deal.getId(), c.getId()))
                        .build());
            }
        } else if (req.getCompanyId() != null && !req.getCompanyId().equals(deal.getCompany().getId())) {
            // Company changed but contacts not provided — validate existing contacts still belong to new company
            Company finalEffectiveCompany = effectiveCompany;
            boolean incompatible = deal.getDealContacts().stream()
                    .anyMatch(dc -> !dc.getContact().getCompany().getId().equals(finalEffectiveCompany.getId()));
            if (incompatible) {
                throw new RelationshipConflictException(
                    "Cannot change company: existing contacts do not belong to the new company. " +
                    "Update contactIds at the same time to provide valid contacts for the new company.");
            }
        }

        if (req.getCompanyId() != null) deal.setCompany(effectiveCompany);

        // Scalar field updates
        if (req.getAmount() != null)        deal.setAmount(req.getAmount());
        if (req.getPipeline() != null)      deal.setPipeline(req.getPipeline());
        if (req.getDealStage() != null)     deal.setDealStage(req.getDealStage());
        if (req.getCloseDate() != null)     deal.setCloseDate(req.getCloseDate());
        if (req.getDealType() != null)      deal.setDealType(req.getDealType());
        if (req.getTopLine() != null)       deal.setTopLine(req.getTopLine());
        if (req.getBottomLine() != null)    deal.setBottomLine(req.getBottomLine());
        if (req.getCurrency() != null)      deal.setCurrency(req.getCurrency());
        if (req.getDescription() != null)   deal.setDescription(req.getDescription());

        // Team assignment: Sales Representatives cannot change team
        if (!rbacService.isSalesRepresentative(actor)) {
            if (Boolean.TRUE.equals(req.getUnassignTeam())) {
                deal.setAssignedTeam(null);
            } else if (req.getAssignedTeamId() != null) {
                deal.setAssignedTeam(resolveAssignedTeam(req.getAssignedTeamId(), actor));
            }
        }

        if (req.getDealOwnerId() != null) {
            User owner = userRepository.findById(req.getDealOwnerId())
                    .orElseThrow(() -> ResourceNotFoundException.of("User", "id", req.getDealOwnerId()));
            // the form sends the current owner back unchanged: only handing the deal to someone new needs them to be active
            if (deal.getDealOwner() == null || !deal.getDealOwner().getId().equals(owner.getId())) owner.requireActive();
            deal.setDealOwner(owner);
        }

        deal.setUpdatedBy(actor);

        Deal updatedDeal = dealRepository.save(deal);
        notifyDealChanges(updatedDeal, previousStage, previousOwner, actor);
        contractOwnerFollower.follow(updatedDeal); // an unfinished contract belongs to whoever owns its deal
        DealResponse response = DealResponse.from(updatedDeal);
        response.setLinkedOrder(linkedOrder(updatedDeal.getId()));
        outboxService.appendEvent(
                CrmEventType.DEAL_UPDATED, "DEAL", response.getId(),
                actor.getId(),
                java.util.Map.of("dealName", response.getDealName()));
        auditLogService.log(actor, "DEAL_UPDATED", "DEAL", id,
                "Deal updated: " + updatedDeal.getDealName(),
                null, null, null);
        return response;
    }

    // ─── Delete ───────────────────────────────────────────────────────────────

    @Transactional
    public void delete(UUID id, User actor) {
        Deal deal = findOrThrow(id);
        // a draft with no products is just placeholder paperwork and goes with its deal; anything further along must be cancelled first
        contractRepository.findLiveOrderOfDeal(id).ifPresent(order -> {
            if (!contractService.deleteIfUntouchedDraft(order, actor)) {
                throw new IllegalArgumentException("This deal has the contract " + order.getContractNumber()
                        + ". Cancel the contract first, then delete the deal.");
            }
        });
        UUID deletedId = deal.getId();
        String dealName = deal.getDealName();
        dealRepository.delete(deal);
        outboxService.appendEvent(
                CrmEventType.DEAL_DELETED, "DEAL", deletedId, null,
                java.util.Map.of("deletedId", deletedId.toString(),
                        "dealName", deal.getDealName()));
        auditLogService.log(actor, "DEAL_DELETED", "DEAL", deletedId,
                "Deal deleted: " + dealName,
                java.util.Map.of("id", deletedId.toString(), "name", dealName),
                null, null);
    }

    // ─── Helpers ──────────────────────────────────────────────────────────────

    /**
     * A deal follows its contract. While it has one:
     * <ul>
     *   <li>Negotiation, Contract Sent, Closed Won and Closed Lost are set by the contract, never by hand, with one exception:
     *       a deal can be closed as lost by hand until its contract has been sent to the customer, which cancels the draft;</li>
     *   <li>a deal sitting in one of those stages cannot be moved by hand either (cancel its contract, or close it as lost);</li>
     *   <li>a won deal keeps its stage, and the company cannot change;</li>
     *   <li>amount, top line, bottom line and currency come from the contract and cannot be edited.</li>
     * </ul>
     * A deal with no contract (it was cancelled or deleted, or the deal is older than this rule) is free to move.
     *
     * @return true when the deal is being closed as lost by hand and its unfinished contract must be cancelled first
     */
    private boolean guardContractControlledFields(Deal deal, DealUpdateRequest req) {
        Contract order = contractRepository.findLiveOrderOfDeal(deal.getId()).orElse(null);
        if (order == null) return false;
        String no = order.getContractNumber();
        boolean cancelOnLost = false;
        String next = req.getDealStage() == null ? null : req.getDealStage().trim();
        String current = deal.getDealStage() == null ? "" : deal.getDealStage().trim();
        if (next != null && !next.equalsIgnoreCase(current)) {
            if (order.getStatus() == ContractStatus.COMPLETED) {
                throw new IllegalArgumentException("This deal was won with " + no + ". Its stage follows the contract and cannot be changed.");
            }
            if (ContractDealSync.CLOSED_LOST.equalsIgnoreCase(next)) {
                if (withCustomer(order.getStatus())) {
                    throw new IllegalArgumentException("The contract " + no + " is with the customer. Cancel it first, then close the deal as lost.");
                }
                cancelOnLost = true;
            } else if (isAutomaticStage(next)) {
                throw new IllegalArgumentException(next + " is set automatically by the contract " + no + ".");
            } else if (isAutomaticStage(current)) {
                throw new IllegalArgumentException("This deal's stage follows its contract " + no
                        + " and cannot be moved by hand. Close it as lost, or cancel the contract.");
            }
        }
        if (req.getCompanyId() != null && !req.getCompanyId().equals(deal.getCompany().getId())) {
            throw new IllegalArgumentException("The company of this deal cannot change while it has the contract " + no + ".");
        }
        if (changed(req.getAmount(), deal.getAmount()) || changed(req.getTopLine(), deal.getTopLine())
                || changed(req.getBottomLine(), deal.getBottomLine())
                || (req.getCurrency() != null && !req.getCurrency().equalsIgnoreCase(String.valueOf(deal.getCurrency())))) {
            throw new IllegalArgumentException("The amount, top line, bottom line and currency of this deal come from its contract " + no
                    + ". Change them on the contract.");
        }
        return cancelOnLost;
    }

    /** The stages the contract sets. */
    private static boolean isAutomaticStage(String stage) {
        return ContractDealSync.NEGOTIATION.equalsIgnoreCase(stage) || ContractDealSync.CONTRACT_SENT.equalsIgnoreCase(stage)
                || ContractDealSync.CLOSED_WON.equalsIgnoreCase(stage) || ContractDealSync.CLOSED_LOST.equalsIgnoreCase(stage);
    }

    /** The contract has gone to the customer (or is back with comments), so it can no longer simply be dropped. */
    private static boolean withCustomer(ContractStatus s) {
        return s == ContractStatus.SENT_FOR_SIGNATURE || s == ContractStatus.CHANGES_REQUESTED || s == ContractStatus.CUSTOMER_SIGNED;
    }

    /** A value sent in the request that differs from the stored one (null in the request means "not changing"). */
    private static boolean changed(java.math.BigDecimal requested, java.math.BigDecimal current) {
        return requested != null && (current == null || requested.compareTo(current) != 0);
    }

    /** Stage moves go to the owner and the creator; a new owner is told they have the deal. */
    private void notifyDealChanges(Deal deal, String previousStage, User previousOwner, User actor) {
        String link = com.econz.crm.notification.NotificationService.linkFor("DEAL", deal.getId());
        String stage = deal.getDealStage();
        if (stage != null && !stage.equals(previousStage)) {
            boolean won = "Closed Won".equalsIgnoreCase(stage);
            boolean lost = "Closed Lost".equalsIgnoreCase(stage);
            com.econz.crm.notification.NotificationService.Draft draft = com.econz.crm.notification.NotificationService.Draft.of(
                    won ? com.econz.crm.notification.NotificationType.DEAL_WON : com.econz.crm.notification.NotificationType.DEAL_UPDATED, "DEAL",
                    won ? "Deal won" : "Deal moved to " + stage,
                    actor.getDisplayName() + " moved \"" + deal.getDealName() + "\" from "
                            + (previousStage != null ? previousStage : "no stage") + " to " + stage + ".",
                    deal.getId(), deal.getDealName(), link);
            if (won || lost) draft = draft.withPriority("HIGH");
            notificationService.notify(deal.getDealOwner(), actor, draft);
            if (deal.getCreatedBy() != null && (deal.getDealOwner() == null
                    || !deal.getCreatedBy().getId().equals(deal.getDealOwner().getId()))) {
                notificationService.notify(deal.getCreatedBy(), actor, draft);
            }
        }
        User owner = deal.getDealOwner();
        if (owner != null && (previousOwner == null || !previousOwner.getId().equals(owner.getId()))) {
            notificationService.notify(owner, actor, com.econz.crm.notification.NotificationService.Draft.of(
                    com.econz.crm.notification.NotificationType.RECORD_REASSIGNED, "DEAL", "You now own this deal",
                    actor.getDisplayName() + " made you the owner of deal \"" + deal.getDealName() + "\".",
                    deal.getId(), deal.getDealName(), link));
        }
    }

    public Deal findOrThrow(UUID id) {
        return dealRepository.findById(id)
                .orElseThrow(() -> ResourceNotFoundException.of("Deal", "id", id));
    }

    private User resolveOwner(UUID dealOwnerId, User actor) {
        if (dealOwnerId != null) {
            if (dealOwnerId.equals(actor.getId())) {
                return actor;
            }
            rbacService.requirePermission(actor, "deal.assign_owner");
            User explicitOwner = userRepository.findById(dealOwnerId)
                    .orElseThrow(() -> new ResourceNotFoundException("User not found: " + dealOwnerId));
            explicitOwner.requireActive();
            // Gap 3: SALES_MANAGER can only assign ownership to members of their managed teams
            if (rbacService.isSalesManager(actor)) {
                boolean isManagedTeamMember = teamRepository
                        .findActiveByManagerId(actor.getId(), null)
                        .stream()
                        .anyMatch(t -> teamMemberRepository.existsByTeamIdAndUserId(t.getId(), explicitOwner.getId()));
                if (!isManagedTeamMember) {
                    throw new ForbiddenException(
                            "As a Sales Manager, you can only assign ownership to members of your managed teams.");
                }
            }
            return explicitOwner;
        }

        return actor;
    }

    private List<Contact> resolveAndValidateContacts(List<UUID> contactIds, Company company) {
        return contactIds.stream().map(contactId -> {
            Contact contact = contactRepository.findById(contactId)
                    .orElseThrow(() -> ResourceNotFoundException.of("Contact", "id", contactId));
            if (!contact.getCompany().getId().equals(company.getId())) {
                throw new RelationshipConflictException(
                    "Contact " + contactId + " does not belong to company " + company.getId() +
                    ". All contacts must belong to the deal's company.");
            }
            return contact;
        }).toList();
    }

    private String blankToNull(String s) {
        return (s == null || s.isBlank()) ? null : s;
    }

    private UUID parseTeamFilter(String teamId) {
        if (teamId == null || teamId.isBlank() || "unassigned".equalsIgnoreCase(teamId)) return null;
        try { return UUID.fromString(teamId); } catch (IllegalArgumentException e) { return null; }
    }

    private Team resolveAssignedTeam(UUID teamId, User actor) {
        if (teamId == null) return null;
        // Gap 1: SALES_REPRESENTATIVE cannot assign records to any team
        if (rbacService.isSalesRepresentative(actor)) {
            throw new ForbiddenException("Sales representatives cannot assign records to teams.");
        }
        Team team = teamRepository.findById(teamId)
                .orElseThrow(() -> new ResourceNotFoundException("Team not found: " + teamId));
        if (!team.isActive()) {
            throw new RelationshipConflictException("Cannot assign an inactive team: " + team.getName());
        }
        if (rbacService.isSalesManager(actor) && !team.getManager().getId().equals(actor.getId())) {
            throw new ForbiddenException("You can only assign records to teams you manage.");
        }
        return team;
    }
}

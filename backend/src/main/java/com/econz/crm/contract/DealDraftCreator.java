package com.econz.crm.contract;

import com.econz.crm.contract.dto.ContractDtos.ContractRequest;
import com.econz.crm.contract.dto.ContractDtos.LineItemRequest;
import com.econz.crm.deal.Deal;
import com.econz.crm.deal.DealContact;
import com.econz.crm.deal.DealCreatedEvent;
import com.econz.crm.deal.DealRepository;
import com.econz.crm.notification.NotificationService;
import com.econz.crm.notification.NotificationType;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import com.econz.crm.user.UserRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * Makes the draft order for a deal that entered Negotiation, so nobody types the deal in again.
 *
 * <p>Once per deal, and only when the deal has a company and no order yet. The draft takes the deal's company, name, close
 * date (as the start date) and its only contact as the signing authority; customer details, region and currency come
 * from the company's account profile. The deal type is left for the owner to choose (PSNB or BT), because the CRM deal
 * type (new or existing business) does not decide it. A renewal deal (made when an earlier order completed) gets a
 * Renewal draft with the product line it renews copied in, at the price paid last time.</p>
 *
 * <p>Owner: the deal owner when they may own contracts, otherwise the company's account manager, otherwise whoever moved the deal. Runs after the deal is saved, in its own transaction: if the draft
 * cannot be made, the deal change still stands and the reason is logged.</p>
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class DealDraftCreator {

    private final DealRepository deals;
    private final ContractRepository contracts;
    private final ContractLineItemRepository lines;
    private final ContractDealTypeRepository dealTypes;
    private final ProductSkuRepository skus;
    private final CompanyAccountProfileRepository profiles;
    private final CompanyAccountTeamRepository accountTeam;
    private final UserRepository users;
    private final RbacService rbac;
    private final ContractService contractService;
    private final NotificationService notifications;
    private final PlatformTransactionManager txManager;
    private final com.econz.crm.access.RecordAccessService recordAccess;

    /** A deal was just created: its draft contract is made right away, whatever its stage. */
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void onDealCreated(DealCreatedEvent e) {
        TransactionTemplate tx = new TransactionTemplate(txManager);
        tx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        try {
            tx.executeWithoutResult(status -> create(e.dealId(), e.actorId(), false));
        } catch (RuntimeException ex) {
            log.warn("[DealDraftCreator] No draft contract was made for deal {}: {}", e.dealId(), ex.getMessage());
        }
    }

    /**
     * The "Create contract" button on a deal that has none (its contract was cancelled or deleted, or the deal is older than
     * this rule): makes a draft now, with the same details as the automatic one.
     */
    @org.springframework.transaction.annotation.Transactional
    public Contract createNow(UUID dealId, User actor) {
        rbac.requirePermission(actor, "contract.create");
        Deal deal = deals.findById(dealId).orElseThrow(() -> com.econz.crm.common.exception.ResourceNotFoundException.of("Deal", "id", dealId));
        if (!rbac.isAdmin(actor) && !(rbac.hasPermission(actor, "deal.view") && recordAccess.canViewDeal(actor, deal))) {
            throw new com.econz.crm.common.exception.ForbiddenException("You do not have access to this deal.");
        }
        Contract draft = create(dealId, actor.getId(), true);
        if (draft == null) throw new IllegalArgumentException("A contract could not be made for this deal.");
        return draft;
    }

    /** @param manual started by a person (the button): the "only once" marker does not apply, but a live contract still stops it */
    Contract create(UUID dealId, UUID actorId, boolean manual) {
        Deal deal = deals.findById(dealId).orElse(null);
        if (deal == null || deal.getCompany() == null) return null;
        if (!manual && deal.getContractDraftCreatedAt() != null) return null;
        LocalDateTime now = LocalDateTime.now(ZoneOffset.UTC);
        var live = contracts.findLiveOrderOfDeal(dealId);
        if (live.isPresent()) {
            if (manual) throw new IllegalArgumentException("This deal already has the contract " + live.get().getContractNumber() + ".");
            // the contract was made some other way: nothing to create
            deal.setContractDraftCreatedAt(now);
            deals.save(deal);
            return null;
        }

        User actor = actorId == null ? null : users.findById(actorId).orElse(null);
        List<ContractLineItem> renewed = lines.findByRenewalDealId(dealId);
        ContractLineItem previousLine = renewed.isEmpty() ? null : renewed.get(0);
        Contract previous = previousLine == null ? null : previousLine.getContract();

        User owner = ownerFor(deal, actor);
        if (owner == null) {
            log.warn("[DealDraftCreator] Deal {} was created but nobody who can own contracts was found; no draft made", dealId);
            if (manual) throw new IllegalArgumentException("Nobody who can own contracts was found for this deal: set an account manager on the company first.");
            return null;
        }

        UUID companyId = deal.getCompany().getId();
        CompanyAccountProfile profile = profiles.findById(companyId).orElse(null);
        ContractCurrency currency;
        ContractRegion region;
        if (previous != null) {
            currency = previous.getCurrency();
            region = previous.getRegion();
        } else {
            currency = profile != null && profile.getDefaultCurrency() != null ? profile.getDefaultCurrency() : currencyOf(deal.getCurrency());
            region = profile != null && profile.getRegion() != null ? profile.getRegion() : regionFor(currency);
        }

        // The products being renewed: every line of the renewal deal, copied with the same plan and quantity. A line is left
        // out (and the owner told) when its domain was marked lost since, or its product is no longer sold in this currency
        // and plan, because then its price cannot be worked out.
        List<LineItemRequest> items = new ArrayList<>();
        StringBuilder productNote = new StringBuilder();
        List<String> copied = new ArrayList<>();
        for (ContractLineItem line : renewed) {
            String label = line.getProductName() + (line.getDomain() != null ? " (" + line.getDomain().getDomain() + ")" : "");
            if (line.getDomain() != null && line.getDomain().getStatus() == CompanyDomain.Status.LOST) {
                productNote.append(" ").append(label).append(" was left out: its domain is marked lost.");
                continue;
            }
            ProductSku sku = skus.findById(line.getSkuId()).orElse(null);
            if (sku != null && sku.isActive() && sku.priceFor(currency, line.getSubscriptionPlan()) != null) {
                items.add(new LineItemRequest(line.getSkuId(), line.getQuantity(), line.getSubscriptionPlan(),
                        line.getPaymentPlan(), line.getCreditDays(),
                        line.getDomain() != null ? line.getDomain().getId() : null,
                        line.getRenewalDate(), null, null, line.getGoogleDiscountPercent(), line.getUnitSellPrice(), true));
                copied.add(label);
            } else {
                productNote.append(" ").append(label).append(" could not be copied (no longer sold in ").append(currency)
                        .append(" on that plan); add the product.");
            }
        }
        if (!copied.isEmpty()) productNote.insert(0, " Copied from " + previous.getContractNumber() + ": " + String.join(", ", copied) + ".");

        String renewalType = previous != null && dealTypes.findById("RENEWAL").filter(ContractDealType::isActive).isPresent() ? "RENEWAL" : null;
        UUID signatory = previous != null && previous.getSignatoryContact() != null ? previous.getSignatoryContact().getId() : onlyContactOf(deal);
        LocalDate start = renewed.stream().map(ContractLineItem::getRenewalDate).filter(java.util.Objects::nonNull)
                .min(LocalDate::compareTo).orElse(deal.getCloseDate());
        String title = deal.getDealName().length() > 255 ? deal.getDealName().substring(0, 255) : deal.getDealName();

        ContractRequest req = new ContractRequest(
                ContractKind.ORDER, title, companyId, dealId, region, renewalType, currency,
                start, null, null,
                previous != null ? previous.getCustomerName() : null,
                previous != null ? previous.getCustomerIndustry() : null,
                previous != null ? previous.getCustomerAddress() : null,
                previous != null ? previous.getCustomerTaxId() : null,
                previous != null ? previous.getVatPercent() : null,
                signatory,
                previous != null ? previous.getSignatoryName() : null,
                previous != null ? previous.getSignatoryEmail() : null,
                previous != null ? previous.getSignatoryPhone() : null,
                previous != null ? previous.getSignatoryDesignation() : null,
                previous != null ? previous.getSignatoryAddress() : null,
                null, null, null, null,
                null,
                previous != null ? previous.getCustomerShortName() : null,
                previous != null ? previous.getCustomerTaxType() : null,
                previous != null ? previous.getBillTo() : null,
                previous != null ? previous.getCcEmails() : null,
                items, null);

        Contract draft = contractService.createDraftForDeal(req, owner, actor,
                "From the deal \"" + deal.getDealName() + "\"." + productNote);
        deal.setContractDraftCreatedAt(now);
        deals.save(deal);

        String todo = previous != null
                ? "Check the renewal" + (items.isEmpty() ? ", add the products" : (items.size() == 1 ? " product and its price" : " products and their prices")) + ", then submit it."
                : "Choose the deal type (PSNB or BT), add the products, then submit it.";
        notifications.notify(owner, actor, NotificationService.Draft.of(NotificationType.CONTRACT_UPDATED, "CONTRACT",
                "Draft contract created for your deal",
                draft.getContractNumber() + " was created for \"" + deal.getDealName() + "\". " + todo,
                draft.getId(), draft.getContractNumber(), NotificationService.linkFor("CONTRACT", draft.getId())));
        log.info("[DealDraftCreator] Draft {} created for deal {} (owner {})", draft.getContractNumber(), dealId, owner.getEmail());
        return draft;
    }

    /** The deal owner, else the company's account manager, else whoever moved the deal. */
    private User ownerFor(Deal deal, User actor) {
        if (rbac.canOwnContracts(deal.getDealOwner())) return deal.getDealOwner();
        for (CompanyAccountTeamMember m : accountTeam.findByCompanyId(deal.getCompany().getId())) {
            if (m.getRole() == AccountTeamRole.ACCOUNT_MANAGER && rbac.canOwnContracts(m.getUser())) return m.getUser();
        }
        return rbac.canOwnContracts(actor) ? actor : null;
    }

    /** The signing authority when the deal has exactly one contact of its own company. */
    private static UUID onlyContactOf(Deal deal) {
        List<DealContact> dc = deal.getDealContacts();
        if (dc == null || dc.size() != 1 || dc.get(0).getContact() == null) return null;
        var contact = dc.get(0).getContact();
        if (contact.getCompany() == null || !contact.getCompany().getId().equals(deal.getCompany().getId())) return null;
        return contact.getId();
    }

    static ContractCurrency currencyOf(String code) {
        if (code == null) return ContractCurrency.INR;
        try {
            return ContractCurrency.valueOf(code.trim().toUpperCase());
        } catch (IllegalArgumentException e) {
            return ContractCurrency.INR;
        }
    }

    static ContractRegion regionFor(ContractCurrency currency) {
        return switch (currency) {
            case USD -> ContractRegion.US;
            case AED -> ContractRegion.UAE;
            case GBP -> ContractRegion.UK;
            default -> ContractRegion.IND;
        };
    }
}

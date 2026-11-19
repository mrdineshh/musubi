package com.econz.crm.contract;

import com.econz.crm.audit.AuditLogService;
import com.econz.crm.deal.Deal;
import com.econz.crm.deal.DealContact;
import com.econz.crm.deal.DealContactId;
import com.econz.crm.deal.DealRepository;
import com.econz.crm.event.CrmEventType;
import com.econz.crm.outbox.OutboxService;
import com.econz.crm.ownership.OwnershipService;
import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.Map;

/**
 * Every order has a deal, so the pipeline and the amounts always say what the order says. An order made on the Contracts page
 * without choosing a deal gets one here: named like the order, for the same company, owned by the order's owner, at
 * Lead (it moves to Negotiation when the contract is submitted), with the signing authority as its contact. Its amount stays empty until the order
 * has products and then follows the order ({@link ContractDealSync}).
 *
 * <p>The deal is made by the system on the user's behalf, so it does not need the deal-create permission. It is marked so
 * that no second draft order is made when it is at Negotiation.</p>
 */
@Component
@RequiredArgsConstructor
public class OrderDealCreator {

    public static final String NEW_BUSINESS = "New Business";
    public static final String EXISTING_BUSINESS = "Existing Business";
    private static final String SALES_PIPELINE = "Sales Pipeline";
    private static final String RENEWALS_PIPELINE = "Renewals";

    private final DealRepository deals;
    private final OwnershipService ownership;
    private final OutboxService outbox;
    private final AuditLogService audit;

    /**
     * Makes the order's deal when it has none, and puts the signing authority on the deal's contacts.
     *
     * @param businessType New Business or Existing Business as the user chose it; a renewal order is always Existing
     *                     Business, and anything else (or nothing) is New Business
     * @return the order's deal (new or existing); null for an NDA
     */
    public Deal ensureDeal(Contract c, String businessType, User actor) {
        return ensureDeal(c, businessType, null, null, actor);
    }

    /** As above, with the deal name and expected close date the user typed (empty: the contract's title and start date). */
    public Deal ensureDeal(Contract c, String businessType, String dealName, LocalDate closeDate, User actor) {
        if (c.getKind() != ContractKind.ORDER) return null;
        Deal deal = c.getDeal();
        if (deal == null) {
            deal = create(c, businessType, dealName, closeDate, actor);
            c.setDeal(deal);
        }
        addSignatory(deal, c);
        return deal;
    }

    private Deal create(Contract c, String businessType, String dealName, LocalDate closeDate, User actor) {
        boolean renewal = "RENEWAL".equalsIgnoreCase(c.getDealType());
        String type = renewal || EXISTING_BUSINESS.equalsIgnoreCase(businessType) ? EXISTING_BUSINESS : NEW_BUSINESS;
        User owner = c.getOwner() != null ? c.getOwner() : actor;
        Deal deal = Deal.builder()
                .dealName(dealName != null && !dealName.isBlank() ? dealName.trim() : c.getTitle())
                .company(c.getCompany())
                .pipeline(renewal ? RENEWALS_PIPELINE : SALES_PIPELINE)
                .dealStage(ContractDealSync.LEAD)
                .closeDate(closeDate != null ? closeDate : c.getStartDate() != null ? c.getStartDate() : LocalDate.now(ZoneOffset.UTC))
                .dealOwner(owner)
                .dealType(type)
                .currency(c.getCurrency().name())
                .description("Created automatically with the order " + c.getContractNumber() + ". Its stage and amounts follow the order.")
                .createdBy(actor != null ? actor : owner)
                .contractDraftCreatedAt(LocalDateTime.now(ZoneOffset.UTC))
                .build();
        Deal saved = deals.save(deal);
        ownership.recordInitialOwnership("DEAL", saved.getId(), owner, actor != null ? actor : owner);
        outbox.appendEvent(CrmEventType.DEAL_CREATED, "DEAL", saved.getId(), actor != null ? actor.getId() : null,
                Map.of("dealName", saved.getDealName(), "companyId", c.getCompany().getId().toString()));
        audit.log(actor, "DEAL_CREATED", "DEAL", saved.getId(),
                "Deal created automatically with the order " + c.getContractNumber() + ": " + saved.getDealName(), null,
                Map.of("contract", String.valueOf(c.getContractNumber()), "dealType", type), null);
        return saved;
    }

    /** The signing authority is a contact of the deal (a deal needs one); added once it is known, never duplicated. */
    private void addSignatory(Deal deal, Contract c) {
        var contact = c.getSignatoryContact();
        if (contact == null || deal.getCompany() == null || contact.getCompany() == null
                || !contact.getCompany().getId().equals(deal.getCompany().getId())) {
            return;
        }
        boolean present = deal.getDealContacts().stream().anyMatch(dc -> dc.getContact().getId().equals(contact.getId()));
        if (present) return;
        deal.getDealContacts().add(DealContact.builder().deal(deal).contact(contact)
                .id(new DealContactId(deal.getId(), contact.getId())).build());
        deals.save(deal);
    }
}

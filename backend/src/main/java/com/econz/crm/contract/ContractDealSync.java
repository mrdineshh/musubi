package com.econz.crm.contract;

import com.econz.crm.audit.AuditLogService;
import com.econz.crm.deal.Deal;
import com.econz.crm.deal.DealRepository;
import com.econz.crm.notification.NotificationService;
import com.econz.crm.notification.NotificationType;
import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.Map;
import java.util.Objects;

/**
 * An order keeps its deal in step (NDAs never touch a deal):
 * <ul>
 *   <li><b>Stage</b>: sent to the customer -> Contract Sent; customer asks for changes -> Negotiation; signed -> Closed Won
 *       (close date = the day it completed); declined by the customer -> Closed Lost, back to Negotiation when it is reopened;
 *       cancelled -> Negotiation. Internal approval steps and internal rejection leave the stage alone.</li>
 *   <li><b>Amounts</b>: once the order has products, the deal's amount and top line are the order's total value, its
 *       bottom line the total value less the cost, and its currency the order's currency.</li>
 * </ul>
 * The changes are made as the system on behalf of whoever moved the order (who may not be allowed to edit the deal). They
 * are written to the audit log and the deal owner is told; the deal page updates live through the record change feed.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class ContractDealSync {

    public static final String LEAD = "Lead";
    public static final String NEGOTIATION = "Negotiation";
    public static final String CONTRACT_SENT = "Contract Sent";
    public static final String CLOSED_WON = "Closed Won";
    public static final String CLOSED_LOST = "Closed Lost";

    private final DealRepository deals;
    private final AuditLogService audit;
    private final NotificationService notifications;

    /** The deal's amounts follow the order. Called after an order is saved. */
    public void syncAmounts(Contract c, User actor) {
        Deal deal = dealOf(c);
        if (deal == null || c.getStatus() == ContractStatus.CANCELLED) return;
        BigDecimal value = c.getTotalValue();
        // an order without products yet must not wipe the deal's own estimate
        if (c.getLineItems().isEmpty() || value == null || value.signum() <= 0) return;
        BigDecimal profit = value.subtract(c.getTotalCost() == null ? BigDecimal.ZERO : c.getTotalCost());
        String currency = c.getCurrency().name();
        if (same(deal.getAmount(), value) && same(deal.getTopLine(), value) && same(deal.getBottomLine(), profit)
                && currency.equals(deal.getCurrency())) {
            return;
        }
        deal.setAmount(value);
        deal.setTopLine(value);
        deal.setBottomLine(profit);
        deal.setCurrency(currency);
        if (actor != null) deal.setUpdatedBy(actor);
        deals.save(deal);
        audit.log(actor, "DEAL_UPDATED", "DEAL", deal.getId(),
                "Deal amount set from " + c.getContractNumber() + ": " + currency + " " + value.toPlainString(), null,
                Map.of("contract", c.getContractNumber(), "amount", value.toPlainString(), "currency", currency), null);
    }

    /**
     * Moves the deal's stage after the order's status changed.
     *
     * @return a line for the contract's timeline when the deal was moved, otherwise null
     */
    public String onStatusChange(Contract c, ContractStatus from, ContractStatus to, User actor) {
        Deal deal = dealOf(c);
        if (deal == null || from == to) return null;
        String target = switch (to) {
            case SENT_FOR_SIGNATURE -> CONTRACT_SENT;
            case CHANGES_REQUESTED, CANCELLED -> NEGOTIATION;
            case COMPLETED -> CLOSED_WON;
            // REJECTED after it was sent is the customer declining; an internal rejection leaves the deal where it is
            case REJECTED -> from == ContractStatus.SENT_FOR_SIGNATURE ? CLOSED_LOST : null;
            // a declined order reopened for changes is back in negotiation
            case DRAFT -> from == ContractStatus.REJECTED && CLOSED_LOST.equalsIgnoreCase(deal.getDealStage()) ? NEGOTIATION : null;
            // the first time the contract goes for approval the deal is in negotiation
            case PENDING_MANAGER_APPROVAL, PENDING_APPROVAL -> from == ContractStatus.DRAFT ? NEGOTIATION : null;
            default -> null;
        };
        if (target == null) return null;
        // a won deal is never pulled back
        if (NEGOTIATION.equals(target) && CLOSED_WON.equalsIgnoreCase(deal.getDealStage())) return null;
        // a cancelled order stops driving a deal that another order has already won
        if (to == ContractStatus.CANCELLED && CLOSED_WON.equalsIgnoreCase(deal.getDealStage())) return null;
        if (target.equalsIgnoreCase(deal.getDealStage())) return null;

        String previous = deal.getDealStage();
        deal.setDealStage(target);
        if (to == ContractStatus.COMPLETED) deal.setCloseDate(LocalDate.now(ZoneOffset.UTC));
        if (actor != null) deal.setUpdatedBy(actor);
        deals.save(deal);

        String why = c.getContractNumber() + " " + to.label().toLowerCase();
        audit.log(actor, "DEAL_STAGE_CHANGED", "DEAL", deal.getId(),
                "Stage set by " + c.getContractNumber() + ": " + (previous == null ? "no stage" : previous) + " -> " + target, null,
                Map.of("contract", c.getContractNumber(), "from", Objects.toString(previous, ""), "to", target), null);
        boolean won = CLOSED_WON.equals(target);
        boolean lost = CLOSED_LOST.equals(target);
        NotificationService.Draft draft = NotificationService.Draft.of(
                won ? NotificationType.DEAL_WON : NotificationType.DEAL_UPDATED, "DEAL",
                won ? "Deal won" : "Deal moved to " + target,
                "\"" + deal.getDealName() + "\" moved to " + target + " because " + why + ".",
                deal.getId(), deal.getDealName(), NotificationService.linkFor("DEAL", deal.getId()));
        if (won || lost) draft = draft.withPriority("HIGH");
        try {
            notifications.notify(deal.getDealOwner(), actor, draft);
        } catch (RuntimeException e) {
            log.warn("[ContractDealSync] Could not notify the owner of deal {}: {}", deal.getId(), e.getMessage());
        }
        return "Deal \"" + deal.getDealName() + "\" moved to " + target;
    }

    private static Deal dealOf(Contract c) {
        return c.getKind() == ContractKind.ORDER ? c.getDeal() : null;
    }

    private static boolean same(BigDecimal a, BigDecimal b) {
        return a == null ? b == null : b != null && a.compareTo(b) == 0;
    }
}

package com.econz.crm.contract;

import com.econz.crm.deal.Deal;
import com.econz.crm.deal.DealRepository;
import com.econz.crm.notification.NotificationService;
import com.econz.crm.notification.NotificationType;
import com.econz.crm.ownership.OwnershipService;
import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;

/**
 * Keeps the account manager's approval step moving.
 * <ul>
 *   <li>A contract waiting for its manager gets a reminder to that person after 2 days, and after 4 days its owner and RevOps
 *       are told (once each).</li>
 *   <li>If the team changes while a contract waits, the approval follows: the new manager is told; if nobody is left (removed,
 *       deactivated), the contract goes on to RevOps.</li>
 *   <li>When a company's renewal manager changes, its open renewal Deals that belonged to the previous one move to the new one.</li>
 * </ul>
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class ContractManagerFollowUp {

    static final Duration REMIND_AFTER = Duration.ofDays(2);
    static final Duration ESCALATE_AFTER = Duration.ofDays(4);

    private final ContractRepository contracts;
    private final ContractService contractService;
    private final ContractRenewalService renewals;
    private final ContractLineItemRepository lines;
    private final DealRepository deals;
    private final OwnershipService ownership;
    private final NotificationService notifications;

    /** The scheduled job: reminders, escalations and a look at who each waiting contract is waiting for. */
    @Transactional
    public int run() {
        return run(LocalDateTime.now(ZoneOffset.UTC));
    }

    @Transactional
    int run(LocalDateTime now) {
        int acted = 0;
        for (Contract c : contracts.findByStatusOrderByUpdatedAtAsc(ContractStatus.PENDING_MANAGER_APPROVAL)) {
            try {
                if (settle(c, null, now)) { acted++; continue; }
                acted += nudge(c, now);
            } catch (Exception e) {
                log.warn("[Contracts] Manager follow-up for {} failed: {}", c.getContractNumber(), e.getMessage());
            }
        }
        return acted;
    }

    private int nudge(Contract c, LocalDateTime now) {
        LocalDateTime since = c.getManagerWaitSince() != null ? c.getManagerWaitSince() : c.getUpdatedAt();
        if (since == null) return 0;
        int n = 0;
        User manager = renewals.approvalManager(c);
        if (c.getManagerRemindedAt() == null && !since.plus(REMIND_AFTER).isAfter(now) && manager != null) {
            notifications.notify(manager, null, draft("Contract still waiting for you",
                    c.getContractNumber() + " (" + c.getCustomerName() + ") has been waiting for your approval for 2 days.", c));
            c.setManagerRemindedAt(now);
            contractService.event(c, "MANAGER_REMINDED", c.getStatus(), c.getStatus(), null, "System",
                    "Reminder sent to " + manager.getDisplayName() + ": waiting for their approval for 2 days");
            n++;
        }
        if (c.getManagerEscalatedAt() == null && !since.plus(ESCALATE_AFTER).isAfter(now)) {
            String who = manager != null ? manager.getDisplayName() : "the manager";
            String text = c.getContractNumber() + " (" + c.getCustomerName() + ") has been waiting for " + who + " for 4 days.";
            if (c.getOwner() != null) notifications.notify(c.getOwner(), null, draft("Contract is stuck with the manager", text, c));
            contractService.notifyApprovers(c, null, "Contract stuck with the manager", text);
            c.setManagerEscalatedAt(now);
            contractService.event(c, "MANAGER_ESCALATED", c.getStatus(), c.getStatus(), null, "System",
                    "Waiting for " + who + " for 4 days: the owner and RevOps were told. Admins can approve in their place.");
            n++;
        }
        if (n > 0) contracts.save(c);
        return n;
    }

    /**
     * Makes sure a waiting contract is waiting for the right person. True when it moved on (nobody left to approve).
     * The actor is the person who changed the team, or null when the job found it.
     */
    private boolean settle(Contract c, User actor, LocalDateTime now) {
        User manager = renewals.approvalManager(c);
        if (manager == null) {
            c.setManagerApproverId(null);
            contractService.changeStatus(c, ContractStatus.PENDING_APPROVAL, actor, actor == null ? "System" : actor.getDisplayName(),
                    "There is no active manager left to approve it, so it went on to RevOps");
            contractService.notifyApprovers(c, actor);
            contractService.notifyOwner(c, actor, "Contract moved on", c.getContractNumber() + " had no manager left to approve it and is now with RevOps.");
            contracts.save(c);
            return true;
        }
        if (!manager.getId().equals(c.getManagerApproverId())) {
            c.setManagerApproverId(manager.getId());
            c.setManagerWaitSince(now);
            c.setManagerRemindedAt(null);
            c.setManagerEscalatedAt(null);
            contractService.event(c, "MANAGER_CHANGED", c.getStatus(), c.getStatus(), actor, actor == null ? "System" : actor.getDisplayName(),
                    "Now waiting for " + manager.getDisplayName() + " as the company's manager");
            notifications.notify(manager, actor, draft("Contract waiting for your approval",
                    c.getContractNumber() + " (" + c.getCustomerName() + ") is waiting for your approval as the company's manager.", c));
            contracts.save(c);
        }
        return false;
    }

    /**
     * Called when a company's account team was saved. {@code previousRenewalOwner} is who looked after its renewals before
     * (the renewal manager, else the account manager).
     */
    @Transactional
    public void teamChanged(UUID companyId, User previousRenewalOwner, User actor) {
        LocalDateTime now = LocalDateTime.now(ZoneOffset.UTC);
        for (Contract c : contracts.findByCompanyIdOrderByCreatedAtDesc(companyId)) {
            if (c.getStatus() == ContractStatus.PENDING_MANAGER_APPROVAL) settle(c, actor, now);
        }
        User now_ = renewals.renewalOwnerOf(companyId);
        if (now_ == null || previousRenewalOwner == null || previousRenewalOwner.getId().equals(now_.getId())) return;
        List<UUID> ids = lines.findRenewalDealIdsOfCompany(companyId);
        if (ids.isEmpty()) return;
        int moved = 0;
        for (Deal d : deals.findAllById(ids)) {
            boolean open = !"Closed Won".equalsIgnoreCase(d.getDealStage()) && !"Closed Lost".equalsIgnoreCase(d.getDealStage());
            boolean wasTheirs = d.getDealOwner() != null && d.getDealOwner().getId().equals(previousRenewalOwner.getId());
            if (open && wasTheirs) {
                ownership.reassignDealToManager(d, now_, actor, "The company's renewal manager changed");
                moved++;
            }
        }
        if (moved > 0) log.info("[Contracts] {} renewal deal(s) of company {} moved to {}", moved, companyId, now_.getEmail());
    }

    private static NotificationService.Draft draft(String title, String message, Contract c) {
        return NotificationService.Draft.of(NotificationType.CONTRACT_SUBMITTED, "CONTRACT", title, message,
                c.getId(), c.getContractNumber(), NotificationService.linkFor("CONTRACT", c.getId()));
    }
}

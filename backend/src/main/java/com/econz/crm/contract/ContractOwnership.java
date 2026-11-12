package com.econz.crm.contract;

import com.econz.crm.common.exception.ResourceNotFoundException;
import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.Collection;
import java.util.List;
import java.util.UUID;

/**
 * What the ownership service (com.econz.crm.ownership) needs from contracts. It lives here, and uses only repositories, so
 * ownership can reach contracts without depending on ContractService: that depends on the renewal service, which already
 * depends on ownership.
 *
 * <p>Handing a contract on changes who it belongs to, who gets its notifications, and who sees it under "owned". A contract that
 * is already out for signature was emailed from someone's Gmail, and the signing codes and reminders go out the same way; that
 * is moved to the new owner when the old one can no longer send, so nothing keeps going out from a person who has left.
 */
@Component
@RequiredArgsConstructor
public class ContractOwnership {

    private final ContractRepository contracts;
    private final ContractEventRepository events;

    public Contract require(UUID id) {
        return contracts.findById(id).orElseThrow(() -> new ResourceNotFoundException("Contract not found: " + id));
    }

    public List<Contract> find(Collection<UUID> ids) {
        return contracts.findAllById(ids);
    }

    public List<Contract> ownedBy(UUID userId) {
        return contracts.findByOwnerId(userId);
    }

    public long countOwnedBy(UUID userId) {
        return contracts.countByOwnerId(userId);
    }

    /** "ORD-IN-2026-0004 Acme: Workspace Business Plus", for summaries. */
    public String label(Contract c) {
        return c.getContractNumber() + " " + c.getTitle();
    }

    /**
     * Gives the contract to {@code to} and notes it on the contract's timeline.
     *
     * @param handOverSender when the contract is out for signature and was sent by {@code from}, switch the sender to {@code to}
     */
    public void reassign(Contract c, User from, User to, User actor, String reason, boolean handOverSender) {
        c.setOwner(to);
        if (actor != null) c.setUpdatedBy(actor);
        boolean senderMoved = false;
        if (handOverSender && c.getStatus() == ContractStatus.SENT_FOR_SIGNATURE && c.getSigningSender() != null
                && from != null && c.getSigningSender().getId().equals(from.getId())) {
            c.setSigningSender(to);
            senderMoved = true;
        }
        contracts.save(c);

        StringBuilder detail = new StringBuilder("Owner changed")
                .append(from != null ? " from " + from.getDisplayName() : "")
                .append(" to ").append(to.getDisplayName());
        if (reason != null && !reason.isBlank()) {
            String why = reason.trim();   // free text, and the timeline column holds 1000 characters
            detail.append(" (").append(why.length() > 300 ? why.substring(0, 300) + "…" : why).append(")");
        }
        if (senderMoved) detail.append(". Signing emails and reminders now go out from ").append(to.getDisplayName()).append(".");

        ContractEvent e = new ContractEvent();
        e.setContractId(c.getId());
        e.setEventType("OWNER_CHANGED");
        e.setFromStatus(c.getStatus());
        e.setToStatus(c.getStatus());
        e.setActorId(actor != null ? actor.getId() : null);
        e.setActorName(actor != null ? actor.getDisplayName() : null);
        e.setDetail(detail.toString());
        events.save(e);
    }
}

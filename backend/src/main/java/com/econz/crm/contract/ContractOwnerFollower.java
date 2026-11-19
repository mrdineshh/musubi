package com.econz.crm.contract;

import com.econz.crm.deal.Deal;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/**
 * A contract that is not finished belongs to whoever owns its deal: when a deal is reassigned, its unfinished contract moves
 * with it (if the new owner may own contracts). A completed or cancelled contract keeps the owner it had.
 */
@Component
@RequiredArgsConstructor
public class ContractOwnerFollower {

    private final ContractRepository contracts;
    private final RbacService rbac;

    public void follow(Deal deal) {
        if (deal == null || deal.getId() == null || deal.getDealOwner() == null) return;
        User owner = deal.getDealOwner();
        if (!rbac.canOwnContracts(owner)) return;
        for (Contract c : contracts.findLiveOrdersOfDeal(deal.getId())) {
            if (c.getStatus() == ContractStatus.COMPLETED) continue;
            if (c.getOwner() != null && c.getOwner().getId().equals(owner.getId())) continue;
            c.setOwner(owner);
            contracts.save(c);
        }
    }
}

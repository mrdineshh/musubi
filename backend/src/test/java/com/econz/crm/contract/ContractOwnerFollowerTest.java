package com.econz.crm.contract;

import com.econz.crm.company.Company;
import com.econz.crm.deal.Deal;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/** An unfinished contract belongs to whoever owns its deal. */
class ContractOwnerFollowerTest {

    private ContractRepository contracts;
    private RbacService rbac;
    private ContractOwnerFollower follower;
    private final User oldOwner = person("Old");
    private final User newOwner = person("New");
    private final User marketer = person("Marketer");
    private final Company company = Company.builder().id(UUID.randomUUID()).companyName("Acme").build();
    private Deal deal;

    private static User person(String n) {
        return User.builder().id(UUID.randomUUID()).name(n).email(n.toLowerCase() + "@econz.net").build();
    }

    private Contract contract(ContractStatus status) {
        Contract c = new Contract();
        c.setId(UUID.randomUUID());
        c.setStatus(status);
        c.setOwner(oldOwner);
        return c;
    }

    @BeforeEach
    void setUp() {
        contracts = mock(ContractRepository.class);
        rbac = mock(RbacService.class);
        follower = new ContractOwnerFollower(contracts, rbac);
        when(rbac.canOwnContracts(newOwner)).thenReturn(true);
        when(rbac.canOwnContracts(marketer)).thenReturn(false);
        deal = Deal.builder().id(UUID.randomUUID()).dealName("D").company(company).dealOwner(newOwner).build();
    }

    @Test
    void anUnfinishedContractMovesToTheNewDealOwner() {
        Contract draft = contract(ContractStatus.DRAFT);
        Contract sent = contract(ContractStatus.SENT_FOR_SIGNATURE);
        when(contracts.findLiveOrdersOfDeal(deal.getId())).thenReturn(List.of(draft, sent));
        follower.follow(deal);
        assertEquals(newOwner, draft.getOwner());
        assertEquals(newOwner, sent.getOwner());
    }

    @Test
    void aCompletedContractKeepsItsOwner() {
        Contract done = contract(ContractStatus.COMPLETED);
        when(contracts.findLiveOrdersOfDeal(deal.getId())).thenReturn(List.of(done));
        follower.follow(deal);
        assertEquals(oldOwner, done.getOwner());
        verify(contracts, never()).save(any());
    }

    @Test
    void aNewDealOwnerWhoCannotOwnContractsLeavesTheContractAlone() {
        deal.setDealOwner(marketer);
        Contract draft = contract(ContractStatus.DRAFT);
        when(contracts.findLiveOrdersOfDeal(deal.getId())).thenReturn(List.of(draft));
        follower.follow(deal);
        assertEquals(oldOwner, draft.getOwner());
    }
}

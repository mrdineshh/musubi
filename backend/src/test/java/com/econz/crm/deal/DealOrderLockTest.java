package com.econz.crm.deal;

import com.econz.crm.access.RecordAccessService;
import com.econz.crm.audit.AuditLogService;
import com.econz.crm.company.Company;
import com.econz.crm.company.CompanyService;
import com.econz.crm.contact.ContactRepository;
import com.econz.crm.contract.Contract;
import com.econz.crm.contract.ContractCurrency;
import com.econz.crm.contract.ContractLineItem;
import com.econz.crm.contract.ContractRepository;
import com.econz.crm.contract.ContractStatus;
import com.econz.crm.deal.dto.DealUpdateRequest;
import com.econz.crm.notification.NotificationService;
import com.econz.crm.outbox.OutboxService;
import com.econz.crm.ownership.OwnershipService;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.team.TeamMemberRepository;
import com.econz.crm.team.TeamRepository;
import com.econz.crm.user.User;
import com.econz.crm.user.UserRepository;
import com.econz.crm.user.UserVisibilityConfigRepository;
import com.econz.crm.user.UserVisibilityService;
import com.econz.crm.view.SavedViewAccessService;
import com.econz.crm.view.SavedViewService;
import com.econz.crm.view.ViewFilterExecutor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.context.ApplicationEventPublisher;

import java.math.BigDecimal;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/** A deal with an order follows it: the stage and amounts the order controls cannot be set by hand. */
class DealOrderLockTest {

    private DealRepository deals;
    private ContactRepository contactRepo;
    private ContractRepository contracts;
    private ApplicationEventPublisher events;
    private DealService service;
    private final User admin = User.builder().id(UUID.randomUUID()).name("Admin").email("a@econz.net").build();
    private final Company company = Company.builder().id(UUID.randomUUID()).companyName("Acme").build();
    private Deal deal;
    private Contract order;

    @BeforeEach
    void setUp() {
        deals = mock(DealRepository.class);
        contracts = mock(ContractRepository.class);
        events = mock(ApplicationEventPublisher.class);
        RbacService rbac = mock(RbacService.class);
        when(rbac.isAdmin(any())).thenReturn(true);
        contactRepo = mock(ContactRepository.class);
        service = new DealService(deals, mock(NotificationService.class), mock(CompanyService.class), contactRepo,
                mock(TeamRepository.class), mock(TeamMemberRepository.class), mock(UserRepository.class), mock(OutboxService.class),
                mock(OwnershipService.class), rbac, mock(RecordAccessService.class), mock(UserVisibilityConfigRepository.class),
                mock(UserVisibilityService.class), mock(AuditLogService.class), mock(SavedViewService.class),
                mock(SavedViewAccessService.class), mock(ViewFilterExecutor.class), contracts, events);

        deal = Deal.builder().id(UUID.randomUUID()).dealName("Acme rollout").company(company).dealStage("Negotiation")
                .amount(new BigDecimal("2300.00")).topLine(new BigDecimal("2300.00")).bottomLine(new BigDecimal("500.00"))
                .currency("INR").dealOwner(admin).build();
        when(deals.findById(deal.getId())).thenReturn(Optional.of(deal));
        when(deals.save(any(Deal.class))).thenAnswer(i -> i.getArgument(0));

        order = new Contract();
        order.setId(UUID.randomUUID());
        order.setContractNumber("ORD-IN-2026-0012");
        order.setStatus(ContractStatus.PENDING_APPROVAL);
        order.setCurrency(ContractCurrency.INR);
        order.setTotalValue(new BigDecimal("2300.00"));
        order.getLineItems().add(new ContractLineItem());
        when(contracts.findLiveOrderOfDeal(deal.getId())).thenReturn(Optional.of(order));
    }

    private DealUpdateRequest stage(String s) {
        DealUpdateRequest r = new DealUpdateRequest();
        r.setDealStage(s);
        return r;
    }

    @Test
    void closedWonAndContractSentComeOnlyFromTheOrder() {
        assertTrue(assertThrows(IllegalArgumentException.class, () -> service.update(deal.getId(), stage("Closed Won"), admin))
                .getMessage().contains("ORD-IN-2026-0012"));
        assertThrows(IllegalArgumentException.class, () -> service.update(deal.getId(), stage("Contract Sent"), admin));
    }

    @Test
    void closedLostNeedsTheOrderCancelledOrDeclinedFirst() {
        assertThrows(IllegalArgumentException.class, () -> service.update(deal.getId(), stage("Closed Lost"), admin));
        order.setStatus(ContractStatus.REJECTED);
        service.update(deal.getId(), stage("Closed Lost"), admin);
        assertEquals("Closed Lost", deal.getDealStage());
    }

    @Test
    void aWonDealKeepsItsStage() {
        order.setStatus(ContractStatus.COMPLETED);
        deal.setDealStage("Closed Won");
        assertThrows(IllegalArgumentException.class, () -> service.update(deal.getId(), stage("Negotiation"), admin));
    }

    @Test
    void theAmountsComeFromThePricedOrderButSendingTheSameValuesIsFine() {
        DealUpdateRequest same = stage("Negotiation");
        same.setAmount(new BigDecimal("2300"));
        same.setCurrency("INR");
        service.update(deal.getId(), same, admin);

        DealUpdateRequest changed = new DealUpdateRequest();
        changed.setAmount(new BigDecimal("5000"));
        assertThrows(IllegalArgumentException.class, () -> service.update(deal.getId(), changed, admin));
        DealUpdateRequest currency = new DealUpdateRequest();
        currency.setCurrency("USD");
        assertThrows(IllegalArgumentException.class, () -> service.update(deal.getId(), currency, admin));
    }

    @Test
    void earlierStagesStayFreeAndEnteringNegotiationAsksForADraft() {
        when(contracts.findLiveOrderOfDeal(deal.getId())).thenReturn(Optional.empty());
        deal.setDealStage("Proposal");
        service.update(deal.getId(), stage("Negotiation"), admin);
        verify(events).publishEvent(new DealEnteredNegotiationEvent(deal.getId(), admin.getId()));
        service.update(deal.getId(), stage("Negotiation"), admin);
        verify(events, times(1)).publishEvent(any(DealEnteredNegotiationEvent.class));
    }

    @Test
    void savingTheSameContactsKeepsTheExistingRowsAndOnlyAddsOrRemovesTheDifference() {
        com.econz.crm.contact.Contact keep = com.econz.crm.contact.Contact.builder().id(UUID.randomUUID()).company(company).build();
        com.econz.crm.contact.Contact drop = com.econz.crm.contact.Contact.builder().id(UUID.randomUUID()).company(company).build();
        com.econz.crm.contact.Contact add = com.econz.crm.contact.Contact.builder().id(UUID.randomUUID()).company(company).build();
        DealContact keepRow = DealContact.builder().deal(deal).contact(keep).id(new DealContactId(deal.getId(), keep.getId())).build();
        DealContact dropRow = DealContact.builder().deal(deal).contact(drop).id(new DealContactId(deal.getId(), drop.getId())).build();
        deal.getDealContacts().add(keepRow);
        deal.getDealContacts().add(dropRow);
        for (var c : java.util.List.of(keep, drop, add)) when(contactRepo.findById(c.getId())).thenReturn(Optional.of(c));

        DealUpdateRequest r = new DealUpdateRequest();
        r.setContactIds(java.util.List.of(keep.getId(), add.getId()));
        service.update(deal.getId(), r, admin);

        assertEquals(2, deal.getDealContacts().size());
        assertTrue(deal.getDealContacts().contains(keepRow), "a contact that stays is the same row, not removed and re-added");
        assertFalse(deal.getDealContacts().contains(dropRow));
        assertTrue(deal.getDealContacts().stream().anyMatch(dc -> dc.getContact() == add));
    }

    @Test
    void aDealWithAnOrderCannotBeDeleted() {
        assertThrows(IllegalArgumentException.class, () -> service.delete(deal.getId(), admin));
        verify(deals, never()).delete(any(Deal.class));
    }
}

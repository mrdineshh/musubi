package com.econz.crm.deal;

import com.econz.crm.access.RecordAccessService;
import com.econz.crm.audit.AuditLogService;
import com.econz.crm.company.Company;
import com.econz.crm.company.CompanyService;
import com.econz.crm.contact.Contact;
import com.econz.crm.contact.ContactRepository;
import com.econz.crm.contract.Contract;
import com.econz.crm.contract.ContractCurrency;
import com.econz.crm.contract.ContractLineItem;
import com.econz.crm.contract.ContractOwnerFollower;
import com.econz.crm.contract.ContractRepository;
import com.econz.crm.contract.ContractService;
import com.econz.crm.contract.ContractStatus;
import com.econz.crm.deal.dto.DealCreateRequest;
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
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

/** A deal follows its contract: the stages and amounts the contract controls cannot be set by hand. */
class DealOrderLockTest {

    private DealRepository deals;
    private ContractRepository contracts;
    private ContactRepository contactRepo;
    private ApplicationEventPublisher events;
    private ContractService contractService;
    private ContractOwnerFollower follower;
    private CompanyService companyService;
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
        contractService = mock(ContractService.class);
        follower = mock(ContractOwnerFollower.class);
        companyService = mock(CompanyService.class);
        RbacService rbac = mock(RbacService.class);
        when(rbac.isAdmin(any())).thenReturn(true);
        contactRepo = mock(ContactRepository.class);
        service = new DealService(deals, mock(NotificationService.class), companyService, contactRepo,
                mock(TeamRepository.class), mock(TeamMemberRepository.class), mock(UserRepository.class), mock(OutboxService.class),
                mock(OwnershipService.class), rbac, mock(RecordAccessService.class), mock(UserVisibilityConfigRepository.class),
                mock(UserVisibilityService.class), mock(AuditLogService.class), mock(SavedViewService.class),
                mock(SavedViewAccessService.class), mock(ViewFilterExecutor.class), contracts, events, contractService, follower);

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
        when(contracts.findLiveOrdersOfDeal(deal.getId())).thenReturn(List.of(order));
        when(contracts.findLiveOrderOfDeal(deal.getId())).thenCallRealMethod();
    }

    private DealUpdateRequest stage(String s) {
        DealUpdateRequest r = new DealUpdateRequest();
        r.setDealStage(s);
        return r;
    }

    // ─── Stages ─────────────────────────────────────────────────────────────

    @Test
    void negotiationContractSentAndWonAreSetByTheContractNotByHand() {
        deal.setDealStage("Qualified");
        for (String automatic : new String[] {"Negotiation", "Contract Sent", "Closed Won"}) {
            IllegalArgumentException e = assertThrows(IllegalArgumentException.class, () -> service.update(deal.getId(), stage(automatic), admin));
            assertTrue(e.getMessage().contains("ORD-IN-2026-0012"), automatic + ": " + e.getMessage());
        }
        assertEquals("Qualified", deal.getDealStage());
    }

    @Test
    void theEarlierStagesStayFreeWhileTheContractIsBeingPrepared() {
        deal.setDealStage("Lead");
        service.update(deal.getId(), stage("Qualified"), admin);
        service.update(deal.getId(), stage("Proposal"), admin);
        assertEquals("Proposal", deal.getDealStage());
    }

    @Test
    void aDealThatIsInAnAutomaticStageCannotBeMovedByHand() {
        deal.setDealStage("Negotiation");
        IllegalArgumentException e = assertThrows(IllegalArgumentException.class, () -> service.update(deal.getId(), stage("Qualified"), admin));
        assertTrue(e.getMessage().contains("follows its contract"));
    }

    @Test
    void closingADealAsLostByHandCancelsItsDraftContract() {
        deal.setDealStage("Negotiation");
        service.update(deal.getId(), stage("Closed Lost"), admin);
        verify(contractService).cancelOrderOfDeal(eq(deal.getId()), eq(admin), anyString());
        assertEquals("Closed Lost", deal.getDealStage());
    }

    @Test
    void aDealCannotBeClosedAsLostByHandOnceItsContractIsWithTheCustomer() {
        order.setStatus(ContractStatus.SENT_FOR_SIGNATURE);
        deal.setDealStage("Contract Sent");
        IllegalArgumentException e = assertThrows(IllegalArgumentException.class, () -> service.update(deal.getId(), stage("Closed Lost"), admin));
        assertTrue(e.getMessage().contains("with the customer"));
        verify(contractService, never()).cancelOrderOfDeal(any(), any(), anyString());
    }

    @Test
    void aWonDealKeepsItsStage() {
        order.setStatus(ContractStatus.COMPLETED);
        deal.setDealStage("Closed Won");
        assertThrows(IllegalArgumentException.class, () -> service.update(deal.getId(), stage("Qualified"), admin));
        assertThrows(IllegalArgumentException.class, () -> service.update(deal.getId(), stage("Closed Lost"), admin));
    }

    @Test
    void aDealWithoutAContractMovesFreely() {
        when(contracts.findLiveOrdersOfDeal(deal.getId())).thenReturn(List.of());
        deal.setDealStage("Negotiation");
        service.update(deal.getId(), stage("Qualified"), admin);
        assertEquals("Qualified", deal.getDealStage());
        DealUpdateRequest value = new DealUpdateRequest();
        value.setAmount(new BigDecimal("5000"));
        service.update(deal.getId(), value, admin);
        assertEquals(0, new BigDecimal("5000").compareTo(deal.getAmount()), "with no contract the amount is the deal's own");
        verify(contractService, never()).cancelOrderOfDeal(any(), any(), anyString());
    }

    // ─── Amounts ────────────────────────────────────────────────────────────

    @Test
    void theAmountsAndCurrencyComeFromTheContractWheneverThereIsOne() {
        DealUpdateRequest same = new DealUpdateRequest();
        same.setAmount(new BigDecimal("2300"));
        same.setCurrency("INR");
        service.update(deal.getId(), same, admin); // sending what it already is changes nothing

        DealUpdateRequest changed = new DealUpdateRequest();
        changed.setAmount(new BigDecimal("5000"));
        assertThrows(IllegalArgumentException.class, () -> service.update(deal.getId(), changed, admin));
        DealUpdateRequest currency = new DealUpdateRequest();
        currency.setCurrency("USD");
        assertThrows(IllegalArgumentException.class, () -> service.update(deal.getId(), currency, admin));

        // even a draft with no products yet: the deal's amount is not typed by hand once it has a contract
        order.getLineItems().clear();
        order.setTotalValue(null);
        assertThrows(IllegalArgumentException.class, () -> service.update(deal.getId(), changed, admin));
    }

    // ─── Create / delete / owner ────────────────────────────────────────────

    @Test
    void aNewDealStartsAtLeadWithoutAnAmountAndAsksForItsDraftContract() {
        Contact jane = Contact.builder().id(UUID.randomUUID()).firstName("Jane").lastName("Doe").company(company).build();
        when(companyService.findOrThrow(company.getId())).thenReturn(company);
        when(contactRepo.findById(jane.getId())).thenReturn(Optional.of(jane));
        when(deals.save(any(Deal.class))).thenAnswer(i -> {
            Deal d = i.getArgument(0);
            if (d.getId() == null) d.setId(UUID.randomUUID());
            return d;
        });
        DealCreateRequest req = new DealCreateRequest();
        req.setDealName("Big deal");
        req.setCompanyId(company.getId());
        req.setContactIds(List.of(jane.getId()));
        req.setDealStage("Closed Won");          // not used: a deal starts at Lead
        req.setAmount(new BigDecimal("5000"));   // not used: the value comes from the contract
        req.setCurrency("USD");

        var response = service.create(req, admin);

        assertEquals("Lead", response.getDealStage());
        assertNull(response.getAmount());
        assertNull(response.getCurrency());
        verify(events).publishEvent(new DealCreatedEvent(response.getId(), admin.getId()));
    }

    @Test
    void aDealWhoseDraftIsUntouchedCanBeDeletedAndTakesItsDraftWithIt() {
        when(contractService.deleteIfUntouchedDraft(order, admin)).thenReturn(true);
        service.delete(deal.getId(), admin);
        verify(contractService).deleteIfUntouchedDraft(order, admin);
        verify(deals).delete(any(Deal.class));
    }

    @Test
    void aDealWithAContractThatIsFurtherAlongCannotBeDeleted() {
        when(contractService.deleteIfUntouchedDraft(order, admin)).thenReturn(false);
        IllegalArgumentException e = assertThrows(IllegalArgumentException.class, () -> service.delete(deal.getId(), admin));
        assertTrue(e.getMessage().contains("ORD-IN-2026-0012"));
        verify(deals, never()).delete(any(Deal.class));
    }

    @Test
    void anUnfinishedContractFollowsItsDealToANewOwner() {
        service.update(deal.getId(), stage("Negotiation"), admin);
        verify(follower).follow(deal);
    }

    @Test
    void savingTheSameContactsKeepsTheExistingRowsAndOnlyAddsOrRemovesTheDifference() {
        Contact keep = Contact.builder().id(UUID.randomUUID()).company(company).build();
        Contact drop = Contact.builder().id(UUID.randomUUID()).company(company).build();
        Contact add = Contact.builder().id(UUID.randomUUID()).company(company).build();
        DealContact keepRow = DealContact.builder().deal(deal).contact(keep).id(new DealContactId(deal.getId(), keep.getId())).build();
        DealContact dropRow = DealContact.builder().deal(deal).contact(drop).id(new DealContactId(deal.getId(), drop.getId())).build();
        deal.getDealContacts().add(keepRow);
        deal.getDealContacts().add(dropRow);
        for (var c : List.of(keep, drop, add)) when(contactRepo.findById(c.getId())).thenReturn(Optional.of(c));

        DealUpdateRequest r = new DealUpdateRequest();
        r.setContactIds(List.of(keep.getId(), add.getId()));
        service.update(deal.getId(), r, admin);

        assertEquals(2, deal.getDealContacts().size());
        assertTrue(deal.getDealContacts().contains(keepRow), "a contact that stays is the same row, not removed and re-added");
        assertFalse(deal.getDealContacts().contains(dropRow));
        assertTrue(deal.getDealContacts().stream().anyMatch(dc -> dc.getContact() == add));
    }
}

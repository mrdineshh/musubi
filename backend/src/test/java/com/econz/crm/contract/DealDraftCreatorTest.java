package com.econz.crm.contract;

import com.econz.crm.company.Company;
import com.econz.crm.contact.Contact;
import com.econz.crm.contract.dto.ContractDtos.ContractRequest;
import com.econz.crm.deal.Deal;
import com.econz.crm.deal.DealContact;
import com.econz.crm.deal.DealContactId;
import com.econz.crm.deal.DealRepository;
import com.econz.crm.notification.NotificationService;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import com.econz.crm.user.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.transaction.PlatformTransactionManager;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;

class DealDraftCreatorTest {

    private DealRepository deals;
    private ContractRepository contracts;
    private ContractLineItemRepository lines;
    private ContractDealTypeRepository dealTypes;
    private ProductSkuRepository skus;
    private CompanyAccountProfileRepository profiles;
    private CompanyAccountTeamRepository accountTeam;
    private UserRepository users;
    private RbacService rbac;
    private ContractService contractService;
    private DealDraftCreator creator;

    private final User seller = User.builder().id(UUID.randomUUID()).name("Seller").email("s@econz.net").build();
    private final User marketer = User.builder().id(UUID.randomUUID()).name("Marketer").email("m@econz.net").build();
    private final User manager = User.builder().id(UUID.randomUUID()).name("Manager").email("am@econz.net").build();
    private final Company company = Company.builder().id(UUID.randomUUID()).companyName("Acme Corp").build();

    @BeforeEach
    void setUp() {
        deals = mock(DealRepository.class);
        contracts = mock(ContractRepository.class);
        lines = mock(ContractLineItemRepository.class);
        dealTypes = mock(ContractDealTypeRepository.class);
        skus = mock(ProductSkuRepository.class);
        profiles = mock(CompanyAccountProfileRepository.class);
        accountTeam = mock(CompanyAccountTeamRepository.class);
        users = mock(UserRepository.class);
        rbac = mock(RbacService.class);
        contractService = mock(ContractService.class);
        creator = new DealDraftCreator(deals, contracts, lines, dealTypes, skus, profiles, accountTeam, users, rbac,
                contractService, mock(NotificationService.class), mock(PlatformTransactionManager.class), mock(com.econz.crm.access.RecordAccessService.class));

        when(contracts.findLiveOrderOfDeal(any())).thenReturn(Optional.empty());
        when(lines.findByRenewalDealId(any())).thenReturn(List.of());
        when(accountTeam.findByCompanyId(any())).thenReturn(List.of());
        when(users.findById(seller.getId())).thenReturn(Optional.of(seller));
        when(rbac.canOwnContracts(any())).thenAnswer(i -> i.getArgument(0) != null && i.getArgument(0) != marketer);
        when(contractService.createDraftForDeal(any(), any(), any(), anyString())).thenAnswer(i -> {
            Contract c = new Contract();
            c.setId(UUID.randomUUID());
            c.setContractNumber("ORD-IN-2026-0042");
            return c;
        });
    }

    private Deal deal(String stage, User owner, Contact... contacts) {
        Deal d = Deal.builder().id(UUID.randomUUID()).dealName("Acme rollout").company(company).dealStage(stage)
                .dealOwner(owner).currency("USD").closeDate(LocalDate.of(2026, 12, 1)).build();
        for (Contact c : contacts) {
            d.getDealContacts().add(DealContact.builder().deal(d).contact(c).id(new DealContactId(d.getId(), c.getId())).build());
        }
        when(deals.findById(d.getId())).thenReturn(Optional.of(d));
        return d;
    }

    private ContractRequest madeRequest(User expectedOwner) {
        ArgumentCaptor<ContractRequest> req = ArgumentCaptor.forClass(ContractRequest.class);
        verify(contractService).createDraftForDeal(req.capture(), eq(expectedOwner), any(), anyString());
        return req.getValue();
    }

    private static <T> T eq(T v) { return org.mockito.ArgumentMatchers.eq(v); }

    @Test
    void aNewBusinessDealGetsADraftOrderWithItsDetailsAndNoDealType() {
        Contact jane = Contact.builder().id(UUID.randomUUID()).firstName("Jane").lastName("Doe").company(company).build();
        Deal d = deal("Negotiation", seller, jane);
        CompanyAccountProfile p = new CompanyAccountProfile();
        p.setRegion(ContractRegion.UK);
        p.setDefaultCurrency(ContractCurrency.GBP);
        when(profiles.findById(company.getId())).thenReturn(Optional.of(p));

        creator.create(d.getId(), seller.getId(), false);

        ContractRequest r = madeRequest(seller);
        assertEquals(ContractKind.ORDER, r.kind());
        assertEquals("Acme rollout", r.title());
        assertEquals(d.getId(), r.dealId());
        assertNull(r.dealType(), "PSNB or BT is the owner's choice");
        assertEquals(ContractRegion.UK, r.region());
        assertEquals(ContractCurrency.GBP, r.currency());
        assertEquals(jane.getId(), r.signatoryContactId(), "the deal's only contact signs");
        assertEquals(LocalDate.of(2026, 12, 1), r.startDate());
        assertTrue(r.lineItems().isEmpty());
        assertNotNull(d.getContractDraftCreatedAt(), "a deal gets its draft only once");
    }

    @Test
    void withoutAnAccountProfileTheDealCurrencyDecidesRegionAndCurrency() {
        Deal d = deal("Negotiation", seller);
        when(profiles.findById(any())).thenReturn(Optional.empty());
        creator.create(d.getId(), seller.getId(), false);
        ContractRequest r = madeRequest(seller);
        assertEquals(ContractCurrency.USD, r.currency());
        assertEquals(ContractRegion.US, r.region());
        assertNull(r.signatoryContactId(), "no contact on the deal: left for the owner");
    }

    @Test
    void anOwnerWhoCannotOwnContractsHandsTheDraftToTheAccountManager() {
        Deal d = deal("Negotiation", marketer);
        when(profiles.findById(any())).thenReturn(Optional.empty());
        CompanyAccountTeamMember am = new CompanyAccountTeamMember();
        am.setRole(AccountTeamRole.ACCOUNT_MANAGER);
        am.setUser(manager);
        when(accountTeam.findByCompanyId(company.getId())).thenReturn(List.of(am));
        creator.create(d.getId(), seller.getId(), false);
        madeRequest(manager);
    }

    @Test
    void nothingIsMadeTwiceOrWhenTheDealAlreadyHasAContract() {
        Deal again = deal("Lead", seller);
        again.setContractDraftCreatedAt(java.time.LocalDateTime.now());
        creator.create(again.getId(), seller.getId(), false);

        Deal withOrder = deal("Lead", seller);
        when(contracts.findLiveOrderOfDeal(withOrder.getId())).thenReturn(Optional.of(new Contract()));
        creator.create(withOrder.getId(), seller.getId(), false);
        assertNotNull(withOrder.getContractDraftCreatedAt(), "a contract made some other way means no draft later either");

        verify(contractService, never()).createDraftForDeal(any(), any(), any(), anyString());
    }

    @Test
    void aDealGetsItsDraftWhateverItsStage() {
        for (String stage : new String[] {"Lead", "Qualified", "Proposal", "Closed Lost"}) {
            Deal d = deal(stage, seller);
            creator.create(d.getId(), seller.getId(), false);
            assertNotNull(d.getContractDraftCreatedAt(), stage);
        }
        verify(contractService, times(4)).createDraftForDeal(any(), any(), any(), anyString());
    }

    @Test
    void theButtonMakesAContractForADealThatHasNoneEvenThoughItWasMadeBefore() {
        Deal d = deal("Negotiation", seller);
        d.setContractDraftCreatedAt(java.time.LocalDateTime.now().minusDays(3)); // an earlier draft was cancelled
        Contract made = creator.create(d.getId(), seller.getId(), true);
        assertNotNull(made);
        verify(contractService).createDraftForDeal(any(), any(), any(), anyString());
    }

    @Test
    void theButtonRefusesWhenTheDealAlreadyHasALiveContract() {
        Deal d = deal("Negotiation", seller);
        Contract existing = new Contract();
        existing.setContractNumber("ORD-IN-2026-0001");
        when(contracts.findLiveOrderOfDeal(d.getId())).thenReturn(Optional.of(existing));
        IllegalArgumentException e = assertThrows(IllegalArgumentException.class, () -> creator.create(d.getId(), seller.getId(), true));
        assertTrue(e.getMessage().contains("ORD-IN-2026-0001"));
    }

    @Test
    void aRenewalDealGetsARenewalDraftWithTheRenewedProductCopied() {
        Deal d = deal("Negotiation", seller);
        Contract previous = new Contract();
        previous.setContractNumber("ORD-IN-2025-0003");
        previous.setCurrency(ContractCurrency.INR);
        previous.setRegion(ContractRegion.IND);
        previous.setCustomerName("Acme Corporation Pvt Ltd");
        previous.setSignatoryEmail("jane@acme.com");
        CompanyDomain domain = new CompanyDomain();
        domain.setId(UUID.randomUUID());
        ContractLineItem line = new ContractLineItem();
        line.setContract(previous);
        line.setSkuId(UUID.randomUUID());
        line.setProductName("Workspace Business");
        line.setQuantity(new BigDecimal("25"));
        line.setSubscriptionPlan(SubscriptionPlan.M12);
        line.setPaymentPlan(PaymentPlan.YEARLY);
        line.setDomain(domain);
        line.setRenewalDate(LocalDate.of(2027, 4, 1));
        line.setUnitSellPrice(new BigDecimal("900"));
        when(lines.findByRenewalDealId(d.getId())).thenReturn(List.of(line));
        ProductSku sku = mock(ProductSku.class);
        when(sku.isActive()).thenReturn(true);
        when(sku.priceFor(ContractCurrency.INR, SubscriptionPlan.M12)).thenReturn(new ProductSkuPrice());
        when(skus.findById(line.getSkuId())).thenReturn(Optional.of(sku));
        ContractDealType renewal = new ContractDealType();
        renewal.setCode("RENEWAL");
        when(dealTypes.findById("RENEWAL")).thenReturn(Optional.of(renewal));

        creator.create(d.getId(), seller.getId(), false);

        ContractRequest r = madeRequest(seller);
        assertEquals("RENEWAL", r.dealType());
        assertEquals(ContractCurrency.INR, r.currency());
        assertEquals("Acme Corporation Pvt Ltd", r.customerName());
        assertEquals(1, r.lineItems().size());
        assertEquals(line.getSkuId(), r.lineItems().get(0).skuId());
        assertEquals(LocalDate.of(2027, 4, 1), r.lineItems().get(0).startDate(), "the renewal starts on the renewal date");
        assertEquals(0, new BigDecimal("900").compareTo(r.lineItems().get(0).unitSellPrice()));
    }

    private ContractLineItem renewedLine(Contract previous, String product, String domainName, CompanyDomain.Status status, LocalDate renewal) {
        CompanyDomain domain = new CompanyDomain();
        domain.setId(UUID.randomUUID());
        domain.setDomain(domainName);
        domain.setStatus(status);
        ContractLineItem line = new ContractLineItem();
        line.setContract(previous);
        line.setSkuId(UUID.randomUUID());
        line.setProductName(product);
        line.setQuantity(new BigDecimal("10"));
        line.setSubscriptionPlan(SubscriptionPlan.M12);
        line.setPaymentPlan(PaymentPlan.YEARLY);
        line.setDomain(domain);
        line.setRenewalDate(renewal);
        line.setUnitSellPrice(new BigDecimal("500"));
        ProductSku sku = mock(ProductSku.class);
        when(sku.isActive()).thenReturn(true);
        when(sku.priceFor(ContractCurrency.INR, SubscriptionPlan.M12)).thenReturn(new ProductSkuPrice());
        when(skus.findById(line.getSkuId())).thenReturn(Optional.of(sku));
        return line;
    }

    @Test
    void theRenewalDraftCopiesEveryProductOfTheRenewalDealAndSkipsTheOnesWhoseDomainIsLost() {
        Deal d = deal("Negotiation", seller);
        Contract previous = new Contract();
        previous.setContractNumber("ORD-IN-2025-0003");
        previous.setCurrency(ContractCurrency.INR);
        previous.setRegion(ContractRegion.IND);
        LocalDate due = LocalDate.of(2027, 4, 1);
        ContractLineItem workspace = renewedLine(previous, "Workspace Business", "acme.com", CompanyDomain.Status.ACTIVE, due);
        ContractLineItem security = renewedLine(previous, "Security", "acme.io", CompanyDomain.Status.ACTIVE, due);
        ContractLineItem gone = renewedLine(previous, "Vault", "acme.org", CompanyDomain.Status.LOST, due);
        when(lines.findByRenewalDealId(d.getId())).thenReturn(List.of(workspace, security, gone));
        ContractDealType renewal = new ContractDealType();
        renewal.setCode("RENEWAL");
        when(dealTypes.findById("RENEWAL")).thenReturn(Optional.of(renewal));

        creator.create(d.getId(), seller.getId(), false);

        ArgumentCaptor<String> note = ArgumentCaptor.forClass(String.class);
        ArgumentCaptor<ContractRequest> req = ArgumentCaptor.forClass(ContractRequest.class);
        verify(contractService).createDraftForDeal(req.capture(), eq(seller), any(), note.capture());
        assertEquals(2, req.getValue().lineItems().size(), "both live products, not the lost domain's");
        assertTrue(req.getValue().lineItems().stream().anyMatch(l -> l.skuId().equals(workspace.getSkuId())));
        assertTrue(req.getValue().lineItems().stream().anyMatch(l -> l.skuId().equals(security.getSkuId())));
        assertTrue(note.getValue().contains("acme.org") && note.getValue().contains("lost"), "the owner is told why a product is missing");
        assertEquals(due, req.getValue().startDate());
    }
}

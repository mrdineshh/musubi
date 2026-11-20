package com.econz.crm.contract;

import com.econz.crm.access.RecordAccessService;
import com.econz.crm.access.VisibilityScopeHelper;
import com.econz.crm.audit.AuditLogService;
import com.econz.crm.common.exception.ForbiddenException;
import com.econz.crm.common.exception.ResourceNotFoundException;
import com.econz.crm.company.Company;
import com.econz.crm.company.CompanyRepository;
import com.econz.crm.contact.ContactRepository;
import com.econz.crm.contract.dto.ContractDtos.*;
import com.econz.crm.deal.DealRepository;
import com.econz.crm.notification.NotificationService;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import com.econz.crm.user.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;

class ContractServiceTest {

    private ContractRepository contracts;
    private ContractEventRepository events;
    private ContractDealTypeRepository dealTypes;
    private ProductSkuRepository skus;
    private CompanyDomainRepository domains;
    private CompanyAccountProfileRepository profiles;
    private ContractRenewalService renewals;
    private ContractDocumentService documentService;
    private CompanyRepository companies;
    private UserRepository users;
    private RbacService rbac;
    private RecordAccessService access;
    private NotificationService notifications;
    private JdbcTemplate jdbc;
    private ContractService service;
    private DealRepository dealRepo;
    private ContractLineItemRepository lineRepo;

    private final User owner = User.builder().id(UUID.randomUUID()).name("Owner").email("o@econz.net").build();
    private final User head = User.builder().id(UUID.randomUUID()).name("Head").email("h@econz.net").build();
    private final User viewer = User.builder().id(UUID.randomUUID()).name("Viewer").email("v@econz.net").build();
    private final Company company = Company.builder().id(UUID.randomUUID()).companyName("Acme Corp").industry("Retail").build();

    private ProductSku workspace;   // list price 1000 per user per year, partner discount applies
    private ProductSku loss;        // list price 500 per user per year
    private ProductSku usdOnly;     // no INR price
    private ProductSku monthly;     // 100 on every plan
    private ProductSku flexOnly;    // only sold on Flex
    private ProductSku oneTime;     // 5000 once
    private ProductSku noDiscount;  // 1000 per year, the partner discount does not apply
    private CompanyDomain domain;

    @BeforeEach
    void setUp() {
        contracts = mock(ContractRepository.class);
        events = mock(ContractEventRepository.class);
        dealTypes = mock(ContractDealTypeRepository.class);
        skus = mock(ProductSkuRepository.class);
        domains = mock(CompanyDomainRepository.class);
        profiles = mock(CompanyAccountProfileRepository.class);
        renewals = mock(ContractRenewalService.class);
        documentService = mock(ContractDocumentService.class);
        when(renewals.createRenewals(any(), any())).thenReturn(new ContractRenewalService.Result(List.of(), false, null));
        companies = mock(CompanyRepository.class);
        users = mock(UserRepository.class);
        rbac = mock(RbacService.class);
        access = mock(RecordAccessService.class);
        notifications = mock(NotificationService.class);
        jdbc = mock(JdbcTemplate.class);
        dealRepo = mock(DealRepository.class);
        lineRepo = mock(ContractLineItemRepository.class);
        when(contracts.findLiveOrdersOfDeal(any())).thenReturn(List.of());
        when(contracts.findLiveOrderOfDeal(any())).thenCallRealMethod();

        when(contracts.save(any(Contract.class))).thenAnswer(i -> {
            Contract c = i.getArgument(0);
            if (c.getId() == null) c.setId(UUID.randomUUID());
            return c;
        });
        when(events.findByContractIdOrderByCreatedAtDesc(any())).thenReturn(List.of());
        when(companies.findById(company.getId())).thenReturn(Optional.of(company));
        when(profiles.findById(any())).thenReturn(Optional.of(completeProfile()));
        ContractDealType psnb = new ContractDealType();
        psnb.setCode("PSNB");
        psnb.setLabel("PSNB");
        psnb.setPartnerDiscount(new BigDecimal("20.00"));
        when(dealTypes.findById("PSNB")).thenReturn(Optional.of(psnb));
        when(jdbc.queryForObject(anyString(), eq(Integer.class), any(), any(), any())).thenReturn(1);
        when(users.findAll()).thenReturn(List.of(owner, head));

        ProductCategory cat = new ProductCategory();
        cat.setName("Google");
        ProductFamily fam = new ProductFamily();
        fam.setName("Workspace");
        fam.setCategory(cat);
        workspace = sku(fam, "GWS-BIZ", "Workspace Business", ContractCurrency.INR, "1000", true);
        loss = sku(fam, "GWS-LOSS", "Loss leader", ContractCurrency.INR, "500", true);
        usdOnly = sku(fam, "GWS-USD", "Dollar only", ContractCurrency.USD, "10", true);
        monthly = sku(fam, "GWS-MON", "Monthly seat", ContractCurrency.INR, "100", true);
        flexOnly = sku(fam, "GWS-FLX", "Flex only", ContractCurrency.INR, "325", true, SubscriptionPlan.FLEX);
        oneTime = sku(fam, "GWS-ONE", "Setup", ContractCurrency.INR, "5000", true);
        noDiscount = sku(fam, "GWS-NOD", "Third party", ContractCurrency.INR, "1000", false);

        domain = new CompanyDomain();
        domain.setId(UUID.randomUUID());
        domain.setCompanyId(company.getId());
        domain.setDomain("acme.com");
        when(domains.findById(domain.getId())).thenReturn(Optional.of(domain));

        // head: everything including approve; owner: everything except approve; viewer: only viewing
        when(rbac.hasPermission(any(), anyString())).thenAnswer(i ->
                i.getArgument(0) == head || (i.getArgument(0) == viewer ? "contract.view".equals(i.getArgument(1)) : !"contract.approve".equals(i.getArgument(1))));
        doAnswer(i -> {
            if (!rbac.hasPermission(i.getArgument(0), i.getArgument(1))) throw new ForbiddenException("no");
            return null;
        }).when(rbac).requirePermission(any(), anyString());
        when(access.canViewContract(any(), any())).thenReturn(true);
        when(access.canEditContract(any(), any())).thenAnswer(i -> i.getArgument(0) != viewer);
        when(access.canViewCompany(any(), any())).thenReturn(true);

        when(dealRepo.save(any(com.econz.crm.deal.Deal.class))).thenAnswer(i -> {
            com.econz.crm.deal.Deal d = i.getArgument(0);
            if (d.getId() == null) d.setId(UUID.randomUUID());
            return d;
        });
        service = new ContractService(contracts, events, dealTypes, skus, domains, renewals,
                new ContractDealSync(dealRepo, mock(AuditLogService.class), notifications),
                new OrderDealCreator(dealRepo, mock(com.econz.crm.ownership.OwnershipService.class),
                        mock(com.econz.crm.outbox.OutboxService.class), mock(AuditLogService.class)),
                lineRepo,
                mock(ContractFxService.class), documentService, profiles, companies,
                mock(ContactRepository.class), dealRepo, users, rbac, access,
                mock(VisibilityScopeHelper.class), mock(com.econz.crm.contract.agreement.AgreementTemplateService.class), mock(AuditLogService.class), notifications, jdbc);
    }

    /** A SKU with the same list price on every plan, unless a plan is left out. */
    private ProductSku sku(ProductFamily fam, String code, String name, ContractCurrency cur, String price, boolean partnerDiscount,
                           SubscriptionPlan... plans) {
        ProductSku s = new ProductSku();
        s.setId(UUID.randomUUID());
        s.setFamily(fam);
        s.setCode(code);
        s.setName(name);
        s.setPartnerDiscount(partnerDiscount);
        for (SubscriptionPlan plan : plans.length == 0 ? SubscriptionPlan.values() : plans) {
            ProductSkuPrice p = new ProductSkuPrice();
            p.setId(new ProductSkuPrice.Key(s.getId(), cur, plan));
            p.setSku(s);
            p.setUnitPrice(new BigDecimal(price));
            s.getPrices().add(p);
        }
        when(skus.findById(s.getId())).thenReturn(Optional.of(s));
        return s;
    }

    /** What a company's record holds for a contract to be made by hand: the legal details cannot be typed on a contract. */
    private CompanyAccountProfile completeProfile() {
        CompanyAccountProfile p = new CompanyAccountProfile();
        p.setCompanyId(company.getId());
        p.setLegalName("Acme Corporation Pvt Ltd");
        p.setShortName("ACME");
        p.setGstNumber("27ABCDE1234F1Z5");
        p.setVatNumber("VAT-123");
        p.setIndustry("Retail");
        p.setLegalAddress("1 Main Road, Pune");
        return p;
    }

    private static final LocalDate START = LocalDate.of(2026, 4, 1);

    /** A 12 month yearly line starting on 1 April 2026 for the test domain, with the given quantity and selling price. */
    private LineItemRequest line(ProductSku s, String qty, String selling) {
        return plan(s, qty, SubscriptionPlan.M12, selling, null, domain.getId());
    }

    private LineItemRequest plan(ProductSku s, String qty, SubscriptionPlan plan, String selling, String google, UUID domainId) {
        BigDecimal q = new BigDecimal(qty);
        return new LineItemRequest(s.getId(), q, plan, PaymentPlan.YEARLY, 30, domainId, START, null, null,
                google == null ? null : new BigDecimal(google), new BigDecimal(selling).divide(q, 2, java.math.RoundingMode.HALF_UP));
    }

    private ContractRequest order(List<LineItemRequest> lines) {
        return new ContractRequest(ContractKind.ORDER, " Annual licence ", company.getId(), null, ContractRegion.IND,
                "PSNB", ContractCurrency.INR, null, null, null,
                null, null, "1 Main Road, Pune", "27ABCDE1234F1Z5", null, null, "Jane Doe", "jane@acme.com", "+91 9876543210", "CFO", null,
                null, null, null, null, null, "ACME", null, null, null, lines, null);
    }

    private ContractRequest orderWith(String customerShortName, String taxId, String taxType, BillTo billTo, String cc, List<LineItemRequest> lines) {
        return new ContractRequest(ContractKind.ORDER, "Licence", company.getId(), null, ContractRegion.IND,
                "PSNB", ContractCurrency.INR, null, null, null,
                null, null, null, taxId, null, null, "Jane Doe", "jane@acme.com", "+91 9876543210", "CFO", null,
                null, null, null, null, null, customerShortName, taxType, billTo, cc, lines, null);
    }

    private ContractView draft(List<LineItemRequest> lines) {
        return service.create(order(lines), owner);
    }

    /** 2 x workspace sold for 1800 (list 2000, partner price 1600) and 1 x loss leader sold for 500 (list 500, buy 400). */
    private List<LineItemRequest> twoLines() {
        return List.of(line(workspace, "2", "1800"), line(loss, "1", "500"));
    }

    @Test
    void createsADraftWithNumberSnapshotsAndTotalsFromTheLines() {
        ContractView v = draft(twoLines());
        assertEquals(ContractStatus.DRAFT, v.summary().status());
        assertEquals("ORD-IN-" + LocalDate.now().getYear() + "-0001", v.summary().contractNumber());
        assertEquals("Acme Corporation Pvt Ltd", v.summary().customerName());
        assertEquals("acme.com", v.summary().domain(), "the contract shows the first line's domain");
        assertEquals(new BigDecimal("1800.00"), v.lineItems().get(0).sellingPrice());
        assertEquals(new BigDecimal("2300.00"), v.summary().totalValue());
        assertEquals(new BigDecimal("2300.00"), v.acv());
        assertEquals(12, v.termMonths());
        assertEquals(START, v.summary().startDate());
        assertEquals(LocalDate.of(2027, 3, 31), v.summary().endDate(), "the end date follows from the 12 month plan");
        assertEquals("GWS-BIZ", v.lineItems().get(0).skuCode());
        assertEquals("Google", v.lineItems().get(0).categoryName());
        assertEquals(new BigDecimal("78.26"), v.lineItems().get(0).sharePercent());
        assertEquals(new BigDecimal("20.00"), v.partnerDiscountPercent());
        assertEquals(BillTo.DIRECT, v.billTo(), "direct unless said otherwise");
    }

    @Test
    void thePriceChainOfALineFollowsListPartnerBuySellingAndProfit() {
        ContractView v = draft(List.of(plan(workspace, "2", SubscriptionPlan.M12, "1800", "10", domain.getId())));
        LineItemView l = v.lineItems().get(0);
        assertEquals(new BigDecimal("2000.00"), l.listTotal(), "1000 x 2 users x 1 year");
        assertEquals(new BigDecimal("1600.00"), l.partnerPrice(), "20% off list");
        assertEquals(new BigDecimal("1440.00"), l.buyPrice(), "10% Google discount on the partner price");
        assertEquals(new BigDecimal("360.00"), l.profit());
        assertEquals(new BigDecimal("20.00"), l.marginPercent(), "profit / selling price");
        assertEquals(new BigDecimal("10.00"), l.customerDiscountPercent(), "list vs selling");
        assertEquals(new BigDecimal("1440.00"), v.totalCost());
    }

    @Test
    void theListPriceIsTheCataloguePriceForThePlanUsedAsItIs() {
        ContractView v = draft(List.of(
                plan(workspace, "1", SubscriptionPlan.M24, "1900", null, domain.getId()),
                plan(monthly, "5", SubscriptionPlan.M12, "600", null, domain.getId()),
                plan(oneTime, "2", SubscriptionPlan.M36, "10000", null, domain.getId())));
        assertEquals(new BigDecimal("1000.00"), v.lineItems().get(0).unitListPrice(), "no doubling for 24 months");
        assertEquals(new BigDecimal("500.00"), v.lineItems().get(1).listTotal(), "100 x 5, no conversion to a year");
        assertEquals(new BigDecimal("10000.00"), v.lineItems().get(2).listTotal());
    }

    @Test
    void aSkuWithoutAPriceForThePlanIsRefused() {
        IllegalArgumentException e = assertThrows(IllegalArgumentException.class,
                () -> draft(List.of(plan(flexOnly, "1", SubscriptionPlan.M12, "300", null, domain.getId()))));
        assertTrue(e.getMessage().contains("12 months"), e.getMessage());
        assertEquals(new BigDecimal("325.00"), draft(List.of(plan(flexOnly, "1", SubscriptionPlan.FLEX, "300", null, domain.getId())))
                .lineItems().get(0).unitListPrice());
    }

    @Test
    void thePartnerDiscountAppliesOnlyToProductsThatTheCatalogueSaysItAppliesTo() {
        ContractView v = draft(List.of(line(workspace, "1", "1000"), line(noDiscount, "1", "1000")));
        assertEquals(new BigDecimal("800.00"), v.lineItems().get(0).buyPrice());
        assertEquals(new BigDecimal("1000.00"), v.lineItems().get(1).buyPrice());
        assertEquals(new BigDecimal("0"), v.lineItems().get(1).partnerDiscountPercent().stripTrailingZeros());
    }

    @Test
    void buyPriceProfitAndMarginAreShownToThePeopleWhoWorkOnTheContractAndHiddenFromOthers() {
        ContractView forOwner = draft(twoLines());
        assertEquals(new BigDecimal("2000.00"), forOwner.totalCost(), "1600 + 400: the owner fills in the form and sees it");
        assertEquals(new BigDecimal("300.00"), forOwner.marginAmount());
        assertNotNull(forOwner.lineItems().get(0).buyPrice());

        Contract c = stored();
        ContractView forHead = service.get(c.getId(), head);
        assertEquals(new BigDecimal("13.04"), forHead.marginPercent());
        assertFalse(forHead.belowCost());

        ContractView forViewer = service.get(c.getId(), viewer);
        assertNull(forViewer.totalCost());
        assertNull(forViewer.marginAmount());
        assertNull(forViewer.belowCost());
        assertNull(forViewer.lineItems().get(0).buyPrice());
        assertNull(forViewer.lineItems().get(0).partnerPrice());
        assertNull(forViewer.lineItems().get(0).profit());
        assertNull(forViewer.lineItems().get(0).partnerDiscountPercent());
        assertEquals(new BigDecimal("1800.00"), forViewer.lineItems().get(0).sellingPrice(), "what the customer pays is not secret");
    }

    @Test
    void sellingBelowTheBuyPriceIsFlagged() {
        draft(List.of(line(loss, "4", "1400")));   // buy 4 x 500 x 0.8 = 1600, sold at 350 each
        ContractView forHead = service.get(stored().getId(), head);
        assertTrue(forHead.belowCost());
        assertEquals(new BigDecimal("-200.00"), forHead.marginAmount());
    }

    @Test
    void acvIsAYearOfTheLineAndAOneTimeLineIsNotPartOfIt() {
        // as in Orbit, a 24-month line is priced per year: 2,300 is one year of it
        ContractView twoYears = draft(List.of(plan(workspace, "1", SubscriptionPlan.M24, "2300", null, domain.getId())));
        assertEquals(new BigDecimal("2300.00"), twoYears.summary().totalValue());
        assertEquals(new BigDecimal("2300.00"), twoYears.acv());
        assertEquals(LocalDate.of(2027, 4, 1), twoYears.lineItems().get(0).renewalDate(), "renewal comes a year after the start");
        assertEquals(24, twoYears.termMonths());
        assertEquals(LocalDate.of(2028, 3, 31), twoYears.summary().endDate());

        ContractView mixed = draft(List.of(line(workspace, "1", "1000"), plan(oneTime, "1", SubscriptionPlan.ONE_TIME, "5000", null, domain.getId())));
        assertEquals(new BigDecimal("6000.00"), mixed.summary().totalValue());
        assertEquals(new BigDecimal("1000.00"), mixed.acv(), "the one-time purchase is not annual recurring value");
        LineItemView once = mixed.lineItems().get(1);
        assertNull(once.endDate());
        assertNull(once.renewalDate(), "a one-time purchase has no renewal");
    }

    @Test
    void flexNeedsNoEndDateAndRenewsAYearAfterItStarts() {
        // 14 users at 325 a month, as in an Orbit Flex order
        LineItemRequest flex = new LineItemRequest(workspace.getId(), new BigDecimal("14"), SubscriptionPlan.FLEX, PaymentPlan.MONTHLY, 0,
                domain.getId(), START, null, null, null, new BigDecimal("325"));
        ContractView v = draft(List.of(flex));
        LineItemView l = v.lineItems().get(0);
        assertNull(l.endDate(), "Flex runs month to month");
        assertEquals(LocalDate.of(2027, 4, 1), l.renewalDate());
        assertEquals(new BigDecimal("4550.00"), l.sellingPrice(), "14 x 325");
        assertEquals(new BigDecimal("14000.00"), l.listTotal(), "the Flex list price as it is, 1,000 x 14");
        assertEquals(new BigDecimal("4550.00"), l.acv(), "a recurring line's sell");

        LineItemRequest custom = new LineItemRequest(workspace.getId(), BigDecimal.ONE, SubscriptionPlan.M12, PaymentPlan.YEARLY, 0,
                domain.getId(), START, null, LocalDate.of(2027, 3, 1), null, new BigDecimal("900"));
        assertEquals(LocalDate.of(2027, 3, 1), draft(List.of(custom)).lineItems().get(0).renewalDate());
    }

    @Test
    void theContractRunsFromTheFirstStartToTheLastEndOfItsLines() {
        LineItemRequest later = new LineItemRequest(loss.getId(), BigDecimal.ONE, SubscriptionPlan.M12, PaymentPlan.QUARTERLY, 15,
                domain.getId(), LocalDate.of(2026, 10, 1), null, null, null, new BigDecimal("500"));
        ContractView v = draft(List.of(line(workspace, "1", "1000"), later));
        assertEquals(START, v.summary().startDate());
        assertEquals(LocalDate.of(2027, 9, 30), v.summary().endDate());
    }

    @Test
    void aSkuWithoutAPriceInTheContractCurrencyIsRefused() {
        IllegalArgumentException e = assertThrows(IllegalArgumentException.class, () -> draft(List.of(line(usdOnly, "1", "10"))));
        assertTrue(e.getMessage().contains("Dollar only") && e.getMessage().contains("INR"), e.getMessage());
    }

    @Test
    void onlyTheCreditPeriodsOfTheFormAreAccepted() {
        LineItemRequest odd = new LineItemRequest(workspace.getId(), BigDecimal.ONE, SubscriptionPlan.M12, PaymentPlan.YEARLY, 25,
                domain.getId(), START, null, null, null, new BigDecimal("900"));
        assertThrows(IllegalArgumentException.class, () -> draft(List.of(odd)));
        for (int days : new int[] {0, 7, 10, 15, 20, 30, 45, 60}) {
            LineItemRequest ok = new LineItemRequest(workspace.getId(), BigDecimal.ONE, SubscriptionPlan.M12, PaymentPlan.YEARLY, days,
                    domain.getId(), START, null, null, null, new BigDecimal("900"));
            assertEquals(days, draft(List.of(ok)).lineItems().get(0).creditDays());
        }
    }

    @Test
    void anEndDateBeforeTheStartDateIsRefused() {
        LineItemRequest bad = new LineItemRequest(workspace.getId(), BigDecimal.ONE, SubscriptionPlan.FLEX, PaymentPlan.YEARLY, 0,
                domain.getId(), START, START.minusDays(1), null, null, new BigDecimal("900"));
        assertThrows(IllegalArgumentException.class, () -> draft(List.of(bad)));
    }

    @Test
    void customerDetailsComeFromTheAccountProfileWhenNotGiven() {
        CompanyAccountProfile p = new CompanyAccountProfile();
        p.setCompanyId(company.getId());
        p.setLegalName("Acme Corporation Pvt Ltd");
        p.setShortName("ACME");
        p.setGstNumber("27ABCDE1234F1Z5");
        p.setLegalAddress("1 Main Road, Pune");
        p.setIndustry("Retail");
        p.setDefaultVatPercent(new BigDecimal("18"));
        when(profiles.findById(company.getId())).thenReturn(Optional.of(p));
        ContractView v = service.create(orderWith(null, null, null, null, null, twoLines()), owner); // none of those details typed in
        assertEquals("Acme Corporation Pvt Ltd", v.summary().customerName());
        assertEquals("ACME", v.customerShortName());
        assertEquals("27ABCDE1234F1Z5", v.customerTaxId());
        assertEquals("GST", v.customerTaxType());
        assertEquals("1 Main Road, Pune", v.customerAddress());
        assertEquals(new BigDecimal("18"), v.vatPercent());
    }

    @Test
    void theTaxNumberTypeAndBillToAreKeptAndTheCcListIsCleanedUp() {
        CompanyAccountProfile both = completeProfile();
        both.setPanNumber("AAACA1234A");
        when(profiles.findById(company.getId())).thenReturn(Optional.of(both));
        ContractView v = service.create(orderWith("ACME", "TYPED-ON-THE-FORM", "pan", BillTo.RESELLER, " A@x.com; b@y.com ,a@x.com ", twoLines()), owner);
        assertEquals("PAN", v.customerTaxType(), "the user picks which of the company's numbers is printed");
        assertEquals("AAACA1234A", v.customerTaxId(), "the number is the company record's, not what the form carried");
        assertEquals("ACME", v.customerShortName());
        assertEquals(BillTo.RESELLER, v.billTo());
        assertEquals("a@x.com,b@y.com", v.ccEmails(), "lower case, no duplicates");
        assertThrows(IllegalArgumentException.class, () -> service.create(orderWith(null, null, null, null, "not an address", twoLines()), owner));
        assertThrows(IllegalArgumentException.class,
                () -> service.create(orderWith(null, null, null, null, "a@x.com,b@x.com,c@x.com,d@x.com,e@x.com,f@x.com", twoLines()), owner));
    }

    @Test
    void aDomainOfAnotherCompanyOrALostOneIsRefused() {
        CompanyDomain other = new CompanyDomain();
        other.setId(UUID.randomUUID());
        other.setCompanyId(UUID.randomUUID());
        other.setDomain("other.com");
        when(domains.findById(other.getId())).thenReturn(Optional.of(other));
        assertThrows(IllegalArgumentException.class,
                () -> service.create(order(List.of(plan(workspace, "1", SubscriptionPlan.M12, "900", null, other.getId()))), owner));

        domain.setStatus(CompanyDomain.Status.LOST);
        IllegalArgumentException e = assertThrows(IllegalArgumentException.class, () -> draft(twoLines()));
        assertTrue(e.getMessage().contains("lost"), e.getMessage());
    }

    @Test
    void aLostDomainThatAnExistingLineAlreadyUsesStaysWhenTheContractIsEdited() {
        Contract c = stored(draft(twoLines()));
        domain.setStatus(CompanyDomain.Status.LOST);
        service.update(c.getId(), order(twoLines()), owner);
        assertEquals(domain, stored().getLineItems().get(0).getDomain());
    }

    @Test
    void everyLineNeedsItsDomainToBeSubmitted() {
        service.create(order(List.of(line(workspace, "1", "1000"), plan(loss, "1", SubscriptionPlan.M12, "500", null, null))), owner);
        Contract c = stored();
        IllegalArgumentException e = assertThrows(IllegalArgumentException.class, () -> service.submit(c.getId(), owner));
        assertTrue(e.getMessage().contains("domain") && e.getMessage().contains("Loss leader"), e.getMessage());
    }

    @Test
    void aContractMadeByHandNeedsTheCompanyDetailsAndTheSigningAuthorityAndASystemDraftCannotMoveOnWithoutThem() {
        when(profiles.findById(any())).thenReturn(Optional.empty()); // a company with no legal details on record
        ContractRequest bare = new ContractRequest(ContractKind.ORDER, "Licence", company.getId(), null, ContractRegion.IND,
                "PSNB", ContractCurrency.INR, null, null, null,
                null, null, null, null, null, null, "Jane Doe", "jane@acme.com", null, null, null,
                null, null, null, null, null, null, null, null, null, twoLines(), null);
        String refused = assertThrows(IllegalArgumentException.class, () -> service.create(bare, owner)).getMessage();
        for (String needed : new String[] {"short name", "PAN or GST number", "address", "mobile number", "designation", "account manager"}) {
            assertTrue(refused.contains(needed), needed + " in: " + refused);
        }

        // the system may still make the draft for a deal, but it cannot be submitted until everything is filled in
        service.createDraftForDeal(bare, owner, owner, "made for a deal");
        Contract c = stored();
        String message = assertThrows(IllegalArgumentException.class, () -> service.submit(c.getId(), owner)).getMessage();
        for (String needed : new String[] {"company short name", "PAN or GST number", "customer company address", "mobile number", "designation"}) {
            assertTrue(message.contains(needed), needed + " in: " + message);
        }
        assertFalse(message.contains("customer company name"), "the name falls back to the company: " + message);
    }

    @Test
    void anOrderNeedsAProductAndASellingPriceToBeSubmitted() {
        service.create(order(List.of()), owner);
        Contract empty = stored();
        assertTrue(assertThrows(IllegalArgumentException.class, () -> service.submit(empty.getId(), owner)).getMessage().contains("product"));
        service.create(order(List.of(line(workspace, "1", "0"))), owner);
        Contract free = stored();
        assertTrue(assertThrows(IllegalArgumentException.class, () -> service.submit(free.getId(), owner)).getMessage().contains("selling price"));
    }

    @Test
    void submitMovesToPendingAndTellsTheApprover() {
        Contract c = stored(draft(twoLines()));
        ContractView v = service.submit(c.getId(), owner);
        assertEquals(ContractStatus.PENDING_APPROVAL, v.summary().status());
        verify(notifications).notify(eq(head), eq(owner), any());
        // the owner is not told about the contract they just submitted (their deal moving to Negotiation is a different note)
        verify(notifications, never()).notify(eq(owner), any(), org.mockito.ArgumentMatchers.argThat((NotificationService.Draft d) ->
                d.type() == com.econz.crm.notification.NotificationType.CONTRACT_SUBMITTED));
    }

    @Test
    void onlyAnApproverCanApproveOrReject() {
        Contract c = stored(draft(twoLines()));
        service.submit(c.getId(), owner);
        assertThrows(ForbiddenException.class, () -> service.approve(c.getId(), owner));
        assertThrows(ForbiddenException.class, () -> service.reject(c.getId(), "no", owner));
        assertEquals(ContractStatus.APPROVED, service.approve(c.getId(), head).summary().status());
    }

    @Test
    void rejectedContractKeepsTheReasonAndCanBeReopenedAndEdited() {
        Contract c = stored(draft(twoLines()));
        service.submit(c.getId(), owner);
        ContractView rejected = service.reject(c.getId(), "Wrong price", head);
        assertEquals("Wrong price", rejected.rejectionReason());
        assertTrue(rejected.canEdit());
        assertEquals(ContractStatus.DRAFT, service.reopen(c.getId(), owner).summary().status());
    }

    @Test
    void anApprovedContractCannotBeEdited() {
        Contract c = stored(draft(twoLines()));
        service.submit(c.getId(), owner);
        service.approve(c.getId(), head);
        assertThrows(IllegalArgumentException.class,
                () -> service.update(c.getId(), order(twoLines()), owner));
    }

    @Test
    void aCompletedContractCannotBeCancelled() {
        Contract c = stored(draft(twoLines()));
        c.setStatus(ContractStatus.COMPLETED);
        assertThrows(IllegalArgumentException.class, () -> service.cancel(c.getId(), null, head));
    }

    private Contract approved() {
        Contract c = stored(draft(twoLines()));
        service.submit(c.getId(), owner);
        service.approve(c.getId(), head);
        return c;
    }

    @Test
    void aSkippedRenewalIsWrittenOnTheTimeline() {
        Contract c = approved();
        when(renewals.createRenewals(any(), any())).thenReturn(new ContractRenewalService.Result(List.of(), false, "no email"));
        service.afterCompleted(c, head);
        verify(events, atLeastOnce()).save(org.mockito.ArgumentMatchers.argThat(e ->
                e.getEventType().equals("RENEWAL_DEAL_SKIPPED") && e.getDetail().contains("no email")));
    }

    @Test
    void onlyAContractAwaitingApprovalCanBeRejectedByAnApprover() {
        Contract c = approved();
        assertThrows(IllegalArgumentException.class, () -> service.reject(c.getId(), "changed my mind", head));
        assertTrue(ContractStatus.SENT_FOR_SIGNATURE.allowedNext().contains(ContractStatus.REJECTED), "the customer declining");
    }

    @Test
    void nothingCanBeCompletedWithoutBothSignatures() {
        for (ContractStatus s : new ContractStatus[] {ContractStatus.DRAFT, ContractStatus.APPROVED,
                ContractStatus.INTERNAL_SIGNED, ContractStatus.SENT_FOR_SIGNATURE}) {
            assertFalse(s.allowedNext().contains(ContractStatus.COMPLETED), s + " must not jump to completed");
        }
        assertTrue(ContractStatus.CUSTOMER_SIGNED.allowedNext().contains(ContractStatus.COMPLETED));
    }

    @Test
    void aContractTheUserCannotSeeLooksNotFound() {
        Contract c = stored(draft(twoLines()));
        when(access.canViewContract(any(), any())).thenReturn(false);
        User stranger = User.builder().id(UUID.randomUUID()).name("S").email("s@econz.net").build();
        assertThrows(ResourceNotFoundException.class, () -> service.get(c.getId(), stranger));
        // the Head of RevOps can open whatever is sent to them
        assertNotNull(service.get(c.getId(), head));
    }

    @Test
    void theCompanysAccountManagerCanOpenItsContracts() {
        Contract c = stored(draft(twoLines()));
        when(access.canViewContract(any(), any())).thenReturn(false);
        User manager = User.builder().id(UUID.randomUUID()).name("M").email("m@econz.net").build();
        assertThrows(ResourceNotFoundException.class, () -> service.get(c.getId(), manager));
        when(renewals.isManager(c, manager)).thenReturn(true);
        assertNotNull(service.get(c.getId(), manager));
    }

    @Test
    void ndaNeedsItsOwnTermsAndHasNoLines() {
        ContractRequest nda = new ContractRequest(ContractKind.NDA, "Mutual NDA", company.getId(), null,
                ContractRegion.US, null, ContractCurrency.USD, LocalDate.of(2026, 5, 1), null, null,
                null, null, null, null, null, null, "Jane Doe", "jane@acme.com", "+1 555 0100", "CFO", null,
                null, null, null, null, null, null, null, null, null, List.of(line(workspace, "1", "100")), null);
        ContractView v = service.create(nda, owner);
        assertTrue(v.summary().contractNumber().startsWith("NDA-US-"));
        assertTrue(v.lineItems().isEmpty());
        assertNull(v.summary().totalValue());
        Contract c = stored();
        assertThrows(IllegalArgumentException.class, () -> service.submit(c.getId(), owner));
    }

    @Test
    void statusMachineEndsAtCompletedAndCancelled() {
        assertTrue(ContractStatus.COMPLETED.allowedNext().isEmpty());
        assertTrue(ContractStatus.CANCELLED.allowedNext().isEmpty());
        assertTrue(ContractStatus.APPROVED.allowedNext().contains(ContractStatus.INTERNAL_SIGNED));
        assertFalse(ContractStatus.APPROVED.allowedNext().contains(ContractStatus.SENT_FOR_SIGNATURE));
        assertTrue(ContractStatus.INTERNAL_SIGNED.allowedNext().contains(ContractStatus.SENT_FOR_SIGNATURE));
    }

    // ─── Deal ↔ order ──────────────────────────────────────────────────────────

    private com.econz.crm.deal.Deal deal(String stage) {
        com.econz.crm.deal.Deal d = com.econz.crm.deal.Deal.builder().id(UUID.randomUUID()).dealName("Acme rollout").company(company)
                .dealStage(stage).amount(new BigDecimal("999")).currency("USD").dealOwner(owner).build();
        when(dealRepo.findById(d.getId())).thenReturn(Optional.of(d));
        when(access.canViewDeal(any(), any())).thenReturn(true);
        return d;
    }

    private ContractRequest orderForDeal(UUID dealId, ContractKind kind, List<LineItemRequest> lines) {
        return new ContractRequest(kind, "Annual licence", company.getId(), dealId, ContractRegion.IND,
                kind == ContractKind.ORDER ? "PSNB" : null, ContractCurrency.INR, null, null, null,
                null, null, "1 Main Road, Pune", "27ABCDE1234F1Z5", null, null, "Jane Doe", "jane@acme.com", "+91 9876543210", "CFO", null,
                null, null, null, null, null, "ACME", null, null, null, lines, null);
    }

    @Test
    void theDealTakesItsAmountsAndCurrencyFromItsOrder() {
        com.econz.crm.deal.Deal d = deal("Negotiation");
        service.create(orderForDeal(d.getId(), ContractKind.ORDER, twoLines()), owner);
        assertEquals(0, new BigDecimal("2300").compareTo(d.getAmount()));
        assertEquals(0, new BigDecimal("2300").compareTo(d.getTopLine()));
        Contract c = stored();
        assertEquals(0, c.getTotalValue().subtract(c.getTotalCost()).compareTo(d.getBottomLine()), "bottom line = value less cost");
        assertEquals("INR", d.getCurrency());
    }

    @Test
    void anOrderWithoutProductsLeavesTheDealAmountAlone() {
        com.econz.crm.deal.Deal d = deal("Negotiation");
        service.create(orderForDeal(d.getId(), ContractKind.ORDER, List.of()), owner);
        assertEquals(0, new BigDecimal("999").compareTo(d.getAmount()));
        assertEquals("USD", d.getCurrency());
    }

    private ContractRequest orderWithBusinessType(String dealType, String businessType, UUID dealId) {
        return new ContractRequest(ContractKind.ORDER, "Annual licence", company.getId(), dealId, ContractRegion.IND,
                dealType, ContractCurrency.INR, START, null, null,
                null, null, "1 Main Road, Pune", "27ABCDE1234F1Z5", null, null, "Jane Doe", "jane@acme.com", "+91 9876543210", "CFO", null,
                null, null, null, null, null, "ACME", null, null, null, twoLines(), null, businessType, null, null);
    }

    private com.econz.crm.deal.Deal dealMadeFor(Contract c) {
        assertNotNull(c.getDeal(), "every order has a deal");
        return c.getDeal();
    }

    @Test
    void anOrderMadeWithoutADealGetsOneAtLeadOwnedByTheOrderOwner() {
        service.create(orderWithBusinessType("PSNB", "Existing Business", null), owner);
        Contract c = stored();
        com.econz.crm.deal.Deal d = dealMadeFor(c);
        assertEquals("Annual licence", d.getDealName(), "named like the order");
        assertEquals("Lead", d.getDealStage(), "it moves to Negotiation when the contract is submitted");
        assertEquals("Existing Business", d.getDealType(), "the business type the user chose");
        assertEquals("Sales Pipeline", d.getPipeline());
        assertEquals(owner, d.getDealOwner());
        assertEquals(company, d.getCompany());
        assertEquals(START, d.getCloseDate(), "the order's start date");
        assertNotNull(d.getContractDraftCreatedAt(), "so that no second draft is made for it at Negotiation");
        assertEquals(0, new BigDecimal("2300").compareTo(d.getAmount()), "its amount follows the priced order");
    }

    @Test
    void theBusinessTypeDefaultsToNewAndARenewalIsAlwaysExisting() {
        service.create(orderWithBusinessType("PSNB", null, null), owner);
        assertEquals("New Business", stored().getDeal().getDealType());

        ContractDealType renewal = new ContractDealType();
        renewal.setCode("RENEWAL");
        renewal.setLabel("Renewal");
        renewal.setPartnerDiscount(new BigDecimal("10"));
        when(dealTypes.findById("RENEWAL")).thenReturn(Optional.of(renewal));
        service.create(orderWithBusinessType("RENEWAL", "New Business", null), owner);
        com.econz.crm.deal.Deal d = stored().getDeal();
        assertEquals("Existing Business", d.getDealType());
        assertEquals("Renewals", d.getPipeline());
    }

    @Test
    void anOrderThatIsSavedAgainWithoutADealKeepsItsDealAndDoesNotMakeAnother() {
        service.create(orderWithBusinessType("PSNB", "New Business", null), owner);
        Contract c = stored();
        com.econz.crm.deal.Deal first = dealMadeFor(c);
        service.update(c.getId(), orderWithBusinessType("PSNB", "Existing Business", null), owner);
        assertSame(first, c.getDeal(), "an order does not lose its deal");
        org.mockito.ArgumentCaptor<com.econz.crm.deal.Deal> saves = org.mockito.ArgumentCaptor.forClass(com.econz.crm.deal.Deal.class);
        verify(dealRepo, atLeastOnce()).save(saves.capture());
        assertEquals(1, new java.util.IdentityHashMap<>(saves.getAllValues().stream().collect(java.util.stream.Collectors.toMap(x -> x, x -> x, (x, y) -> x, java.util.IdentityHashMap::new))).size(),
                "saving the order again made no second deal");
    }

    @Test
    void anOrderLinkedToAnExistingDealDoesNotMakeANewOne() {
        com.econz.crm.deal.Deal d = deal("Lead");
        service.create(orderForDeal(d.getId(), ContractKind.ORDER, twoLines()), owner);
        assertSame(d, stored().getDeal());
        org.mockito.ArgumentCaptor<com.econz.crm.deal.Deal> saves = org.mockito.ArgumentCaptor.forClass(com.econz.crm.deal.Deal.class);
        verify(dealRepo, atLeastOnce()).save(saves.capture());
        assertTrue(saves.getAllValues().stream().allMatch(x -> x == d), "only the chosen deal was touched, no new one made");
    }

    @Test
    void theSigningAuthorityBecomesAContactOfTheOrdersDeal() {
        com.econz.crm.contact.Contact jane = com.econz.crm.contact.Contact.builder().id(UUID.randomUUID()).firstName("Jane").lastName("Doe").company(company).build();
        ContactRepository contacts = mock(ContactRepository.class);
        when(contacts.findById(jane.getId())).thenReturn(Optional.of(jane));
        OrderDealCreator creator = new OrderDealCreator(dealRepo, mock(com.econz.crm.ownership.OwnershipService.class),
                mock(com.econz.crm.outbox.OutboxService.class), mock(AuditLogService.class));
        Contract c = new Contract();
        c.setKind(ContractKind.ORDER);
        c.setTitle("Annual licence");
        c.setCompany(company);
        c.setOwner(owner);
        c.setCurrency(ContractCurrency.INR);
        c.setSignatoryContact(jane);
        com.econz.crm.deal.Deal d = creator.ensureDeal(c, "New Business", owner);
        assertEquals(1, d.getDealContacts().size());
        assertEquals(jane, d.getDealContacts().get(0).getContact());
        creator.ensureDeal(c, "New Business", owner);
        assertEquals(1, d.getDealContacts().size(), "never added twice");
    }

    @Test
    void anNdaIsNeverLinkedToADeal() {
        com.econz.crm.deal.Deal d = deal("Negotiation");
        ContractRequest nda = new ContractRequest(ContractKind.NDA, "Mutual NDA", company.getId(), d.getId(),
                ContractRegion.US, null, ContractCurrency.USD, LocalDate.of(2026, 5, 1), null, null,
                null, null, null, null, null, null, "Jane Doe", "jane@acme.com", "+1 555 0100", "CFO", null,
                null, null, null, null, null, null, null, null, null, List.of(), null);
        service.create(nda, owner);
        assertNull(stored().getDeal());
    }

    @Test
    void aDealHasOneOrderAtATime() {
        com.econz.crm.deal.Deal d = deal("Negotiation");
        Contract existing = new Contract();
        existing.setId(UUID.randomUUID());
        existing.setContractNumber("ORD-IN-2026-0007");
        when(contracts.findLiveOrdersOfDeal(d.getId())).thenReturn(List.of(existing));
        IllegalArgumentException ex = assertThrows(IllegalArgumentException.class,
                () -> service.create(orderForDeal(d.getId(), ContractKind.ORDER, twoLines()), owner));
        assertTrue(ex.getMessage().contains("ORD-IN-2026-0007"));
    }

    @Test
    void theDealStageFollowsTheOrderThroughSendingSigningAndDeclining() {
        com.econz.crm.deal.Deal d = deal("Negotiation");
        service.create(orderForDeal(d.getId(), ContractKind.ORDER, twoLines()), owner);
        Contract c = stored();

        c.setStatus(ContractStatus.PENDING_APPROVAL);
        service.changeStatus(c, ContractStatus.REJECTED, head, "internal");
        assertEquals("Negotiation", d.getDealStage(), "an internal rejection does not lose the deal");

        c.setStatus(ContractStatus.INTERNAL_SIGNED);
        service.changeStatus(c, ContractStatus.SENT_FOR_SIGNATURE, head, "sent");
        assertEquals("Contract Sent", d.getDealStage());

        service.changeStatus(c, ContractStatus.CHANGES_REQUESTED, null, "Customer", "comments");
        assertEquals("Negotiation", d.getDealStage());

        c.setStatus(ContractStatus.SENT_FOR_SIGNATURE);
        service.changeStatus(c, ContractStatus.REJECTED, null, "Customer", "declined");
        assertEquals("Closed Lost", d.getDealStage(), "the customer declining loses the deal");

        service.changeStatus(c, ContractStatus.DRAFT, owner, "reopened");
        assertEquals("Negotiation", d.getDealStage(), "reopening a declined order puts the deal back in negotiation");

        service.changeStatus(c, ContractStatus.CANCELLED, owner, "cancelled");
        assertEquals("Negotiation", d.getDealStage());

        c.setStatus(ContractStatus.CUSTOMER_SIGNED);
        service.changeStatus(c, ContractStatus.COMPLETED, null, "Customer", "signed");
        assertEquals("Closed Won", d.getDealStage());
        assertEquals(LocalDate.now(java.time.ZoneOffset.UTC), d.getCloseDate());
    }

    private Contract orderOnTwoDomains(CompanyDomain other) {
        other.setId(UUID.randomUUID());
        other.setCompanyId(company.getId());
        other.setDomain("acme.io");
        when(domains.findById(other.getId())).thenReturn(Optional.of(other));
        service.create(order(List.of(line(workspace, "2", "1800"), plan(loss, "1", SubscriptionPlan.M12, "500", null, other.getId()))), owner);
        Contract c = stored();
        when(contracts.findLiveOrdersOfDeal(any())).thenReturn(List.of(c));
        return c;
    }

    @Test
    void aLostDomainsProductsLeaveTheUnfinishedOrderAndItsTotalsFollow() {
        CompanyDomain other = new CompanyDomain();
        Contract c = orderOnTwoDomains(other);
        assertEquals(2, c.getLineItems().size());

        ContractService.DomainDrop drop = service.dropDomainFromOrderOfDeal(UUID.randomUUID(), other.getId(), owner, "acme.io was marked as lost");

        assertTrue(drop.removed());
        assertEquals(1, c.getLineItems().size());
        assertEquals("acme.com", c.getLineItems().get(0).getDomain().getDomain());
        assertEquals(0, new BigDecimal("1800.00").compareTo(c.getTotalValue()), "the total no longer counts the lost domain");
    }

    @Test
    void anOrderAlreadyWithApproversIsNotChangedWhenADomainIsLost() {
        CompanyDomain other = new CompanyDomain();
        Contract c = orderOnTwoDomains(other);
        c.setStatus(ContractStatus.PENDING_APPROVAL);

        ContractService.DomainDrop drop = service.dropDomainFromOrderOfDeal(UUID.randomUUID(), other.getId(), owner, "lost");

        assertTrue(drop.locked());
        assertFalse(drop.removed());
        assertEquals(2, c.getLineItems().size());
    }

    @Test
    void submittingTheContractForApprovalMovesItsDealToNegotiationButNeverPullsAWonDealBack() {
        com.econz.crm.deal.Deal d = deal("Qualified");
        service.create(orderForDeal(d.getId(), ContractKind.ORDER, twoLines()), owner);
        Contract c = stored();
        c.setStatus(ContractStatus.DRAFT);
        service.changeStatus(c, ContractStatus.PENDING_APPROVAL, owner, "submitted");
        assertEquals("Negotiation", d.getDealStage());

        com.econz.crm.deal.Deal won = deal("Closed Won");
        Contract other = new Contract();
        other.setId(UUID.randomUUID());
        other.setKind(ContractKind.ORDER);
        other.setContractNumber("ORD-IN-2026-0099");
        other.setCompany(company);
        other.setDeal(won);
        other.setStatus(ContractStatus.DRAFT);
        service.changeStatus(other, ContractStatus.PENDING_APPROVAL, owner, "submitted");
        assertEquals("Closed Won", won.getDealStage());
    }

    @Test
    void aDraftMadeByHandIsNotMarkedAutoCreatedAndOneMadeForADealIs() {
        service.create(order(twoLines()), owner);
        assertFalse(stored().isAutoCreated());

        ContractRequest req = order(twoLines());
        service.createDraftForDeal(req, owner, owner, "made for a deal");
        assertTrue(stored().isAutoCreated());
    }

    @Test
    void onlyAnUntouchedDraftIsDeletedWithItsDeal() {
        Contract empty = new Contract();
        empty.setId(UUID.randomUUID());
        empty.setContractNumber("ORD-IN-2026-0001");
        empty.setStatus(ContractStatus.DRAFT);
        assertTrue(service.deleteIfUntouchedDraft(empty, owner));
        verify(contracts).delete(empty);

        Contract withProducts = new Contract();
        withProducts.setStatus(ContractStatus.DRAFT);
        withProducts.getLineItems().add(new ContractLineItem());
        assertFalse(service.deleteIfUntouchedDraft(withProducts, owner));

        Contract submitted = new Contract();
        submitted.setStatus(ContractStatus.PENDING_APPROVAL);
        assertFalse(service.deleteIfUntouchedDraft(submitted, owner));
    }

    private LineItemRequest renewalLine(boolean renews, LocalDate renewalDate) {
        return new LineItemRequest(workspace.getId(), new BigDecimal("2"), SubscriptionPlan.M12, PaymentPlan.YEARLY, 30, domain.getId(),
                START, null, renewalDate, null, new BigDecimal("900"), renews);
    }

    @Test
    void aProductWithRenewalTurnedOffHasNoRenewalDateAndOneThatRenewsGetsADefault() {
        service.create(order(List.of(renewalLine(false, LocalDate.of(2027, 3, 1)))), owner);
        ContractLineItem off = stored().getLineItems().get(0);
        assertFalse(off.isRenewalEnabled());
        assertNull(off.getRenewalDate(), "no renewal date when the product is not considered for renewal");

        service.create(order(List.of(renewalLine(true, null))), owner);
        ContractLineItem on = stored().getLineItems().get(0);
        assertTrue(on.isRenewalEnabled());
        assertEquals(START.plusYears(1), on.getRenewalDate(), "a year after it starts unless a date was given");

        // a product built the old way (no choice given) still renews
        service.create(order(List.of(line(workspace, "2", "1800"))), owner);
        assertTrue(stored().getLineItems().get(0).isRenewalEnabled());
    }

    @Test
    void aOneTimeProductIsNeverConsideredForRenewal() {
        service.create(order(List.of(plan(oneTime, "1", SubscriptionPlan.ONE_TIME, "5000", null, domain.getId()))), owner);
        ContractLineItem l = stored().getLineItems().get(0);
        assertFalse(l.isRenewalEnabled());
        assertNull(l.getRenewalDate());
    }

    @Test
    void theSigningAuthorityOfADealsContractMustBeOneOfTheDealsContacts() {
        com.econz.crm.deal.Deal d = deal("Lead");
        com.econz.crm.contact.Contact onDeal = com.econz.crm.contact.Contact.builder().id(UUID.randomUUID()).firstName("Jane").lastName("Doe").company(company).build();
        com.econz.crm.contact.Contact other = com.econz.crm.contact.Contact.builder().id(UUID.randomUUID()).firstName("Joe").lastName("Bloggs").company(company).build();
        d.getDealContacts().add(com.econz.crm.deal.DealContact.builder().deal(d).contact(onDeal)
                .id(new com.econz.crm.deal.DealContactId(d.getId(), onDeal.getId())).build());
        ContactRepository contactsRepo = mock(ContactRepository.class);
        when(contactsRepo.findById(onDeal.getId())).thenReturn(Optional.of(onDeal));
        when(contactsRepo.findById(other.getId())).thenReturn(Optional.of(other));
        ContractService svc = new ContractService(contracts, events, dealTypes, skus, domains, renewals,
                new ContractDealSync(dealRepo, mock(AuditLogService.class), notifications),
                new OrderDealCreator(dealRepo, mock(com.econz.crm.ownership.OwnershipService.class),
                        mock(com.econz.crm.outbox.OutboxService.class), mock(AuditLogService.class)),
                lineRepo,
                mock(ContractFxService.class), documentService, profiles, companies, contactsRepo, dealRepo, users, rbac, access,
                mock(VisibilityScopeHelper.class), mock(com.econz.crm.contract.agreement.AgreementTemplateService.class), mock(AuditLogService.class), notifications, jdbc);

        ContractRequest withOther = new ContractRequest(ContractKind.ORDER, "Licence", company.getId(), d.getId(), ContractRegion.IND,
                "PSNB", ContractCurrency.INR, null, null, null, null, null, null, null, null, other.getId(), null, null, null, null, null,
                null, null, null, null, null, null, null, null, null, twoLines(), null);
        assertThrows(IllegalArgumentException.class, () -> svc.create(withOther, owner));

        ContractRequest withDealContact = new ContractRequest(ContractKind.ORDER, "Licence", company.getId(), d.getId(), ContractRegion.IND,
                "PSNB", ContractCurrency.INR, null, null, null, null, null, null, null, null, onDeal.getId(), null, "jane@acme.com", "+91 9876543210", "CFO", null,
                null, null, null, null, null, null, null, null, null, twoLines(), null);
        assertDoesNotThrow(() -> svc.create(withDealContact, owner));
    }

    private Contract stored() {
        org.mockito.ArgumentCaptor<Contract> cap = org.mockito.ArgumentCaptor.forClass(Contract.class);
        verify(contracts, atLeastOnce()).save(cap.capture());
        Contract c = cap.getAllValues().get(cap.getAllValues().size() - 1);
        when(contracts.findById(c.getId())).thenReturn(Optional.of(c));
        return c;
    }

    private Contract stored(ContractView ignored) {
        return stored();
    }

    private static <T> T eq(T value) { return org.mockito.ArgumentMatchers.eq(value); }

    // ─── The company's manager approves before RevOps ─────────────────────────

    private final User acctMgr = User.builder().id(UUID.randomUUID()).name("Account Mgr").email("am@econz.net").build();

    /** Owner and manager are ordinary people: they may edit and view, but they neither manage contracts nor approve. */
    private void ordinaryPeople() {
        when(rbac.hasPermission(any(User.class), anyString())).thenAnswer(i ->
                i.getArgument(0) == head || !("contract.manage".equals(i.getArgument(1)) || "contract.approve".equals(i.getArgument(1))));
        when(renewals.isManager(any(), eq(acctMgr))).thenReturn(true);
        when(renewals.approvalManager(any())).thenReturn(acctMgr);
    }

    @Test
    void aSubmittedContractWaitsForTheAccountManagerBeforeRevOps() {
        ordinaryPeople();
        Contract c = stored(draft(twoLines()));
        ContractView v = service.submit(c.getId(), owner);
        assertEquals(ContractStatus.PENDING_MANAGER_APPROVAL, v.summary().status());
        verify(notifications).notify(eq(acctMgr), eq(owner), any());
        verify(notifications, never()).notify(eq(head), any(), any());

        // RevOps cannot jump the queue and the owner cannot approve their own contract
        assertThrows(ForbiddenException.class, () -> service.approve(c.getId(), owner));
        ContractView afterManager = service.approve(c.getId(), acctMgr);
        assertEquals(ContractStatus.PENDING_APPROVAL, afterManager.summary().status());
        verify(notifications).notify(eq(head), eq(acctMgr), any());
        assertEquals(ContractStatus.APPROVED, service.approve(c.getId(), head).summary().status());
    }

    @Test
    void theManagerCanRejectAndTheOwnerCanReopen() {
        ordinaryPeople();
        Contract c = stored(draft(twoLines()));
        service.submit(c.getId(), owner);
        ContractView rejected = service.reject(c.getId(), "Price too low", acctMgr);
        assertEquals(ContractStatus.REJECTED, rejected.summary().status());
        assertEquals("Price too low", rejected.rejectionReason());
        assertEquals(ContractStatus.DRAFT, service.reopen(c.getId(), owner).summary().status());
    }

    @Test
    void theManagerCanSendItBackToDraft() {
        ordinaryPeople();
        Contract c = stored(draft(twoLines()));
        service.submit(c.getId(), owner);
        assertEquals(ContractStatus.DRAFT, service.reopen(c.getId(), acctMgr).summary().status());
    }

    @Test
    void aManagerWhoSendsItNeedsNoSeparateApproval() {
        ordinaryPeople();
        Contract c = stored(draft(twoLines()));
        when(access.canEditContract(any(), any())).thenReturn(true);
        assertEquals(ContractStatus.PENDING_APPROVAL, service.submit(c.getId(), acctMgr).summary().status());
        verify(notifications).notify(eq(head), eq(acctMgr), any());
    }

    @Test
    void withoutAManagerItGoesStraightToRevOpsAndTheDraftSaysSo() {
        Contract c = stored(draft(twoLines()));
        when(renewals.approvalManager(any())).thenReturn(null);
        when(renewals.missingManagerWarning(any())).thenReturn("This company has no account manager");
        assertEquals("This company has no account manager", service.get(c.getId(), owner).managerWarning());
        assertEquals(ContractStatus.PENDING_APPROVAL, service.submit(c.getId(), owner).summary().status());
        assertNull(service.get(c.getId(), owner).managerWarning(), "no warning once it is past the draft");
    }

    @Test
    void onlyThePeopleWhoseTurnItIsSeeItInTheirList() {
        ordinaryPeople();
        Contract c = stored(draft(twoLines()));
        service.submit(c.getId(), owner);
        when(contracts.findByStatusOrderByUpdatedAtAsc(ContractStatus.PENDING_MANAGER_APPROVAL)).thenReturn(List.of(c));
        assertEquals(1, service.awaitingManager(acctMgr).size());
        assertTrue(service.awaitingManager(owner).isEmpty());
    }

    // ─── Stopping a product's renewal, and the lock on a renewal contract ───────

    private Contract completedWithRenewal() {
        service.create(order(List.of(line(workspace, "2", "1800"))), owner);
        Contract c = stored();
        c.setStatus(ContractStatus.COMPLETED);
        c.getLineItems().forEach(l -> l.setId(UUID.randomUUID()));
        return c;
    }

    @Test
    void theCustomerNotRenewingAProductTurnsItsRenewalOffBeforeADealExists() {
        Contract c = completedWithRenewal();
        ContractLineItem l = c.getLineItems().get(0);
        assertTrue(l.isRenewalEnabled());

        service.stopRenewal(c.getId(), l.getId(), owner);

        assertFalse(l.isRenewalEnabled());
        assertNull(l.getRenewalDate());
        verify(events, atLeastOnce()).save(org.mockito.ArgumentMatchers.argThat(e -> e.getEventType().equals("RENEWAL_STOPPED")));
    }

    @Test
    void aProductWhoseRenewalDealExistsCannotBeStoppedThisWay() {
        Contract c = completedWithRenewal();
        ContractLineItem l = c.getLineItems().get(0);
        l.setRenewalDealId(UUID.randomUUID());
        assertThrows(ForbiddenException.class, () -> service.stopRenewal(c.getId(), l.getId(), owner),
                "nothing is waiting for a renewal deal any more: the renewal's own contract decides");
    }

    @Test
    void renewalsCanOnlyBeStoppedOnACompletedOrderByTheOwnerAManagerOrAnApprover() {
        Contract c = completedWithRenewal();
        assertTrue(service.canStopRenewal(owner, c));
        assertTrue(service.canStopRenewal(head, c));
        assertFalse(service.canStopRenewal(viewer, c));
        c.setStatus(ContractStatus.DRAFT);
        assertFalse(service.canStopRenewal(owner, c), "a draft is changed on its form");
    }

    private Contract renewalDraft() {
        service.create(order(List.of(line(workspace, "2", "1800"), line(loss, "1", "500"))), owner);
        Contract c = stored();
        c.setDealType("RENEWAL");
        com.econz.crm.deal.Deal d = deal("Lead");
        c.setDeal(d);
        when(lineRepo.existsByRenewalDealId(d.getId())).thenReturn(true);
        return c;
    }

    private ContractRequest renewalEdit(List<LineItemRequest> lines) {
        return new ContractRequest(ContractKind.ORDER, "Renewal", company.getId(), null, ContractRegion.IND, "RENEWAL", ContractCurrency.INR,
                null, null, null, null, null, "1 Main Road, Pune", "27ABCDE1234F1Z5", null, null, "Jane Doe", "jane@acme.com", "+91 9876543210", "CFO", null,
                null, null, null, null, null, "ACME", null, null, null, lines, null);
    }

    @Test
    void aRenewalKeepsItsProductsButQuantityAndPriceCanChange() {
        Contract c = renewalDraft();
        ContractDealType renewal = new ContractDealType();
        renewal.setCode("RENEWAL");
        renewal.setLabel("Renewal");
        renewal.setPartnerDiscount(new BigDecimal("5"));
        when(dealTypes.findById("RENEWAL")).thenReturn(Optional.of(renewal));
        assertTrue(service.renewalLocked(c));

        // same products, new quantity and price: fine
        assertDoesNotThrow(() -> service.update(c.getId(), renewalEdit(List.of(line(workspace, "5", "4000"), line(loss, "1", "500"))), owner));
        // dropping one product: fine
        assertDoesNotThrow(() -> service.update(c.getId(), renewalEdit(List.of(line(workspace, "5", "4000"))), owner));
    }

    @Test
    void aProductTakenOffARenewalIsMarkedDroppedOnTheOrderItCameFrom() {
        Contract renewal = renewalDraft();
        ContractDealType type = new ContractDealType();
        type.setCode("RENEWAL");
        type.setLabel("Renewal");
        type.setPartnerDiscount(new BigDecimal("5"));
        when(dealTypes.findById("RENEWAL")).thenReturn(Optional.of(type));
        Contract original = new Contract();
        original.setId(UUID.randomUUID());
        original.setContractNumber("ORD-IN-2026-0001");
        original.setStatus(ContractStatus.COMPLETED);
        ContractLineItem keptSource = sourceLine(original, workspace, START);
        ContractLineItem goneSource = sourceLine(original, loss, START);
        when(lineRepo.findByRenewalDealId(renewal.getDeal().getId())).thenReturn(List.of(keptSource, goneSource));

        service.update(renewal.getId(), renewalEdit(List.of(line(workspace, "2", "1800"))), owner); // the loss leader is not renewed

        assertTrue(keptSource.isRenewalEnabled(), "the product that stayed is still a renewal");
        assertFalse(goneSource.isRenewalEnabled(), "the product that was dropped is marked as not renewed");
        verify(events, atLeastOnce()).save(org.mockito.ArgumentMatchers.argThat(e -> e.getEventType().equals("RENEWAL_DROPPED")
                && e.getDetail().contains("ORD-IN-2026")));
    }

    private ContractLineItem sourceLine(Contract original, ProductSku sku, LocalDate renewalDate) {
        ContractLineItem l = new ContractLineItem();
        l.setId(UUID.randomUUID());
        l.setContract(original);
        l.setSkuId(sku.getId());
        l.setProductName(sku.getName());
        l.setSubscriptionPlan(SubscriptionPlan.M12);
        l.setDomain(domain);
        l.setRenewalDate(renewalDate);
        l.setRenewalEnabled(true);
        l.setRenewalDealId(UUID.randomUUID());
        return l;
    }

    @Test
    void aRenewalRefusesAnotherProductADifferentPlanOrNoProductAtAll() {
        Contract c = renewalDraft();
        String rule = "fixed";
        // a product that was not on the renewal
        assertTrue(assertThrows(IllegalArgumentException.class,
                () -> service.update(c.getId(), renewalEdit(List.of(line(workspace, "2", "1800"), line(monthly, "1", "100"))), owner)).getMessage().contains(rule));
        // another plan for the same product
        assertThrows(IllegalArgumentException.class,
                () -> service.update(c.getId(), renewalEdit(List.of(plan(workspace, "2", SubscriptionPlan.M24, "1800", null, domain.getId()))), owner));
        // everything removed: cancel the contract instead
        assertThrows(IllegalArgumentException.class, () -> service.update(c.getId(), renewalEdit(List.of()), owner));
    }
}

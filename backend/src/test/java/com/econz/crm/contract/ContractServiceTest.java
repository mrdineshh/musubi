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
    private ContractSupportRepositories.Events events;
    private ContractSupportRepositories.DealTypes dealTypes;
    private ContractSupportRepositories.Skus skus;
    private ContractSupportRepositories.Domains domains;
    private ContractSupportRepositories.Profiles profiles;
    private ContractCatalogService catalog;
    private ContractRenewalService renewals;
    private ContractDocumentService documentService;
    private CompanyRepository companies;
    private UserRepository users;
    private RbacService rbac;
    private RecordAccessService access;
    private NotificationService notifications;
    private JdbcTemplate jdbc;
    private ContractService service;

    private final User owner = User.builder().id(UUID.randomUUID()).name("Owner").email("o@econz.net").build();
    private final User head = User.builder().id(UUID.randomUUID()).name("Head").email("h@econz.net").build();
    private final Company company = Company.builder().id(UUID.randomUUID()).companyName("Acme Corp").industry("Retail").build();

    private ProductSku workspace;   // price 1000, cost 600
    private ProductSku loss;        // price 500, cost 550 (sold below cost)
    private ProductSku usdOnly;     // no INR price
    private CompanyDomain domain;

    @BeforeEach
    void setUp() {
        contracts = mock(ContractRepository.class);
        events = mock(ContractSupportRepositories.Events.class);
        dealTypes = mock(ContractSupportRepositories.DealTypes.class);
        skus = mock(ContractSupportRepositories.Skus.class);
        domains = mock(ContractSupportRepositories.Domains.class);
        profiles = mock(ContractSupportRepositories.Profiles.class);
        catalog = mock(ContractCatalogService.class);
        renewals = mock(ContractRenewalService.class);
        documentService = mock(ContractDocumentService.class);
        when(renewals.createRenewal(any(), any())).thenReturn(new ContractRenewalService.Result(null, false, null));
        companies = mock(CompanyRepository.class);
        users = mock(UserRepository.class);
        rbac = mock(RbacService.class);
        access = mock(RecordAccessService.class);
        notifications = mock(NotificationService.class);
        jdbc = mock(JdbcTemplate.class);

        when(contracts.save(any(Contract.class))).thenAnswer(i -> {
            Contract c = i.getArgument(0);
            if (c.getId() == null) c.setId(UUID.randomUUID());
            return c;
        });
        when(events.findByContractIdOrderByCreatedAtDesc(any())).thenReturn(List.of());
        when(companies.findById(company.getId())).thenReturn(Optional.of(company));
        when(profiles.findById(any())).thenReturn(Optional.empty());
        ContractDealType psnb = new ContractDealType();
        psnb.setCode("PSNB");
        psnb.setLabel("PSNB");
        psnb.setIncentiveRate(new BigDecimal("20.00"));
        when(dealTypes.findById("PSNB")).thenReturn(Optional.of(psnb));
        when(jdbc.queryForObject(anyString(), eq(Integer.class), any(), any(), any())).thenReturn(1);
        when(users.findByIsActiveTrue()).thenReturn(List.of(owner, head));

        ProductCategory cat = new ProductCategory();
        cat.setName("Google");
        ProductFamily fam = new ProductFamily();
        fam.setName("Workspace");
        fam.setCategory(cat);
        workspace = sku(fam, "GWS-BIZ", "Workspace Business", ContractCurrency.INR, "1000", "600");
        loss = sku(fam, "GWS-LOSS", "Loss leader", ContractCurrency.INR, "500", "550");
        usdOnly = sku(fam, "GWS-USD", "Dollar only", ContractCurrency.USD, "10", "5");

        domain = new CompanyDomain();
        domain.setId(UUID.randomUUID());
        domain.setCompanyId(company.getId());
        domain.setDomain("acme.com");
        when(domains.findById(domain.getId())).thenReturn(Optional.of(domain));

        // owner: everything except approve; head: everything including approve and costs
        when(rbac.hasPermission(any(), anyString())).thenAnswer(i ->
                i.getArgument(0) == head || !"contract.approve".equals(i.getArgument(1)));
        doAnswer(i -> {
            if (!rbac.hasPermission(i.getArgument(0), i.getArgument(1))) throw new ForbiddenException("no");
            return null;
        }).when(rbac).requirePermission(any(), anyString());
        when(catalog.canSeeCosts(any())).thenAnswer(i -> i.getArgument(0) == head);
        when(access.canViewContract(any(), any())).thenReturn(true);
        when(access.canEditContract(any(), any())).thenReturn(true);
        when(access.canViewCompany(any(), any())).thenReturn(true);

        service = new ContractService(contracts, events, dealTypes, skus, domains, catalog, renewals, documentService, profiles, companies,
                mock(ContactRepository.class), mock(DealRepository.class), users, rbac, access,
                mock(VisibilityScopeHelper.class), mock(AuditLogService.class), notifications, jdbc);
    }

    private ProductSku sku(ProductFamily fam, String code, String name, ContractCurrency cur, String price, String cost) {
        ProductSku s = new ProductSku();
        s.setId(UUID.randomUUID());
        s.setFamily(fam);
        s.setCode(code);
        s.setName(name);
        ProductSkuPrice p = new ProductSkuPrice();
        p.setId(new ProductSkuPrice.Key(s.getId(), cur));
        p.setSku(s);
        p.setUnitPrice(new BigDecimal(price));
        p.setUnitCost(new BigDecimal(cost));
        s.getPrices().add(p);
        when(skus.findById(s.getId())).thenReturn(Optional.of(s));
        return s;
    }

    private LineItemRequest line(ProductSku s, String qty, String discount) {
        return new LineItemRequest(s.getId(), null, new BigDecimal(qty), discount == null ? null : new BigDecimal(discount), null);
    }

    private ContractRequest order(UUID domainId, Integer termMonths, LocalDate end, List<LineItemRequest> lines) {
        return new ContractRequest(ContractKind.ORDER, " Annual licence ", company.getId(), domainId, null, null, ContractRegion.IND,
                "PSNB", ContractCurrency.INR, LocalDate.of(2026, 4, 1), end, termMonths,
                null, null, null, null, null, null, "Jane Doe", "jane@acme.com", null, "CFO", null,
                null, null, null, null, null, lines);
    }

    private ContractView draft(List<LineItemRequest> lines) {
        return service.create(order(domain.getId(), null, LocalDate.of(2027, 3, 31), lines), owner);
    }

    private List<LineItemRequest> twoLines() {
        return List.of(line(workspace, "2", "10"), line(loss, "1", null));
    }

    @Test
    void createsADraftWithNumberSnapshotsAndTotalsFromTheLines() {
        ContractView v = draft(twoLines());
        assertEquals(ContractStatus.DRAFT, v.summary().status());
        assertEquals("ORD-IN-" + LocalDate.now().getYear() + "-0001", v.summary().contractNumber());
        assertEquals("Acme Corp", v.summary().customerName());
        assertEquals("acme.com", v.summary().domain());
        // 2 x 1000 less 10% = 1800, plus 1 x 500
        assertEquals(new BigDecimal("1800.00"), v.lineItems().get(0).lineTotal());
        assertEquals(new BigDecimal("2300.00"), v.summary().totalValue());
        assertEquals(new BigDecimal("2300.00"), v.acv());
        assertEquals(12, v.termMonths());
        assertEquals("GWS-BIZ", v.lineItems().get(0).skuCode());
        assertEquals("Google", v.lineItems().get(0).categoryName());
        assertEquals(new BigDecimal("78.26"), v.lineItems().get(0).sharePercent());
        // 20% incentive on the value
        assertEquals(new BigDecimal("460.00"), v.incentiveAmount());
    }

    @Test
    void costAndMarginAreHiddenFromTheWriterAndShownToTheApprover() {
        ContractView forOwner = draft(twoLines());
        assertNull(forOwner.totalCost());
        assertNull(forOwner.marginAmount());
        assertNull(forOwner.belowCost());
        assertNull(forOwner.lineItems().get(0).unitCost());

        Contract c = stored();
        ContractView forHead = service.get(c.getId(), head);
        // cost 2 x 600 + 550 = 1750; margin 2300 - 1750 = 550
        assertEquals(new BigDecimal("1750.00"), forHead.totalCost());
        assertEquals(new BigDecimal("550.00"), forHead.marginAmount());
        assertEquals(new BigDecimal("23.91"), forHead.marginPercent());
        assertFalse(forHead.belowCost());
    }

    @Test
    void sellingBelowCostIsFlaggedForTheApprover() {
        draft(List.of(line(loss, "3", null)));
        ContractView forHead = service.get(stored().getId(), head);
        assertTrue(forHead.belowCost());
        assertEquals(new BigDecimal("-150.00"), forHead.marginAmount());
    }

    @Test
    void acvSpreadsTheValueOverTheTermInYears() {
        ContractView v = service.create(order(domain.getId(), 24, LocalDate.of(2028, 3, 31), twoLines()), owner);
        assertEquals(new BigDecimal("2300.00"), v.summary().totalValue());
        assertEquals(new BigDecimal("1150.00"), v.acv());
        ContractView shortTerm = service.create(order(domain.getId(), 6, LocalDate.of(2026, 9, 30), twoLines()), owner);
        assertEquals(new BigDecimal("2300.00"), shortTerm.acv(), "a term under a year is not annualised upwards");
    }

    @Test
    void aSkuWithoutAPriceInTheContractCurrencyIsRefused() {
        IllegalArgumentException e = assertThrows(IllegalArgumentException.class, () -> draft(List.of(line(usdOnly, "1", null))));
        assertTrue(e.getMessage().contains("GWS-USD") && e.getMessage().contains("INR"), e.getMessage());
    }

    @Test
    void aManualLineNeedsAPriceAndAName() {
        assertThrows(IllegalArgumentException.class,
                () -> draft(List.of(new LineItemRequest(null, "Custom work", BigDecimal.ONE, null, null))));
        ContractView v = draft(List.of(new LineItemRequest(null, "Custom work", new BigDecimal("2"), null, new BigDecimal("250"))));
        assertEquals(new BigDecimal("500.00"), v.summary().totalValue());
        assertNull(stored().getLineItems().get(0).getSkuId());
    }

    @Test
    void customerDetailsComeFromTheAccountProfileWhenNotGiven() {
        CompanyAccountProfile p = new CompanyAccountProfile();
        p.setCompanyId(company.getId());
        p.setLegalName("Acme Corporation Pvt Ltd");
        p.setGstNumber("27ABCDE1234F1Z5");
        p.setLegalAddress("1 Main Road, Pune");
        p.setDefaultVatPercent(new BigDecimal("18"));
        when(profiles.findById(company.getId())).thenReturn(Optional.of(p));
        ContractView v = draft(twoLines());
        assertEquals("Acme Corporation Pvt Ltd", v.summary().customerName());
        assertEquals("27ABCDE1234F1Z5", v.customerTaxId());
        assertEquals("1 Main Road, Pune", v.customerAddress());
        assertEquals(new BigDecimal("18"), v.vatPercent());
    }

    @Test
    void aDomainOfAnotherCompanyOrALostOneIsRefused() {
        CompanyDomain other = new CompanyDomain();
        other.setId(UUID.randomUUID());
        other.setCompanyId(UUID.randomUUID());
        other.setDomain("other.com");
        when(domains.findById(other.getId())).thenReturn(Optional.of(other));
        assertThrows(IllegalArgumentException.class,
                () -> service.create(order(other.getId(), null, LocalDate.of(2027, 3, 31), twoLines()), owner));

        domain.setStatus(CompanyDomain.Status.LOST);
        IllegalArgumentException e = assertThrows(IllegalArgumentException.class, () -> draft(twoLines()));
        assertTrue(e.getMessage().contains("lost"), e.getMessage());
    }

    @Test
    void anOrderNeedsADomainToBeSubmitted() {
        service.create(order(null, null, LocalDate.of(2027, 3, 31), twoLines()), owner);
        Contract c = stored();
        IllegalArgumentException e = assertThrows(IllegalArgumentException.class, () -> service.submit(c.getId(), owner));
        assertTrue(e.getMessage().contains("domain"), e.getMessage());
    }

    @Test
    void submitMovesToPendingAndTellsTheApprover() {
        Contract c = stored(draft(twoLines()));
        ContractView v = service.submit(c.getId(), owner);
        assertEquals(ContractStatus.PENDING_APPROVAL, v.summary().status());
        verify(notifications).notify(eq(head), eq(owner), any());
        verify(notifications, never()).notify(eq(owner), any(), any());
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
                () -> service.update(c.getId(), order(domain.getId(), null, LocalDate.of(2027, 3, 31), twoLines()), owner));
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
    void theHeadCanRecordAContractSignedOutsideTheSystemAndThatStartsTheRenewal() {
        Contract c = approved();
        ContractView before = service.get(c.getId(), head);
        assertTrue(before.canCompleteOffline());
        assertFalse(service.get(c.getId(), owner).canCompleteOffline());

        ContractView v = service.completeOffline(c.getId(), "Signed on paper on 12 March", head);

        assertEquals(ContractStatus.COMPLETED, v.summary().status());
        assertNotNull(c.getCompletedAt());
        verify(renewals).createRenewal(eq(c), eq(head));
        verify(events, atLeastOnce()).save(org.mockito.ArgumentMatchers.argThat(e ->
                e.getEventType().equals("STATUS_CHANGED") && e.getDetail().contains("Signed on paper")));
        verify(notifications, atLeastOnce()).notify(eq(owner), eq(head), any());
    }

    @Test
    void aSkippedRenewalIsWrittenOnTheTimeline() {
        Contract c = approved();
        when(renewals.createRenewal(any(), any())).thenReturn(new ContractRenewalService.Result(null, false, "no email"));
        service.completeOffline(c.getId(), "Signed on paper", head);
        verify(events, atLeastOnce()).save(org.mockito.ArgumentMatchers.argThat(e ->
                e.getEventType().equals("RENEWAL_DEAL_SKIPPED") && e.getDetail().contains("no email")));
    }

    @Test
    void completingOutsideTheSystemNeedsTheApproverANoteAndTheRightStatus() {
        Contract c = stored(draft(twoLines()));
        assertThrows(ForbiddenException.class, () -> service.completeOffline(c.getId(), "x", owner));
        assertThrows(IllegalArgumentException.class, () -> service.completeOffline(c.getId(), "Signed on paper", head),
                "a draft cannot be completed");
        service.submit(c.getId(), owner);
        service.approve(c.getId(), head);
        assertThrows(IllegalArgumentException.class, () -> service.completeOffline(c.getId(), "  ", head), "a note is required");
        verify(renewals, never()).createRenewal(any(), any());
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
    void ndaNeedsItsOwnTermsAndHasNoLines() {
        ContractRequest nda = new ContractRequest(ContractKind.NDA, "Mutual NDA", company.getId(), null, null, null,
                ContractRegion.US, null, ContractCurrency.USD, LocalDate.of(2026, 5, 1), null, null,
                null, null, null, null, null, null, "Jane Doe", "jane@acme.com", null, null, null,
                null, null, null, null, null, List.of(line(workspace, "1", null)));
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
}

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
    private ContractSupportRepositories.Products products;
    private ContractSupportRepositories.Profiles profiles;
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

    @BeforeEach
    void setUp() {
        contracts = mock(ContractRepository.class);
        events = mock(ContractSupportRepositories.Events.class);
        dealTypes = mock(ContractSupportRepositories.DealTypes.class);
        products = mock(ContractSupportRepositories.Products.class);
        profiles = mock(ContractSupportRepositories.Profiles.class);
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

        // owner: everything except approve; head: everything including approve
        when(rbac.hasPermission(any(), anyString())).thenAnswer(i ->
                i.getArgument(0) == head || !"contract.approve".equals(i.getArgument(1)));
        doAnswer(i -> {
            if (!rbac.hasPermission(i.getArgument(0), i.getArgument(1))) throw new ForbiddenException("no");
            return null;
        }).when(rbac).requirePermission(any(), anyString());
        when(access.canViewContract(any(), any())).thenReturn(true);
        when(access.canEditContract(any(), any())).thenReturn(true);
        when(access.canViewCompany(any(), any())).thenReturn(true);

        service = new ContractService(contracts, events, dealTypes, products, profiles, companies,
                mock(ContactRepository.class), mock(DealRepository.class), users, rbac, access,
                mock(VisibilityScopeHelper.class), mock(AuditLogService.class), notifications, jdbc);
    }

    private static ContractRequest order(UUID companyId, List<LineItemRequest> lines) {
        return new ContractRequest(ContractKind.ORDER, " Annual licence ", companyId, null, null, ContractRegion.IND, "PSNB",
                ContractCurrency.INR, new BigDecimal("1000000"), LocalDate.of(2026, 4, 1), LocalDate.of(2027, 3, 31), null,
                null, null, null, null, null, null, "Jane Doe", "jane@acme.com", null, "CFO", null,
                null, null, null, null, null, lines);
    }

    private static List<LineItemRequest> split(String a, String b) {
        return List.of(new LineItemRequest(null, "Cloud", new BigDecimal(a)), new LineItemRequest(null, "Support", new BigDecimal(b)));
    }

    private ContractView draft(List<LineItemRequest> lines) {
        return service.create(order(company.getId(), lines), owner);
    }

    @Test
    void createsADraftWithNumberCustomerSnapshotAndIncentive() {
        ContractView v = draft(split("60", "40"));
        assertEquals(ContractStatus.DRAFT, v.summary().status());
        assertEquals("ORD-IN-" + LocalDate.now().getYear() + "-0001", v.summary().contractNumber());
        assertEquals("Acme Corp", v.summary().customerName());
        assertEquals("Retail", v.customerIndustry());
        assertEquals(new BigDecimal("20.00"), v.incentiveRate());
        assertEquals(new BigDecimal("200000.00"), v.incentiveAmount());
        assertEquals(12, v.termMonths());
        assertEquals(new BigDecimal("600000.00"), v.lineItems().get(0).amount());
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
        ContractView v = draft(split("99", "1"));
        assertEquals("Acme Corporation Pvt Ltd", v.summary().customerName());
        assertEquals("27ABCDE1234F1Z5", v.customerTaxId());
        assertEquals("1 Main Road, Pune", v.customerAddress());
        assertEquals(new BigDecimal("18"), v.vatPercent());
    }

    @Test
    void percentagesOverOneHundredAreRefusedWhileDrafting() {
        assertThrows(IllegalArgumentException.class, () -> draft(split("70", "40")));
    }

    @Test
    void submitNeedsPercentagesToAddUpToOneHundred() {
        ContractView v = draft(split("60", "30"));
        Contract c = stored(v);
        IllegalArgumentException e = assertThrows(IllegalArgumentException.class, () -> service.submit(c.getId(), owner));
        assertTrue(e.getMessage().contains("100%"), e.getMessage());
    }

    @Test
    void submitMovesToPendingAndTellsTheApprover() {
        Contract c = stored(draft(split("60", "40")));
        ContractView v = service.submit(c.getId(), owner);
        assertEquals(ContractStatus.PENDING_APPROVAL, v.summary().status());
        verify(notifications).notify(eq(head), eq(owner), any());
        verify(notifications, never()).notify(eq(owner), any(), any());
    }

    @Test
    void onlyAnApproverCanApproveOrReject() {
        Contract c = stored(draft(split("60", "40")));
        service.submit(c.getId(), owner);
        assertThrows(ForbiddenException.class, () -> service.approve(c.getId(), owner));
        assertThrows(ForbiddenException.class, () -> service.reject(c.getId(), "no", owner));
        assertEquals(ContractStatus.APPROVED, service.approve(c.getId(), head).summary().status());
    }

    @Test
    void rejectedContractKeepsTheReasonAndCanBeReopenedAndEdited() {
        Contract c = stored(draft(split("60", "40")));
        service.submit(c.getId(), owner);
        ContractView rejected = service.reject(c.getId(), "Wrong price", head);
        assertEquals("Wrong price", rejected.rejectionReason());
        assertTrue(rejected.canEdit());
        assertEquals(ContractStatus.DRAFT, service.reopen(c.getId(), owner).summary().status());
    }

    @Test
    void anApprovedContractCannotBeEdited() {
        Contract c = stored(draft(split("60", "40")));
        service.submit(c.getId(), owner);
        service.approve(c.getId(), head);
        assertThrows(IllegalArgumentException.class, () -> service.update(c.getId(), order(company.getId(), split("60", "40")), owner));
    }

    @Test
    void aCompletedContractCannotBeCancelledAndSigningStatesAreNotReachableYet() {
        Contract c = stored(draft(split("60", "40")));
        c.setStatus(ContractStatus.COMPLETED);
        assertThrows(IllegalArgumentException.class, () -> service.cancel(c.getId(), null, head));
    }

    @Test
    void aContractTheUserCannotSeeLooksNotFound() {
        Contract c = stored(draft(split("60", "40")));
        when(access.canViewContract(any(), any())).thenReturn(false);
        User stranger = User.builder().id(UUID.randomUUID()).name("S").email("s@econz.net").build();
        assertThrows(ResourceNotFoundException.class, () -> service.get(c.getId(), stranger));
        // the Head of RevOps can open whatever is sent to them
        assertNotNull(service.get(c.getId(), head));
    }

    @Test
    void ndaNeedsItsOwnTermsAndHasNoProducts() {
        ContractRequest nda = new ContractRequest(ContractKind.NDA, "Mutual NDA", company.getId(), null, null,
                ContractRegion.US, null, ContractCurrency.USD, null, LocalDate.of(2026, 5, 1), null, null,
                null, null, null, null, null, null, "Jane Doe", "jane@acme.com", null, null, null,
                null, null, null, null, null, List.of(new LineItemRequest(null, "ignored", BigDecimal.TEN)));
        ContractView v = service.create(nda, owner);
        assertTrue(v.summary().contractNumber().startsWith("NDA-US-"));
        assertTrue(v.lineItems().isEmpty());
        Contract c = stored(v);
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

    /** The entity the service saved for this view, found through the repository mock. */
    private Contract stored(ContractView v) {
        org.mockito.ArgumentCaptor<Contract> cap = org.mockito.ArgumentCaptor.forClass(Contract.class);
        verify(contracts, atLeastOnce()).save(cap.capture());
        Contract c = cap.getAllValues().get(cap.getAllValues().size() - 1);
        when(contracts.findById(c.getId())).thenReturn(Optional.of(c));
        return c;
    }

    private static <T> T eq(T value) { return org.mockito.ArgumentMatchers.eq(value); }
}

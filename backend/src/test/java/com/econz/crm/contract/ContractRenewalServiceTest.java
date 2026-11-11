package com.econz.crm.contract;

import com.econz.crm.audit.AuditLogService;
import com.econz.crm.company.Company;
import com.econz.crm.contact.Contact;
import com.econz.crm.contact.ContactRepository;
import com.econz.crm.deal.Deal;
import com.econz.crm.deal.DealRepository;
import com.econz.crm.notification.NotificationService;
import com.econz.crm.outbox.OutboxService;
import com.econz.crm.ownership.OwnershipService;
import com.econz.crm.user.User;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class ContractRenewalServiceTest {

    private ContractSupportRepositories.AccountTeam team;
    private ContactRepository contacts;
    private DealRepository deals;
    private OwnershipService ownership;
    private NotificationService notifications;
    private ContractRenewalService service;

    private final User contractOwner = User.builder().id(UUID.randomUUID()).name("Owner").email("o@econz.net").build();
    private final User accountMgr = User.builder().id(UUID.randomUUID()).name("Account").email("a@econz.net").build();
    private final User renewalMgr = User.builder().id(UUID.randomUUID()).name("Renewal").email("r@econz.net").build();
    private final User actor = User.builder().id(UUID.randomUUID()).name("Head").email("h@econz.net").build();
    private final Company company = Company.builder().id(UUID.randomUUID()).companyName("Acme Corp").build();
    private final List<CompanyAccountTeamMember> members = new ArrayList<>();

    @BeforeEach
    void setUp() {
        team = mock(ContractSupportRepositories.AccountTeam.class);
        contacts = mock(ContactRepository.class);
        deals = mock(DealRepository.class);
        ownership = mock(OwnershipService.class);
        notifications = mock(NotificationService.class);
        when(team.findByCompanyId(company.getId())).thenReturn(members);
        when(contacts.findByEmailIgnoreCase(any())).thenReturn(Optional.empty());
        when(contacts.save(any(Contact.class))).thenAnswer(i -> {
            Contact c = i.getArgument(0);
            c.setId(UUID.randomUUID());
            return c;
        });
        when(deals.save(any(Deal.class))).thenAnswer(i -> {
            Deal d = i.getArgument(0);
            d.setId(UUID.randomUUID());
            return d;
        });
        service = new ContractRenewalService(team, contacts, deals, ownership, notifications,
                mock(OutboxService.class), mock(AuditLogService.class));
    }

    private void member(AccountTeamRole role, User user) {
        CompanyAccountTeamMember m = new CompanyAccountTeamMember();
        m.setCompanyId(company.getId());
        m.setRole(role);
        m.setUser(user);
        members.add(m);
    }

    private Contract order() {
        Contract c = new Contract();
        c.setId(UUID.randomUUID());
        c.setContractNumber("ORD-IN-2026-0001");
        c.setKind(ContractKind.ORDER);
        c.setCompany(company);
        c.setOwner(contractOwner);
        c.setCustomerName("Acme Corp");
        CompanyDomain d = new CompanyDomain();
        d.setId(UUID.randomUUID());
        d.setCompanyId(company.getId());
        d.setDomain("acme.com");
        c.setDomain(d);
        c.setCurrency(ContractCurrency.INR);
        c.setDealType("PSNB");
        c.setTotalValue(new BigDecimal("2400000.00"));
        c.setAcv(new BigDecimal("1200000.00"));
        c.setStartDate(LocalDate.of(2025, 4, 1));
        c.setEndDate(LocalDate.of(2027, 3, 31));
        c.setSignatoryName("Jane Q Doe");
        c.setSignatoryEmail("Jane@Acme.com");
        c.setSignatoryPhone("999");
        c.setSignatoryDesignation("CFO");
        return c;
    }

    @Test
    void createsTheRenewalDealFromTheOrderAndOwnedByTheRenewalManager() {
        member(AccountTeamRole.ACCOUNT_MANAGER, accountMgr);
        member(AccountTeamRole.RENEWAL_MANAGER, renewalMgr);
        Contract c = order();

        ContractRenewalService.Result r = service.createRenewal(c, actor);

        Deal d = r.deal();
        assertNotNull(d);
        assertEquals("Acme Corp - acme.com renewal 2027", d.getDealName());
        assertEquals(new BigDecimal("1200000.00"), d.getAmount(), "amount is the ACV");
        assertEquals(LocalDate.of(2027, 3, 31), d.getCloseDate(), "close date is the end of the term");
        assertEquals(renewalMgr, d.getDealOwner());
        assertEquals("Existing Business", d.getDealType());
        assertEquals("INR", d.getCurrency());
        assertEquals(1, d.getDealContacts().size());
        assertEquals(d.getId(), c.getRenewalDealId());
        verify(notifications).notify(eq(renewalMgr), eq(actor), any());
        verify(ownership).recordInitialOwnership(eq("DEAL"), eq(d.getId()), eq(renewalMgr), eq(actor));
    }

    @Test
    void createsAContactFromTheTypedSigningAuthorityWhenNoneExists() {
        Contract c = order();
        ContractRenewalService.Result r = service.createRenewal(c, actor);

        assertTrue(r.contactCreated());
        ArgumentCaptor<Contact> cap = ArgumentCaptor.forClass(Contact.class);
        verify(contacts).save(cap.capture());
        Contact made = cap.getValue();
        assertEquals("Jane", made.getFirstName());
        assertEquals("Q Doe", made.getLastName());
        assertEquals("jane@acme.com", made.getEmail());
        assertEquals("CFO", made.getJobTitle());
        assertEquals(company, made.getCompany());
        assertSame(made, c.getSignatoryContact(), "the order now points at the contact");
    }

    @Test
    void aSingleWordNameStillMakesAValidContact() {
        Contract c = order();
        c.setSignatoryName("Madonna");
        service.createRenewal(c, actor);
        ArgumentCaptor<Contact> cap = ArgumentCaptor.forClass(Contact.class);
        verify(contacts).save(cap.capture());
        assertEquals("Madonna", cap.getValue().getFirstName());
        assertEquals("-", cap.getValue().getLastName());
    }

    @Test
    void reusesAContactWithTheSameEmailInTheSameCompany() {
        Contact existing = Contact.builder().id(UUID.randomUUID()).email("jane@acme.com").company(company).build();
        when(contacts.findByEmailIgnoreCase("jane@acme.com")).thenReturn(Optional.of(existing));
        Contract c = order();

        ContractRenewalService.Result r = service.createRenewal(c, actor);

        assertFalse(r.contactCreated());
        verify(contacts, never()).save(any(Contact.class));
        assertSame(existing, c.getSignatoryContact());
        assertNotNull(r.deal());
    }

    @Test
    void usesTheContactChosenOnTheOrderWithoutLookingAnyoneUp() {
        Contact chosen = Contact.builder().id(UUID.randomUUID()).email("x@acme.com").company(company).build();
        Contract c = order();
        c.setSignatoryContact(chosen);
        ContractRenewalService.Result r = service.createRenewal(c, actor);
        assertNotNull(r.deal());
        verify(contacts, never()).findByEmailIgnoreCase(any());
        verify(contacts, never()).save(any(Contact.class));
    }

    @Test
    void anEmailThatBelongsToAnotherCompanyMakesNoDealAndSaysWhy() {
        Company other = Company.builder().id(UUID.randomUUID()).companyName("Other").build();
        Contact elsewhere = Contact.builder().id(UUID.randomUUID()).email("jane@acme.com").company(other).build();
        when(contacts.findByEmailIgnoreCase("jane@acme.com")).thenReturn(Optional.of(elsewhere));
        Contract c = order();

        ContractRenewalService.Result r = service.createRenewal(c, actor);

        assertNull(r.deal());
        assertTrue(r.reason().contains("another company"), r.reason());
        verify(deals, never()).save(any(Deal.class));
        assertNull(c.getRenewalDealId());
    }

    @Test
    void noEmailAndNoContactMeansNoDeal() {
        Contract c = order();
        c.setSignatoryEmail(" ");
        ContractRenewalService.Result r = service.createRenewal(c, actor);
        assertNull(r.deal());
        assertNotNull(r.reason());
    }

    @Test
    void neverMakesTheRenewalTwice() {
        Contract c = order();
        c.setRenewalDealId(UUID.randomUUID());
        ContractRenewalService.Result r = service.createRenewal(c, actor);
        assertNull(r.deal());
        assertNull(r.reason());
        verify(deals, never()).save(any(Deal.class));
    }

    @Test
    void ndasAndOrdersWithoutADomainHaveNoRenewal() {
        Contract nda = order();
        nda.setKind(ContractKind.NDA);
        assertNull(service.createRenewal(nda, actor).deal());
        Contract noDomain = order();
        noDomain.setDomain(null);
        assertNull(service.createRenewal(noDomain, actor).deal());
        verify(deals, never()).save(any(Deal.class));
    }

    @Test
    void ownerFallsBackFromRenewalManagerToAccountManagerToTheContractOwner() {
        Contract c = order();
        assertEquals(contractOwner, service.renewalOwner(c));
        member(AccountTeamRole.ACCOUNT_MANAGER, accountMgr);
        assertEquals(accountMgr, service.renewalOwner(c));
        member(AccountTeamRole.RENEWAL_MANAGER, renewalMgr);
        assertEquals(renewalMgr, service.renewalOwner(c));
    }

    @Test
    void anInactiveManagerIsSkipped() {
        User gone = User.builder().id(UUID.randomUUID()).name("Gone").email("g@econz.net").isActive(false).build();
        member(AccountTeamRole.RENEWAL_MANAGER, gone);
        member(AccountTeamRole.ACCOUNT_MANAGER, accountMgr);
        assertEquals(accountMgr, service.renewalOwner(order()));
    }

    @Test
    void theManagerForTheEmailCopyDependsOnTheKindOfDeal() {
        member(AccountTeamRole.ACCOUNT_MANAGER, accountMgr);
        member(AccountTeamRole.RENEWAL_MANAGER, renewalMgr);
        Contract renewal = order();
        renewal.setDealType("RENEWAL");
        assertEquals(renewalMgr, service.managerFor(renewal));
        Contract psnb = order();
        psnb.setDealType("PSNB");
        assertEquals(accountMgr, service.managerFor(psnb));
    }
}

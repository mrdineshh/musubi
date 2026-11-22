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

    private CompanyAccountTeamRepository team;
    private ContactRepository contacts;
    private DealRepository deals;
    private OwnershipService ownership;
    private NotificationService notifications;
    private ContractRenewalService service;
    private ContractRepository contracts;

    private final User contractOwner = User.builder().id(UUID.randomUUID()).name("Owner").email("o@econz.net").build();
    private final User accountMgr = User.builder().id(UUID.randomUUID()).name("Account").email("a@econz.net").build();
    private final User renewalMgr = User.builder().id(UUID.randomUUID()).name("Renewal").email("r@econz.net").build();
    private final User actor = User.builder().id(UUID.randomUUID()).name("Head").email("h@econz.net").build();
    private final Company company = Company.builder().id(UUID.randomUUID()).companyName("Acme Corp").build();
    private final List<CompanyAccountTeamMember> members = new ArrayList<>();

    @BeforeEach
    void setUp() {
        team = mock(CompanyAccountTeamRepository.class);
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
        contracts = mock(ContractRepository.class);
        service = new ContractRenewalService(team, contacts, new com.econz.crm.contact.InternalContactPolicy("econz.net"), deals, ownership, notifications,
                mock(OutboxService.class), mock(AuditLogService.class), mock(org.springframework.context.ApplicationEventPublisher.class), contracts);
    }

    private void member(AccountTeamRole role, User user) {
        CompanyAccountTeamMember m = new CompanyAccountTeamMember();
        m.setCompanyId(company.getId());
        m.setRole(role);
        m.setUser(user);
        members.add(m);
    }

    /** The day the renewals are made: both Apr and Oct 2027 renewals are within 60 days of it (or past). */
    private static final LocalDate TODAY = LocalDate.of(2027, 10, 1);

    private CompanyDomain domain(String name) {
        CompanyDomain d = new CompanyDomain();
        d.setId(UUID.randomUUID());
        d.setCompanyId(company.getId());
        d.setDomain(name);
        return d;
    }

    /** A line selling for the given amount over 12 months (annual value = the amount), renewing on the given date. */
    private ContractLineItem line(String product, SubscriptionPlan plan, CompanyDomain domain, String selling, LocalDate renewal) {
        ContractLineItem l = new ContractLineItem();
        l.setId(UUID.randomUUID());
        l.setProductName(product);
        l.setSubscriptionPlan(plan);
        l.setDomain(domain);
        l.setLineTotal(new BigDecimal(selling));
        l.setTermMonths(plan.recurring() ? 12 : null);
        l.setStartDate(LocalDate.of(2026, 4, 1));
        l.setEndDate(plan.recurring() ? LocalDate.of(2027, 3, 31) : null);
        l.setRenewalDate(renewal);
        l.setRenewalEnabled(plan.recurring() && renewal != null);
        return l;
    }

    private Contract order() {
        Contract c = new Contract();
        c.setId(UUID.randomUUID());
        c.setContractNumber("ORD-IN-2026-0001");
        c.setKind(ContractKind.ORDER);
        c.setCompany(company);
        c.setOwner(contractOwner);
        c.setCustomerName("Acme Corp");
        c.setCurrency(ContractCurrency.INR);
        c.setDealType("PSNB");
        c.setSignatoryName("Jane Q Doe");
        c.setSignatoryEmail("Jane@Acme.com");
        c.setSignatoryPhone("999");
        c.setSignatoryDesignation("CFO");
        c.getLineItems().add(line("Workspace", SubscriptionPlan.M12, domain("acme.com"), "1200000.00", LocalDate.of(2027, 4, 1)));
        c.getLineItems().add(line("Security", SubscriptionPlan.M12, domain("acme.io"), "300000.00", LocalDate.of(2027, 10, 1)));
        return c;
    }

    @Test
    void createsOneRenewalDealPerRecurringLineOwnedByTheAccountManager() {
        member(AccountTeamRole.ACCOUNT_MANAGER, accountMgr);
        Contract c = order();
        c.getLineItems().add(line("Setup", SubscriptionPlan.ONE_TIME, c.getLineItems().get(0).getDomain(), "50000.00", null));

        ContractRenewalService.Result r = service.createRenewals(c, actor, TODAY);

        assertEquals(2, r.deals().size(), "the one-time setup has no renewal");
        Deal first = r.deals().get(0);
        assertEquals("Acme Corp - acme.com - Workspace renewal 2027", first.getDealName());
        assertEquals(new BigDecimal("1200000.00"), first.getAmount(), "amount is the line's annual value");
        assertEquals(LocalDate.of(2027, 4, 1), first.getCloseDate(), "close date is the line's renewal date");
        assertEquals(accountMgr, first.getDealOwner());
        assertEquals("Existing Business", first.getDealType());
        assertEquals("INR", first.getCurrency());
        assertEquals(1, first.getDealContacts().size());
        Deal second = r.deals().get(1);
        assertEquals("Acme Corp - acme.io - Security renewal 2027", second.getDealName());
        assertEquals(LocalDate.of(2027, 10, 1), second.getCloseDate());

        assertEquals(first.getId(), c.getLineItems().get(0).getRenewalDealId());
        assertEquals(second.getId(), c.getLineItems().get(1).getRenewalDealId());
        assertNull(c.getLineItems().get(2).getRenewalDealId());
        verify(notifications, times(2)).notify(eq(accountMgr), eq(actor), any());
        verify(ownership).recordInitialOwnership(eq("DEAL"), eq(first.getId()), eq(accountMgr), eq(actor));
        verify(ownership).recordInitialOwnership(eq("DEAL"), eq(second.getId()), eq(accountMgr), eq(actor));
    }

    @Test
    void productsOfOneDomainThatRenewOnTheSameDayShareOneRenewalDeal() {
        member(AccountTeamRole.ACCOUNT_MANAGER, accountMgr);
        Contract c = order();
        // the second product moves onto the first one's domain and date
        c.getLineItems().get(1).setDomain(c.getLineItems().get(0).getDomain());
        c.getLineItems().get(1).setRenewalDate(LocalDate.of(2027, 4, 1));

        ContractRenewalService.Result r = service.createRenewals(c, actor, TODAY);

        assertEquals(1, r.deals().size(), "one deal for the domain on that day");
        Deal d = r.deals().get(0);
        assertEquals("Acme Corp - acme.com - renewal 01 Apr 2027", d.getDealName());
        assertEquals(0, new BigDecimal("1500000.00").compareTo(d.getAmount()), "the yearly total of both products");
        assertEquals("Renewals", d.getPipeline());
        assertEquals(d.getId(), c.getLineItems().get(0).getRenewalDealId());
        assertEquals(d.getId(), c.getLineItems().get(1).getRenewalDealId(), "both lines point at the same deal");
        verify(notifications, times(1)).notify(eq(accountMgr), eq(actor), any());
    }

    @Test
    void productsOnDifferentDomainsGetTheirOwnDealEvenOnTheSameDay() {
        member(AccountTeamRole.ACCOUNT_MANAGER, accountMgr);
        Contract c = order();
        c.getLineItems().get(1).setRenewalDate(LocalDate.of(2027, 4, 1)); // acme.com and acme.io, same day

        ContractRenewalService.Result r = service.createRenewals(c, actor, TODAY);

        assertEquals(2, r.deals().size(), "a lost domain must be able to close its own deal");
        assertNotEquals(c.getLineItems().get(0).getRenewalDealId(), c.getLineItems().get(1).getRenewalDealId());
    }

    @Test
    void aRenewalDealIsMadeSixtyDaysBeforeTheRenewalDateNotBefore() {
        member(AccountTeamRole.ACCOUNT_MANAGER, accountMgr);
        Contract c = order(); // renewals on 1 Apr 2027 and 1 Oct 2027

        assertTrue(service.createRenewals(c, actor, LocalDate.of(2027, 1, 1)).deals().isEmpty(), "three months ahead: too early");
        assertNull(c.getLineItems().get(0).getRenewalDealId());

        assertEquals(1, service.createRenewals(c, actor, LocalDate.of(2027, 2, 1)).deals().size(), "59 days ahead: the April renewal is due");
        assertNotNull(c.getLineItems().get(0).getRenewalDealId());
        assertNull(c.getLineItems().get(1).getRenewalDealId(), "the October one is not due yet");
    }

    @Test
    void aProductWithRenewalTurnedOffNeverGetsARenewalDeal() {
        member(AccountTeamRole.ACCOUNT_MANAGER, accountMgr);
        Contract c = order();
        c.getLineItems().get(1).setRenewalEnabled(false);
        c.getLineItems().get(1).setRenewalDate(null);

        ContractRenewalService.Result r = service.createRenewals(c, actor, TODAY);

        assertEquals(1, r.deals().size());
        assertNull(c.getLineItems().get(1).getRenewalDealId());
    }

    @Test
    void theDailyJobMakesTheDealsThatHaveComeDueForCompletedOrders() {
        member(AccountTeamRole.ACCOUNT_MANAGER, accountMgr);
        Contract c = order();
        c.setOwner(contractOwner);
        // due when the job runs: the renewal date of the first product is moved to 30 days from now
        c.getLineItems().get(0).setRenewalDate(LocalDate.now(java.time.ZoneOffset.UTC).plusDays(30));
        when(contracts.findCompletedWithRenewalsDue(any())).thenReturn(List.of(c));

        int made = service.createDueRenewalDeals();

        assertEquals(1, made);
        assertNotNull(c.getLineItems().get(0).getRenewalDealId());
        verify(contracts).save(c);
    }

    @Test
    void aProductWhoseDomainIsLostIsNotRenewed() {
        member(AccountTeamRole.ACCOUNT_MANAGER, accountMgr);
        Contract c = order();
        c.getLineItems().get(1).getDomain().setStatus(CompanyDomain.Status.LOST);

        ContractRenewalService.Result r = service.createRenewals(c, actor, TODAY);

        assertEquals(1, r.deals().size());
        assertEquals("Acme Corp - acme.com - Workspace renewal 2027", r.deals().get(0).getDealName());
        assertNull(c.getLineItems().get(1).getRenewalDealId());
    }

    @Test
    void aLongerPlanIsPricedPerYearSoTheRenewalDealCarriesTheLineTotal() {
        Contract c = order();
        ContractLineItem two = line("Workspace", SubscriptionPlan.M24, c.getLineItems().get(0).getDomain(), "2400000.00", LocalDate.of(2028, 4, 1));
        two.setTermMonths(24);
        c.getLineItems().clear();
        c.getLineItems().add(two);
        ContractRenewalService.Result r = service.createRenewals(c, actor, LocalDate.of(2028, 3, 1));
        assertEquals(new BigDecimal("2400000.00"), r.deals().get(0).getAmount());
    }

    @Test
    void createsAContactFromTheTypedSigningAuthorityOnceForAllTheDeals() {
        Contract c = order();
        ContractRenewalService.Result r = service.createRenewals(c, actor, TODAY);

        assertTrue(r.contactCreated());
        assertEquals(2, r.deals().size());
        ArgumentCaptor<Contact> cap = ArgumentCaptor.forClass(Contact.class);
        verify(contacts, times(1)).save(cap.capture());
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
        service.createRenewals(c, actor, TODAY);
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

        ContractRenewalService.Result r = service.createRenewals(c, actor, TODAY);

        assertFalse(r.contactCreated());
        verify(contacts, never()).save(any(Contact.class));
        assertSame(existing, c.getSignatoryContact());
        assertEquals(2, r.deals().size());
    }

    @Test
    void usesTheContactChosenOnTheOrderWithoutLookingAnyoneUp() {
        Contact chosen = Contact.builder().id(UUID.randomUUID()).email("x@acme.com").company(company).build();
        Contract c = order();
        c.setSignatoryContact(chosen);
        ContractRenewalService.Result r = service.createRenewals(c, actor, TODAY);
        assertEquals(2, r.deals().size());
        verify(contacts, never()).findByEmailIgnoreCase(any());
        verify(contacts, never()).save(any(Contact.class));
    }

    @Test
    void anEmailThatBelongsToAnotherCompanyMakesNoDealAndSaysWhy() {
        Company other = Company.builder().id(UUID.randomUUID()).companyName("Other").build();
        Contact elsewhere = Contact.builder().id(UUID.randomUUID()).email("jane@acme.com").company(other).build();
        when(contacts.findByEmailIgnoreCase("jane@acme.com")).thenReturn(Optional.of(elsewhere));
        Contract c = order();

        ContractRenewalService.Result r = service.createRenewals(c, actor, TODAY);

        assertTrue(r.deals().isEmpty());
        assertTrue(r.reason().contains("another company"), r.reason());
        verify(deals, never()).save(any(Deal.class));
        assertNull(c.getLineItems().get(0).getRenewalDealId());
    }

    @Test
    void noEmailAndNoContactMeansNoDeal() {
        Contract c = order();
        c.setSignatoryEmail(" ");
        ContractRenewalService.Result r = service.createRenewals(c, actor, TODAY);
        assertTrue(r.deals().isEmpty());
        assertNotNull(r.reason());
    }

    @Test
    void neverMakesTheRenewalOfALineTwice() {
        Contract c = order();
        assertEquals(2, service.createRenewals(c, actor, TODAY).deals().size());
        verify(deals, times(2)).save(any(Deal.class));

        ContractRenewalService.Result again = service.createRenewals(c, actor, TODAY);
        assertTrue(again.deals().isEmpty());
        assertNull(again.reason());
        verify(deals, times(2)).save(any(Deal.class));

        Contract partly = order();
        partly.getLineItems().get(0).setRenewalDealId(UUID.randomUUID());
        assertEquals(1, service.createRenewals(partly, actor, TODAY).deals().size(), "only the line without one");
    }

    @Test
    void ndasOneTimeLinesAndLinesWithoutADomainHaveNoRenewal() {
        Contract nda = order();
        nda.setKind(ContractKind.NDA);
        assertTrue(service.createRenewals(nda, actor, TODAY).deals().isEmpty());

        Contract oneTime = order();
        oneTime.getLineItems().clear();
        oneTime.getLineItems().add(line("Setup", SubscriptionPlan.ONE_TIME, domain("acme.com"), "5000", null));
        assertTrue(service.createRenewals(oneTime, actor, TODAY).deals().isEmpty());

        Contract noDomain = order();
        noDomain.getLineItems().forEach(l -> l.setDomain(null));
        assertTrue(service.createRenewals(noDomain, actor, TODAY).deals().isEmpty());
        verify(deals, never()).save(any(Deal.class));
    }

    @Test
    void ownerFallsBackFromAccountManagerToTheContractOwner() {
        Contract c = order();
        assertEquals(contractOwner, service.renewalOwner(c));
        member(AccountTeamRole.ACCOUNT_MANAGER, accountMgr);
        assertEquals(accountMgr, service.renewalOwner(c));
    }

    @Test
    void onlyTheAccountManagerCountsAsTheManager() {
        member(AccountTeamRole.ACCOUNT_MANAGER, accountMgr);
        Contract c = order();
        assertTrue(service.isManager(c, accountMgr));
        assertFalse(service.isManager(c, renewalMgr));
        assertFalse(service.isManager(c, contractOwner));
        assertFalse(service.isManager(c, null));
    }

    @Test
    void theManagerForTheEmailCopyIsTheAccountManagerWhateverTheKindOfDeal() {
        member(AccountTeamRole.ACCOUNT_MANAGER, accountMgr);
        Contract renewal = order();
        renewal.setDealType("RENEWAL");
        assertEquals(accountMgr, service.managerFor(renewal));
        Contract psnb = order();
        psnb.setDealType("PSNB");
        assertEquals(accountMgr, service.managerFor(psnb));
    }

    @Test
    void theApprovingManagerIsTheAccountManagerForEveryKindOfContract() {
        member(AccountTeamRole.ACCOUNT_MANAGER, accountMgr);
        Contract renewal = order();
        renewal.setDealType("RENEWAL");
        assertEquals(accountMgr, service.approvalManager(renewal));
        Contract psnb = order();
        psnb.setDealType("PSNB");
        assertEquals(accountMgr, service.approvalManager(psnb));
        Contract nda = order();
        nda.setKind(ContractKind.NDA);
        nda.setDealType(null);
        assertEquals(accountMgr, service.approvalManager(nda));
    }

    @Test
    void noApprovingManagerMeansAWarningThatNamesTheMissingRole() {
        Contract psnb = order();
        psnb.setDealType("PSNB");
        assertNull(service.approvalManager(psnb));
        assertTrue(service.missingManagerWarning(psnb).contains("no account manager"));
        Contract renewal = order();
        renewal.setDealType("RENEWAL");
        assertTrue(service.missingManagerWarning(renewal).contains("no account manager"), "renewals need the account manager too");
        Contract nda = order();
        nda.setKind(ContractKind.NDA);
        assertTrue(service.missingManagerWarning(nda).contains("NDA"));
        member(AccountTeamRole.ACCOUNT_MANAGER, accountMgr);
        assertEquals(accountMgr, service.approvalManager(renewal));
        assertNull(service.missingManagerWarning(psnb));
        assertNull(service.missingManagerWarning(renewal));
    }

    // ─── The signing authority typed in by hand becomes a CRM contact ───

    @Test
    void aSigningAuthorityTypedByHandBecomesACrmContactRightAway() {
        Contract c = order();
        c.setContractNumber(null); // a new contract has no number yet
        Contact made = service.ensureSignatoryContact(c, actor);
        assertNotNull(made);
        assertEquals("Jane", made.getFirstName());
        assertEquals("Q Doe", made.getLastName());
        assertEquals("jane@acme.com", made.getEmail());
        assertEquals("CFO", made.getJobTitle());
        assertEquals(company, made.getCompany());
        assertEquals(contractOwner, made.getOwner(), "the contract owner owns the new contact");
        assertSame(made, c.getSignatoryContact());
        assertTrue(c.isSignatoryContactCreated());
        verify(contacts).save(any(Contact.class));
    }

    @Test
    void aContactOfTheCompanyWithTheSameEmailIsLinkedNotDuplicated() {
        Contact existing = Contact.builder().id(UUID.randomUUID()).firstName("Jane").lastName("Doe").email("jane@acme.com").company(company).build();
        when(contacts.findByEmailIgnoreCase("jane@acme.com")).thenReturn(Optional.of(existing));
        Contract c = order();
        assertSame(existing, service.ensureSignatoryContact(c, actor));
        assertFalse(c.isSignatoryContactCreated());
        verify(contacts, never()).save(any(Contact.class));
    }

    @Test
    void anEmailOfAnotherCompanysContactIsRefusedClearly() {
        Company other = Company.builder().id(UUID.randomUUID()).companyName("Other").build();
        Contact theirs = Contact.builder().id(UUID.randomUUID()).firstName("Jane").lastName("Doe").email("jane@acme.com").company(other).build();
        when(contacts.findByEmailIgnoreCase("jane@acme.com")).thenReturn(Optional.of(theirs));
        IllegalArgumentException e = assertThrows(IllegalArgumentException.class, () -> service.ensureSignatoryContact(order(), actor));
        assertTrue(e.getMessage().contains("already belongs to a contact of another company"), e.getMessage());
    }

    @Test
    void nothingIsMadeUntilThereIsANameAndAValidEmail() {
        Contract noEmail = order();
        noEmail.setSignatoryEmail(" ");
        assertNull(service.ensureSignatoryContact(noEmail, actor));
        Contract badEmail = order();
        badEmail.setSignatoryEmail("jane@");
        assertNull(service.ensureSignatoryContact(badEmail, actor));
        Contract noName = order();
        noName.setSignatoryName("");
        assertNull(service.ensureSignatoryContact(noName, actor));
        verify(contacts, never()).save(any(Contact.class));
    }

    @Test
    void groundRule_anEconzAddressCannotBecomeTheSigningAuthorityContact() {
        for (String internal : new String[]{"jane@econz.net", "Jane@Demo.Econz.NET"}) {
            Contract c = order();
            c.setSignatoryEmail(internal);
            com.econz.crm.contact.InternalContactNotAllowedException e = assertThrows(
                    com.econz.crm.contact.InternalContactNotAllowedException.class, () -> service.ensureSignatoryContact(c, actor));
            assertTrue(e.getMessage().contains("signing authority"));
            assertNull(c.getSignatoryContact());
        }
        verify(contacts, never()).save(any(Contact.class));
    }

    @Test
    void aContactAlreadyChosenIsLeftAlone() {
        Contract c = order();
        Contact chosen = Contact.builder().id(UUID.randomUUID()).firstName("Sam").lastName("Roe").email("sam@acme.com").company(company).build();
        c.setSignatoryContact(chosen);
        assertSame(chosen, service.ensureSignatoryContact(c, actor));
        verify(contacts, never()).save(any(Contact.class));
    }
}

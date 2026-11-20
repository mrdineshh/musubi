package com.econz.crm.contract;

import com.econz.crm.access.RecordAccessService;
import com.econz.crm.audit.AuditLogService;
import com.econz.crm.common.exception.ForbiddenException;
import com.econz.crm.company.Company;
import com.econz.crm.company.CompanyRepository;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import com.econz.crm.user.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.Mockito.*;

/** Who may change a company's account details, and who may be its account manager. */
class AccountProfileServiceTest {

    private CompanyAccountProfileRepository profiles;
    private CompanyAccountTeamRepository team;
    private CompanyRepository companies;
    private UserRepository users;
    private RbacService rbac;
    private AccountProfileService service;
    private CompanyDomainRepository domainRepo;
    private ContractLineItemRepository lineRepo;
    private com.econz.crm.deal.DealRepository dealRepo;
    private ContractService contractService;

    private final User creator = person("Creator");
    private final User manager = person("Manager");
    private final User stranger = person("Stranger");
    private final User revopsAdmin = person("RevOps Admin");
    private final User admin = person("Admin");
    private final User marketing = person("Marketing");
    private final Company company = Company.builder().id(UUID.randomUUID()).companyName("Acme").createdBy(creator).build();

    private static User person(String name) {
        return User.builder().id(UUID.randomUUID()).name(name).email(name.toLowerCase().replace(' ', '.') + "@econz.net").build();
    }

    @BeforeEach
    void setUp() {
        profiles = mock(CompanyAccountProfileRepository.class);
        team = mock(CompanyAccountTeamRepository.class);
        companies = mock(CompanyRepository.class);
        users = mock(UserRepository.class);
        rbac = mock(RbacService.class);
        RecordAccessService access = mock(RecordAccessService.class);
        domainRepo = mock(CompanyDomainRepository.class);
        lineRepo = mock(ContractLineItemRepository.class);
        dealRepo = mock(com.econz.crm.deal.DealRepository.class);
        contractService = mock(ContractService.class);
        service = new AccountProfileService(profiles, team, domainRepo, lineRepo,
                dealRepo, mock(com.econz.crm.notification.NotificationService.class),
                companies, users, rbac, access, mock(AuditLogService.class), mock(ContractManagerFollowUp.class), mock(ContractRenewalService.class),
                contractService);
        when(companies.findById(company.getId())).thenReturn(Optional.of(company));
        when(profiles.findById(any())).thenReturn(Optional.empty());
        when(rbac.isAdmin(admin)).thenReturn(true);
        when(rbac.isRevOpsAdmin(revopsAdmin)).thenReturn(true);
        when(rbac.isMarketing(marketing)).thenReturn(true);
        when(access.canViewCompany(any(), any())).thenReturn(true);
        when(users.findById(any())).thenAnswer(i -> java.util.stream.Stream.of(creator, manager, stranger, marketing)
                .filter(u -> u.getId().equals(i.getArgument(0))).findFirst());
        when(team.findByCompanyId(company.getId())).thenReturn(List.of(member(AccountTeamRole.ACCOUNT_MANAGER, manager)));
    }

    private CompanyAccountTeamMember member(AccountTeamRole role, User user) {
        CompanyAccountTeamMember m = new CompanyAccountTeamMember();
        m.setCompanyId(company.getId());
        m.setRole(role);
        m.setUser(user);
        return m;
    }

    private static com.econz.crm.contract.dto.ContractDtos.AccountTeamRequest team(AccountTeamRole role, User user) {
        return new com.econz.crm.contract.dto.ContractDtos.AccountTeamRequest(Map.of(role.name(), user.getId()));
    }

    @Test
    void onlyTheAccountManagerARevOpsAdminOrAnAdminCanChangeAccountDetails() {
        assertTrue(service.get(company.getId(), manager).canEdit());
        assertTrue(service.get(company.getId(), revopsAdmin).canEdit());
        assertTrue(service.get(company.getId(), admin).canEdit());
        assertFalse(service.get(company.getId(), stranger).canEdit());
        assertFalse(service.get(company.getId(), creator).canEdit(), "once there is an account manager, even the creator cannot");
        ForbiddenException e = assertThrows(ForbiddenException.class,
                () -> service.saveTeam(company.getId(), team(AccountTeamRole.ACCOUNT_MANAGER, stranger), stranger));
        assertTrue(e.getMessage().startsWith("Only the company's account manager"));
        assertThrows(ForbiddenException.class, () -> service.addDomain(company.getId(), "acme.com", stranger));
    }

    @Test
    void aCompanyWithoutAnAccountManagerCanBeSetUpByItsCreator() {
        when(team.findByCompanyId(company.getId())).thenReturn(List.of());
        assertTrue(service.get(company.getId(), creator).canEdit());
        assertFalse(service.get(company.getId(), stranger).canEdit());
    }

    @Test
    void aMarketingUserCannotBeAnAccountManager() {
        for (AccountTeamRole role : AccountTeamRole.values()) {
            IllegalArgumentException e = assertThrows(IllegalArgumentException.class,
                    () -> service.saveTeam(company.getId(), team(role, marketing), manager));
            assertTrue(e.getMessage().contains("Marketing"));
        }
    }

    @Test
    void taxNumbersAreAccountDetailsToo() {
        // a plain company editor cannot change the GST number through the company form
        assertThrows(ForbiddenException.class,
                () -> service.saveTaxIds(company.getId(), "27AAPFU0939F1ZV", null, null, stranger));
        // but sending the number the company already has changes nothing
        CompanyAccountProfile existing = new CompanyAccountProfile();
        existing.setCompanyId(company.getId());
        existing.setGstNumber("27AAPFU0939F1ZV");
        existing.setPanNumber("AAPFU0939F");
        when(profiles.findById(company.getId())).thenReturn(Optional.of(existing));
        assertDoesNotThrow(() -> service.saveTaxIds(company.getId(), "27AAPFU0939F1ZV", "AAPFU0939F", null, stranger));
        // the account manager can change them
        assertDoesNotThrow(() -> service.saveTaxIds(company.getId(), null, null, "VAT-123", manager)
        );
    }

    private com.econz.crm.deal.Deal renewalDealOfLostDomain(String stage) {
        CompanyDomain cd = new CompanyDomain();
        cd.setId(UUID.randomUUID());
        cd.setCompanyId(company.getId());
        cd.setDomain("acme.com");
        when(domainRepo.findById(cd.getId())).thenReturn(Optional.of(cd));
        com.econz.crm.deal.Deal deal = com.econz.crm.deal.Deal.builder().id(UUID.randomUUID()).dealName("Acme renewal 2027")
                .company(company).dealStage(stage).dealOwner(manager).build();
        ContractLineItem line = new ContractLineItem();
        line.setRenewalDealId(deal.getId());
        when(lineRepo.findRenewalLinesOfDomain(cd.getId())).thenReturn(List.of(line));
        when(dealRepo.findById(deal.getId())).thenReturn(Optional.of(deal));
        lostDomainId = cd.getId();
        return deal;
    }

    private UUID lostDomainId;

    @Test
    void markingADomainLostCancelsTheRenewalOrderInProgressAndThenClosesTheDealAsLost() {
        com.econz.crm.deal.Deal deal = renewalDealOfLostDomain("Negotiation");
        when(contractService.cancelOrderOfDeal(eq(deal.getId()), any(), anyString())).thenAnswer(i -> {
            deal.setDealStage("Negotiation"); // what cancelling does to a deal
            return "ORD-IN-2026-0042";
        });
        service.setDomainStatus(company.getId(), lostDomainId, CompanyDomain.Status.LOST, "churned", admin);
        verify(contractService).cancelOrderOfDeal(eq(deal.getId()), eq(admin), contains("acme.com"));
        assertEquals("Closed Lost", deal.getDealStage(), "the deal ends as lost, not back in negotiation");
    }

    @Test
    void aRenewalDealThatIsAlreadyClosedIsLeftAloneAndItsOrderIsNotTouched() {
        com.econz.crm.deal.Deal won = renewalDealOfLostDomain("Closed Won");
        service.setDomainStatus(company.getId(), lostDomainId, CompanyDomain.Status.LOST, null, admin);
        assertEquals("Closed Won", won.getDealStage());
        verify(contractService, never()).cancelOrderOfDeal(any(), any(), anyString());
    }

    @Test
    void aLostDomainWithoutAnOrderJustClosesTheDeal() {
        com.econz.crm.deal.Deal deal = renewalDealOfLostDomain("Lead");
        when(contractService.cancelOrderOfDeal(any(), any(), anyString())).thenReturn(null);
        service.setDomainStatus(company.getId(), lostDomainId, CompanyDomain.Status.LOST, null, admin);
        assertEquals("Closed Lost", deal.getDealStage());
    }

    @Test
    void aPageOpenedBeforeTheRenewalManagerWasRemovedStillSavesAndTheOldRoleIsIgnored() {
        when(users.findById(manager.getId())).thenReturn(Optional.of(manager));
        var req = new com.econz.crm.contract.dto.ContractDtos.AccountTeamRequest(
                Map.of("ACCOUNT_MANAGER", manager.getId(), "RENEWAL_MANAGER", creator.getId()));
        assertDoesNotThrow(() -> service.saveTeam(company.getId(), req, admin));
        verify(team, times(1)).save(any(CompanyAccountTeamMember.class));
    }

    /** A renewal deal with two products: acme.com (the domain that gets marked lost) and acme.io (stays active). */
    private com.econz.crm.deal.Deal twoProductRenewalDeal() {
        CompanyDomain lost = new CompanyDomain();
        lost.setId(UUID.randomUUID());
        lost.setCompanyId(company.getId());
        lost.setDomain("acme.com");
        CompanyDomain kept = new CompanyDomain();
        kept.setId(UUID.randomUUID());
        kept.setDomain("acme.io");
        kept.setStatus(CompanyDomain.Status.ACTIVE);
        when(domainRepo.findById(lost.getId())).thenReturn(Optional.of(lost));
        com.econz.crm.deal.Deal deal = com.econz.crm.deal.Deal.builder().id(UUID.randomUUID()).dealName("Acme renewal")
                .company(company).dealStage("Lead").dealOwner(manager).build();
        ContractLineItem a = new ContractLineItem();
        a.setDomain(lost);
        a.setRenewalDealId(deal.getId());
        a.setSubscriptionPlan(SubscriptionPlan.M12);
        a.setLineTotal(new java.math.BigDecimal("1000.00"));
        ContractLineItem b = new ContractLineItem();
        b.setDomain(kept);
        b.setRenewalDealId(deal.getId());
        b.setSubscriptionPlan(SubscriptionPlan.M12);
        b.setLineTotal(new java.math.BigDecimal("400.00"));
        when(lineRepo.findRenewalLinesOfDomain(lost.getId())).thenReturn(List.of(a));
        when(lineRepo.findByRenewalDealId(deal.getId())).thenReturn(List.of(a, b));
        when(dealRepo.findById(deal.getId())).thenReturn(Optional.of(deal));
        lostDomainId = lost.getId();
        return deal;
    }

    @Test
    void losingOneOfTwoDomainsKeepsTheRenewalDealOpenAndLowersItsAmountWhenThereIsNoOrderYet() {
        com.econz.crm.deal.Deal deal = twoProductRenewalDeal();
        when(contractService.dropDomainFromOrderOfDeal(any(), any(), any(), anyString())).thenReturn(null);
        service.setDomainStatus(company.getId(), lostDomainId, CompanyDomain.Status.LOST, null, admin);
        assertEquals("Lead", deal.getDealStage(), "the other product still renews");
        assertEquals(0, new java.math.BigDecimal("400.00").compareTo(deal.getAmount()), "only what is left to renew");
        verify(contractService, never()).cancelOrderOfDeal(any(), any(), anyString());
    }

    @Test
    void losingOneOfTwoDomainsRemovesItsProductsFromTheUnfinishedRenewalOrder() {
        com.econz.crm.deal.Deal deal = twoProductRenewalDeal();
        when(contractService.dropDomainFromOrderOfDeal(eq(deal.getId()), eq(lostDomainId), any(), anyString()))
                .thenReturn(new ContractService.DomainDrop("ORD-IN-2026-0050", true, false));
        service.setDomainStatus(company.getId(), lostDomainId, CompanyDomain.Status.LOST, null, admin);
        assertEquals("Lead", deal.getDealStage());
        verify(contractService).dropDomainFromOrderOfDeal(eq(deal.getId()), eq(lostDomainId), eq(admin), contains("acme.com"));
        verify(contractService, never()).cancelOrderOfDeal(any(), any(), anyString());
    }

    @Test
    void anOrderAlreadyWithApproversIsReportedNotChanged() {
        com.econz.crm.deal.Deal deal = twoProductRenewalDeal();
        when(contractService.dropDomainFromOrderOfDeal(any(), any(), any(), anyString()))
                .thenReturn(new ContractService.DomainDrop("ORD-IN-2026-0050", false, true));
        service.setDomainStatus(company.getId(), lostDomainId, CompanyDomain.Status.LOST, null, admin);
        assertEquals("Lead", deal.getDealStage());
        verify(contractService, never()).cancelOrderOfDeal(any(), any(), anyString());
    }

    @Test
    void theAccountManagerCanBeChangedButNeverRemoved() {
        var emptied = new java.util.HashMap<String, UUID>();
        emptied.put("ACCOUNT_MANAGER", null);
        var req = new com.econz.crm.contract.dto.ContractDtos.AccountTeamRequest(emptied);
        IllegalArgumentException e = assertThrows(IllegalArgumentException.class, () -> service.saveTeam(company.getId(), req, admin));
        assertTrue(e.getMessage().contains("must have an account manager"));
        verify(team, never()).deleteByCompanyIdAndRole(any(), any());
    }

    @Test
    void theLossImpactCountsTheOpenRenewalDealsTheContractsToCancelAndTheProductsStillWaiting() {
        com.econz.crm.deal.Deal open = twoProductRenewalDeal();
        when(contractService.hasCancellableOrderOfDeal(open.getId())).thenReturn(true);
        when(lineRepo.countPendingRenewalsOfDomain(any())).thenReturn(2L);
        when(rbac.isAdmin(admin)).thenReturn(true);

        var impact = service.lossImpact(company.getId(), lostDomainId, admin);

        assertEquals(1, impact.renewalDeals());
        assertEquals(1, impact.contractsToCancel());
        assertEquals(2, impact.productsWithoutDealYet());
    }

    @Test
    void aDealThatIsAlreadyClosedIsNotCountedInTheLossImpact() {
        com.econz.crm.deal.Deal closed = twoProductRenewalDeal();
        closed.setDealStage("Closed Lost");
        var impact = service.lossImpact(company.getId(), lostDomainId, admin);
        assertEquals(0, impact.renewalDeals());
        assertEquals(0, impact.contractsToCancel());
    }
}

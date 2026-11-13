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
import static org.mockito.Mockito.*;

/** Who may change a company's account details, and who may be its account or renewal manager. */
class AccountProfileServiceTest {

    private CompanyAccountProfileRepository profiles;
    private CompanyAccountTeamRepository team;
    private CompanyRepository companies;
    private UserRepository users;
    private RbacService rbac;
    private AccountProfileService service;

    private final User creator = person("Creator");
    private final User manager = person("Manager");
    private final User stranger = person("Stranger");
    private final User revopsAdmin = person("RevOps Admin");
    private final User admin = person("Admin");
    private final User marketing = person("Marketing");
    private final Company company = Company.builder().id(UUID.randomUUID()).companyName("Acme").createdBy(creator).build();

    private static User person(String name) {
        return User.builder().id(UUID.randomUUID()).name(name).email(name.toLowerCase().replace(' ', '.') + "@econz.net").isActive(true).build();
    }

    @BeforeEach
    void setUp() {
        profiles = mock(CompanyAccountProfileRepository.class);
        team = mock(CompanyAccountTeamRepository.class);
        companies = mock(CompanyRepository.class);
        users = mock(UserRepository.class);
        rbac = mock(RbacService.class);
        RecordAccessService access = mock(RecordAccessService.class);
        service = new AccountProfileService(profiles, team, mock(CompanyDomainRepository.class), mock(ContractLineItemRepository.class),
                mock(com.econz.crm.deal.DealRepository.class), mock(com.econz.crm.notification.NotificationService.class),
                companies, users, rbac, access, mock(AuditLogService.class), mock(ContractManagerFollowUp.class), mock(ContractRenewalService.class));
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
        return new com.econz.crm.contract.dto.ContractDtos.AccountTeamRequest(Map.of(role, user.getId()));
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
    void aMarketingUserCannotBeAnAccountOrRenewalManager() {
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
}

package com.econz.crm.rbac;

import com.econz.crm.audit.AuditLogService;
import com.econz.crm.campaign.Campaign;
import com.econz.crm.campaign.CampaignRepository;
import com.econz.crm.company.Company;
import com.econz.crm.company.CompanyRepository;
import com.econz.crm.contact.ContactRepository;
import com.econz.crm.deal.DealRepository;
import com.econz.crm.ownership.OwnershipService;
import com.econz.crm.ownership.RecordOwnerHistoryRepository;
import com.econz.crm.ownership.dto.OwnershipTransferRequest;
import com.econz.crm.team.TeamRepository;
import com.econz.crm.user.User;
import com.econz.crm.user.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** A person who owns campaigns cannot be deleted or deactivated; a Marketing user's records move to the right people. */
class MarketingUserLifecycleTest {

    private CampaignRepository campaigns;
    private com.econz.crm.contract.ContractOwnership contracts;
    private UserRepository users;
    private User marketing;
    private User otherMarketing;
    private User sales;
    private User admin;

    private static User user(String role, String email) {
        return User.builder().id(UUID.randomUUID()).name(role).email(email).isActive(true)
                .role(Role.builder().id(UUID.randomUUID()).name(role).build()).build();
    }

    @BeforeEach
    void setUp() {
        campaigns = mock(CampaignRepository.class);
        contracts = mock(com.econz.crm.contract.ContractOwnership.class);
        users = mock(UserRepository.class);
        marketing = user("MARKETING", "m1@econz.net");
        otherMarketing = user("MARKETING", "m2@econz.net");
        sales = user("SALES_MANAGER", "s@econz.net");
        admin = user("ADMIN", "a@econz.net");
        for (User u : List.of(marketing, otherMarketing, sales, admin)) when(users.findById(u.getId())).thenReturn(Optional.of(u));
    }

    private AdminService adminService(RbacService rbac) {
        return new AdminService(users, null, null, null, mock(com.econz.crm.team.TeamMemberRepository.class),
                mock(TeamRepository.class), rbac, null, null, mock(AuditLogService.class),
                mock(com.econz.crm.campaign.CampaignOffboardingService.class), campaigns, contracts);
    }

    @Test
    @DisplayName("A user who owns campaigns cannot be deleted until the campaigns are reassigned")
    void cannotDeleteWhileOwningCampaigns() {
        when(campaigns.findByOwnerId(marketing.getId())).thenReturn(List.of(new Campaign(), new Campaign()));
        IllegalArgumentException e = assertThrows(IllegalArgumentException.class,
                () -> adminService(mock(RbacService.class)).deleteUser(marketing.getId(), admin));
        assertTrue(e.getMessage().contains("own 2 campaigns") && e.getMessage().contains("reassign"), e.getMessage());
    }

    @Test
    @DisplayName("A user who owns campaigns cannot be deactivated or moved to a sales role")
    void cannotDeactivateOrChangeRoleWhileOwningCampaigns() {
        when(campaigns.findByOwnerId(marketing.getId())).thenReturn(List.of(new Campaign()));
        AdminService svc = adminService(mock(RbacService.class));
        assertThrows(IllegalArgumentException.class, () -> svc.updateUser(marketing.getId(),
                new com.econz.crm.rbac.dto.UpdateUserRoleRequest(null, null, false, null, null), admin));
    }

    @Test
    @DisplayName("A user who owns contracts cannot be deleted, deactivated or made a Marketing user until the contracts are reassigned")
    void cannotRemoveWhileOwningContracts() {
        when(contracts.countOwnedBy(sales.getId())).thenReturn(3L);
        AdminService svc = adminService(mock(RbacService.class));

        IllegalArgumentException e = assertThrows(IllegalArgumentException.class, () -> svc.deleteUser(sales.getId(), admin));
        assertTrue(e.getMessage().contains("own 3 contracts") && e.getMessage().contains("reassign"), e.getMessage());

        assertThrows(IllegalArgumentException.class, () -> svc.updateUser(sales.getId(),
                new com.econz.crm.rbac.dto.UpdateUserRoleRequest(null, null, false, null, null), admin));
    }

    private OwnershipService ownership(RbacService rbac, CompanyRepository companies) {
        return new OwnershipService(companies, mock(ContactRepository.class), mock(DealRepository.class), campaigns, users,
                mock(RecordOwnerHistoryRepository.class), rbac, mock(AuditLogService.class),
                mock(com.econz.crm.notification.NotificationService.class), contracts);
    }

    @Test
    @DisplayName("Offboarding a Marketing user: campaigns go to a Marketing user, companies to a sales user")
    void marketingOffboardingSplitsTheRecipients() {
        RbacService rbac = mock(RbacService.class);
        when(rbac.isMarketing(otherMarketing)).thenReturn(true);
        when(rbac.canRunCampaigns(otherMarketing)).thenReturn(true);
        Company company = Company.builder().id(UUID.randomUUID()).companyName("Acme").owner(marketing).build();
        CompanyRepository companies = mock(CompanyRepository.class);
        when(companies.findByOwnerId(marketing.getId())).thenReturn(List.of(company));
        Campaign campaign = new Campaign();
        campaign.setId(UUID.randomUUID());
        campaign.setName("Q4");
        campaign.setOwner(marketing);
        when(campaigns.findByOwnerId(marketing.getId())).thenReturn(List.of(campaign));
        OwnershipService svc = ownership(rbac, companies);

        // one recipient for everything: refused, because the company cannot go to Marketing
        assertThrows(IllegalArgumentException.class, () -> svc.transferUserOwnership(marketing.getId(),
                new OwnershipTransferRequest(otherMarketing.getId(), "leaving"), admin));
        assertSame(marketing, company.getOwner(), "nothing moved");

        // a sales user for the company, a Marketing user for the campaign
        svc.transferUserOwnership(marketing.getId(),
                new OwnershipTransferRequest(otherMarketing.getId(), "leaving", sales.getId()), admin);
        assertSame(sales, company.getOwner());
        assertSame(otherMarketing, campaign.getOwner());
    }

    @Test
    @DisplayName("A Marketing user's campaigns cannot go to a sales user")
    void campaignsNeverGoToSales() {
        RbacService rbac = mock(RbacService.class);
        Campaign campaign = new Campaign();
        campaign.setOwner(marketing);
        when(campaigns.findByOwnerId(marketing.getId())).thenReturn(List.of(campaign));
        OwnershipService svc = ownership(rbac, mock(CompanyRepository.class));
        assertThrows(IllegalArgumentException.class, () -> svc.transferUserOwnership(marketing.getId(),
                new OwnershipTransferRequest(sales.getId(), "leaving"), admin));
        assertSame(marketing, campaign.getOwner());
    }
}

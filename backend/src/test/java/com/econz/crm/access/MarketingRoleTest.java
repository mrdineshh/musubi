package com.econz.crm.access;

import com.econz.crm.association.AssociationRepository;
import com.econz.crm.common.exception.ForbiddenException;
import com.econz.crm.company.Company;
import com.econz.crm.company.CompanyRepository;
import com.econz.crm.contact.ContactRepository;
import com.econz.crm.deal.Deal;
import com.econz.crm.deal.DealRepository;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.report.ReportQueryService;
import com.econz.crm.report.dto.ReportFilterRequest;
import com.econz.crm.sharing.RecordTeamAccessRepository;
import com.econz.crm.team.TeamMemberRepository;
import com.econz.crm.rbac.Role;
import com.econz.crm.user.User;
import com.econz.crm.user.UserRepository;
import com.econz.crm.user.UserVisibilityConfig;
import com.econz.crm.user.UserVisibilityConfigRepository;
import com.econz.crm.user.UserVisibilityService;
import com.econz.crm.sharing.RecordUserShareRepository;
import com.econz.crm.audit.AuditLogService;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** The MARKETING role: sees every company and contact, sees no deals, and reports on no deals. */
class MarketingRoleTest {

    private RbacService rbac;
    private UserVisibilityConfigRepository configRepo;
    private UserVisibilityService visibility;
    private User marketing;
    private User rep;

    @BeforeEach
    void setUp() {
        rbac = mock(RbacService.class);
        configRepo = mock(UserVisibilityConfigRepository.class);
        visibility = new UserVisibilityService(configRepo, mock(UserRepository.class), rbac, mock(AuditLogService.class));
        marketing = user("MARKETING");
        rep = user("SALES_REPRESENTATIVE");
        // as the real service does: a stored row beats the role's default
        UserVisibilityConfig narrow = UserVisibilityConfig.builder().userId(marketing.getId())
                .canSeeOwned(true).canSeeAll(false).canSeeCreated(false).canSeeShared(false).canSeeTeam(false).build();
        when(configRepo.findByUserId(marketing.getId())).thenReturn(Optional.of(narrow));
        when(configRepo.findByUserId(rep.getId())).thenReturn(Optional.empty());
    }

    private static User user(String role) {
        return User.builder().id(UUID.randomUUID()).name(role).isActive(true)
                .role(Role.builder().id(UUID.randomUUID()).name(role).build()).build();
    }

    @Test
    @DisplayName("Marketing sees everything, even if an old narrower row is stored for them")
    void marketingIsUnrestricted() {
        UserVisibilityConfig cfg = visibility.effectiveConfig(marketing);
        assertTrue(cfg.isCanSeeAll() && cfg.isCanSeeOwned() && cfg.isCanSeeCreated() && cfg.isCanSeeShared() && cfg.isCanSeeTeam());
    }

    @Test
    @DisplayName("A sales rep keeps the rep scope: not everything")
    void repIsNotUnrestricted() {
        UserVisibilityConfig cfg = visibility.effectiveConfig(rep);
        assertFalse(cfg.isCanSeeAll());
        assertTrue(cfg.isCanSeeOwned() && cfg.isCanSeeCreated());
    }

    @Test
    @DisplayName("Marketing's visibility cannot be edited by an admin")
    void marketingVisibilityIsLocked() {
        User admin = user("ADMIN");
        UserRepository users = mock(UserRepository.class);
        when(users.findById(marketing.getId())).thenReturn(Optional.of(marketing));
        when(rbac.isAdmin(admin)).thenReturn(true);
        UserVisibilityService svc = new UserVisibilityService(configRepo, users, rbac, mock(AuditLogService.class));
        assertTrue(svc.getVisibilityConfig(marketing.getId(), admin).isAdminLocked());
        assertThrows(ForbiddenException.class, () -> svc.updateVisibilityConfig(marketing.getId(),
                new com.econz.crm.user.dto.UpdateVisibilityRequest(true, true, true, true, false), admin));
    }

    @Test
    @DisplayName("Activities on a deal need deal.view, so Marketing does not reach deals through activities")
    void dealActivitiesNeedDealView() {
        RecordAccessService access = new RecordAccessService(rbac, mock(TeamMemberRepository.class),
                mock(RecordTeamAccessRepository.class), mock(RecordUserShareRepository.class), configRepo, visibility,
                mock(AssociationRepository.class), mock(CompanyRepository.class), mock(ContactRepository.class),
                mock(DealRepository.class));
        when(rbac.hasPermission(marketing, "activity.view")).thenReturn(true);
        when(rbac.hasPermission(marketing, "deal.view")).thenReturn(false);
        assertFalse(access.canActivityOnDeal(marketing, new Deal()));
        // the same person may log on a company they can see
        when(rbac.hasPermission(marketing, "company.view")).thenReturn(true);
        assertTrue(access.canActivityOnCompany(marketing, Company.builder().id(UUID.randomUUID()).companyName("Acme").build()));
    }

    @Test
    @DisplayName("A campaign email can be logged on any CRM contact for Marketing: it holds activity.view, not activity.create")
    void campaignEmailLogsOnAnyContact() {
        RecordAccessService access = new RecordAccessService(rbac, mock(TeamMemberRepository.class),
                mock(RecordTeamAccessRepository.class), mock(RecordUserShareRepository.class), configRepo, visibility,
                mock(AssociationRepository.class), mock(CompanyRepository.class), mock(ContactRepository.class),
                mock(DealRepository.class));
        when(rbac.hasPermission(marketing, "activity.view")).thenReturn(true);
        when(rbac.hasPermission(marketing, "activity.create")).thenReturn(false);
        assertTrue(access.canActivityOnContact(marketing, com.econz.crm.contact.Contact.builder().id(UUID.randomUUID()).build()));
    }

    @Test
    @DisplayName("Only admins and Marketing can own a campaign or send its emails")
    void onlyAdminsAndMarketingRunCampaigns() {
        RbacService real = new RbacService(null, null);
        assertTrue(real.canRunCampaigns(marketing));
        assertTrue(real.canRunCampaigns(user("ADMIN")));
        assertTrue(real.canRunCampaigns(user("SUPER_ADMIN")));
        assertFalse(real.canRunCampaigns(rep));
        assertFalse(real.canRunCampaigns(user("SALES_MANAGER")));
        assertFalse(real.canRunCampaigns(user("VIEWER")));
    }

    @Test
    @DisplayName("Deal reports are refused without deal.view, and so is the default report")
    void dealReportsAreRefused() {
        ReportQueryService reports = new ReportQueryService(mock(EntityManager.class), mock(VisibilityScopeHelper.class), rbac);
        when(rbac.hasPermission(any(), eq("deal.view"))).thenReturn(false);
        for (String key : new String[] {"deal-pipeline", "deals-by-owner", "deal-value-over-time", "something-unknown"}) {
            ReportFilterRequest req = ReportFilterRequest.builder().reportKey(key).build();
            assertThrows(ForbiddenException.class, () -> reports.executePredefinedReport(req, marketing), key);
        }
    }
}

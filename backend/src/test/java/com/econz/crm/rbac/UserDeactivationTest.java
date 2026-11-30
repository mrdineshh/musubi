package com.econz.crm.rbac;

import com.econz.crm.audit.AuditLogService;
import com.econz.crm.campaign.Campaign;
import com.econz.crm.campaign.CampaignRepository;
import com.econz.crm.campaign.CampaignStatus;
import com.econz.crm.common.exception.ForbiddenException;
import com.econz.crm.googleauth.GoogleConnectionService;
import com.econz.crm.team.TeamMemberRepository;
import com.econz.crm.team.TeamRepository;
import com.econz.crm.user.User;
import com.econz.crm.user.UserRepository;
import jakarta.persistence.Entity;
import jakarta.persistence.EntityManager;
import jakarta.persistence.MappedSuperclass;
import org.hibernate.SessionFactory;
import org.hibernate.boot.MetadataSources;
import org.hibernate.boot.registry.StandardServiceRegistry;
import org.hibernate.boot.registry.StandardServiceRegistryBuilder;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.config.BeanDefinition;
import org.springframework.context.annotation.ClassPathScanningCandidateComponentProvider;
import org.springframework.core.type.filter.AnnotationTypeFilter;
import org.springframework.data.jpa.repository.support.JpaRepositoryFactory;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** A deactivated account is a blocked person: nothing is allowed to them, but their record stays. */
class UserDeactivationTest {

    private final UserRepository users = mock(UserRepository.class);
    private final CampaignRepository campaigns = mock(CampaignRepository.class);
    private final GoogleConnectionService google = mock(GoogleConnectionService.class);
    private final RbacService rbac = mock(RbacService.class);
    private final AuditLogService audit = mock(AuditLogService.class);
    private AdminService admins;
    private User admin;
    private User rep;

    private static User user(String role) {
        return User.builder().id(UUID.randomUUID()).name(role).email(role.toLowerCase() + "@econz.net")
                .role(Role.builder().id(UUID.randomUUID()).name(role).build()).build();
    }

    @BeforeEach
    void setUp() {
        admin = user("ADMIN");
        rep = user("SALES_REPRESENTATIVE");
        for (User u : List.of(admin, rep)) when(users.findById(u.getId())).thenReturn(Optional.of(u));
        when(users.save(any(User.class))).thenAnswer(i -> i.getArgument(0));
        admins = new AdminService(users, null, null, null, mock(TeamMemberRepository.class), mock(TeamRepository.class),
                rbac, null, null, audit, campaigns, null, google);
    }

    @Test
    void deactivatingBlocksKeepsTheRecordPausesCampaignsAndDisconnectsGoogle() {
        Campaign running = new Campaign();
        running.setStatus(CampaignStatus.ACTIVE);
        Campaign draft = new Campaign();
        draft.setStatus(CampaignStatus.DRAFT);
        when(campaigns.findByOwnerId(rep.getId())).thenReturn(List.of(running, draft));

        assertFalse(admins.setUserActive(rep.getId(), false, admin).active());

        assertFalse(rep.isActive());
        assertEquals(CampaignStatus.PAUSED, running.getStatus());
        assertEquals(CampaignStatus.DRAFT, draft.getStatus());
        verify(google).disconnect(rep);
        verify(users, never()).delete(any());
        verify(audit).log(org.mockito.ArgumentMatchers.eq(admin), org.mockito.ArgumentMatchers.eq("USER_DEACTIVATED"),
                any(), any(), any(), any(), any(), any());
    }

    @Test
    void activatingLetsThemInAgain() {
        rep.setActive(false);
        assertTrue(admins.setUserActive(rep.getId(), true, admin).active());
        assertTrue(rep.isActive());
        verify(google, never()).disconnect(any());
    }

    @Test
    void nobodyCanDeactivateThemselvesOrTheLastSuperAdmin() {
        assertThrows(IllegalArgumentException.class, () -> admins.setUserActive(admin.getId(), false, admin));
        User root = user("SUPER_ADMIN");
        when(users.findById(root.getId())).thenReturn(Optional.of(root));
        assertThrows(ForbiddenException.class, () -> admins.setUserActive(root.getId(), false, admin));
        User otherRoot = user("SUPER_ADMIN");
        when(rbac.isSuperAdmin(otherRoot)).thenReturn(true);
        when(users.countByRole_NameAndActiveTrue("SUPER_ADMIN")).thenReturn(1L);
        assertThrows(IllegalArgumentException.class, () -> admins.setUserActive(root.getId(), false, otherRoot));
        assertTrue(root.isActive());
    }

    @Test
    void aDeactivatedPersonHasNoPermissionsEvenAsSuperAdmin() {
        RbacService real = new RbacService(null, null);
        User root = user("SUPER_ADMIN");
        root.setActive(false);
        assertFalse(real.hasPermission(root, "company.view"));
        assertFalse(real.isAdmin(root));
        assertFalse(real.canRunCampaigns(root));
        assertFalse(real.canOwnContracts(root));
        assertTrue(real.getEffectivePermissions(root).isEmpty());
        assertThrows(IllegalArgumentException.class, root::requireActive);
    }

    /** Spring Data reads the new derived count here, so a mistake fails the build instead of the backend's start. */
    @Test
    void theUserRepositoryIsValid() {
        ClassPathScanningCandidateComponentProvider scanner = new ClassPathScanningCandidateComponentProvider(false);
        scanner.addIncludeFilter(new AnnotationTypeFilter(Entity.class));
        scanner.addIncludeFilter(new AnnotationTypeFilter(MappedSuperclass.class));
        StandardServiceRegistry registry = new StandardServiceRegistryBuilder()
                .applySetting("hibernate.dialect", "org.hibernate.dialect.PostgreSQLDialect")
                .applySetting("hibernate.boot.allow_jdbc_metadata_access", "false")
                .build();
        MetadataSources sources = new MetadataSources(registry);
        for (BeanDefinition bd : scanner.findCandidateComponents("com.econz.crm")) {
            sources.addAnnotatedClassName(bd.getBeanClassName());
        }
        try (SessionFactory sessions = sources.buildMetadata().buildSessionFactory();
             EntityManager em = sessions.createEntityManager()) {
            assertNotNull(new JpaRepositoryFactory(em).getRepository(UserRepository.class));
        }
    }
}

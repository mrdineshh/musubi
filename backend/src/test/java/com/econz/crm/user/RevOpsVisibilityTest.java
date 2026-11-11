package com.econz.crm.user;

import com.econz.crm.audit.AuditLogService;
import com.econz.crm.common.exception.ForbiddenException;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.rbac.Role;
import com.econz.crm.user.dto.UpdateVisibilityRequest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/** RevOps and RevOps Admin see everything, like Marketing, whatever a stored visibility row says. */
class RevOpsVisibilityTest {

    private UserVisibilityConfigRepository configs;
    private UserRepository users;
    private RbacService rbac;
    private UserVisibilityService service;

    @BeforeEach
    void setUp() {
        configs = mock(UserVisibilityConfigRepository.class);
        users = mock(UserRepository.class);
        rbac = new RbacService(mock(com.econz.crm.rbac.UserPermissionRepository.class), mock(com.econz.crm.rbac.PermissionRepository.class));
        service = new UserVisibilityService(configs, users, rbac, mock(AuditLogService.class));
    }

    private User userWithRole(String role) {
        Role r = new Role();
        r.setName(role);
        return User.builder().id(UUID.randomUUID()).name(role).email(role.toLowerCase() + "@econz.net").role(r).build();
    }

    @Test
    void revopsRolesAreRecognised() {
        assertTrue(rbac.isRevOps(userWithRole("REVOPS")));
        assertTrue(rbac.isRevOps(userWithRole("REVOPS_ADMIN")));
        assertFalse(rbac.isRevOps(userWithRole("SALES_MANAGER")));
        assertFalse(rbac.isAdmin(userWithRole("REVOPS_ADMIN")), "RevOps Admin is not an Econz admin");
        assertFalse(rbac.canRunCampaigns(userWithRole("REVOPS_ADMIN")), "no campaigns for RevOps");
    }

    @Test
    void revopsSeeEverythingEvenWithANarrowStoredRow() {
        for (String role : new String[] {"REVOPS", "REVOPS_ADMIN"}) {
            User u = userWithRole(role);
            UserVisibilityConfig narrow = UserVisibilityConfig.builder().userId(u.getId()).canSeeOwned(true).build();
            when(configs.findByUserId(u.getId())).thenReturn(Optional.of(narrow));
            UserVisibilityConfig cfg = service.effectiveConfig(u);
            assertTrue(cfg.isCanSeeAll(), role);
            assertTrue(cfg.isCanSeeTeam(), role);
        }
    }

    @Test
    void theirVisibilityCannotBeConfigured() {
        User target = userWithRole("REVOPS");
        User admin = userWithRole("ADMIN");
        when(users.findById(target.getId())).thenReturn(Optional.of(target));
        UpdateVisibilityRequest req = new UpdateVisibilityRequest(false, true, false, false, false);
        assertThrows(ForbiddenException.class, () -> service.updateVisibilityConfig(target.getId(), req, admin));
        verify(configs, never()).save(any());
    }
}

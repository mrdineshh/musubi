package com.econz.crm.rbac;

import com.econz.crm.common.exception.ForbiddenException;
import com.econz.crm.user.User;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
public class RbacServiceUnitTest {

    @Mock
    private UserPermissionRepository userPermissionRepository;

    @Mock
    private PermissionRepository permissionRepository;

    @InjectMocks
    private RbacService rbacService;

    private User superAdminUser;
    private User regularUser;
    private User userWithDeny;
    private Role superAdminRole;
    private Role salesRepRole;
    private Permission viewCompanyPerm;
    private Permission deleteCompanyPerm;

    @BeforeEach
    void setUp() {
        superAdminRole = Role.builder()
                .id(UUID.randomUUID())
                .name("SUPER_ADMIN")
                .description("Super Admin role")
                .build();

        viewCompanyPerm = Permission.builder()
                .id(UUID.randomUUID())
                .name("company.view")
                .module("Company")
                .build();

        deleteCompanyPerm = Permission.builder()
                .id(UUID.randomUUID())
                .name("company.delete")
                .module("Company")
                .build();

        salesRepRole = Role.builder()
                .id(UUID.randomUUID())
                .name("SALES_REPRESENTATIVE")
                .description("Sales Representative")
                .permissions(Set.of(viewCompanyPerm))
                .build();

        superAdminUser = User.builder()
                .id(UUID.randomUUID())
                .name("Super Admin")
                .email("superadmin@econz.net")
                .role(superAdminRole)
                .isActive(true)
                .build();

        regularUser = User.builder()
                .id(UUID.randomUUID())
                .name("Sales Rep")
                .email("sales@econz.net")
                .role(salesRepRole)
                .isActive(true)
                .build();

        userWithDeny = User.builder()
                .id(UUID.randomUUID())
                .name("Restricted User")
                .email("restricted@econz.net")
                .role(salesRepRole)
                .isActive(true)
                .build();
    }

    @Test
    @DisplayName("SUPER_ADMIN role has implicit access to any permission")
    void testSuperAdminHasAllPermissions() {
        assertTrue(rbacService.hasPermission(superAdminUser, "company.view"));
        assertTrue(rbacService.hasPermission(superAdminUser, "user.manage_permissions"));
        assertTrue(rbacService.hasPermission(superAdminUser, "any.arbitrary.permission"));
        assertDoesNotThrow(() -> rbacService.requirePermission(superAdminUser, "company.delete"));
    }

    @Test
    @DisplayName("Primary admin bootstrap email has implicit access even without role")
    void testPrimaryAdminBootstrap() {
        User bootstrapUser = User.builder()
                .id(UUID.randomUUID())
                .name("Pardhesh")
                .email("pardhesh.m@econz.net")
                .role(null)
                .isActive(true)
                .build();

        assertTrue(rbacService.hasPermission(bootstrapUser, "settings.manage"));
        assertDoesNotThrow(() -> rbacService.requirePermission(bootstrapUser, "company.delete"));
    }

    @Test
    @DisplayName("Regular user inherits permissions from role")
    void testRolePermissionsInherited() {
        when(userPermissionRepository.findByUserIdAndPermissionName(regularUser.getId(), "company.view"))
                .thenReturn(Optional.empty());
        when(userPermissionRepository.findByUserIdAndPermissionName(regularUser.getId(), "company.delete"))
                .thenReturn(Optional.empty());

        assertTrue(rbacService.hasPermission(regularUser, "company.view"));
        assertFalse(rbacService.hasPermission(regularUser, "company.delete"));
        assertThrows(ForbiddenException.class, () -> rbacService.requirePermission(regularUser, "company.delete"));
    }

    @Test
    @DisplayName("User without role has no permissions by default (default deny)")
    void testUserWithoutRoleDefaultDeny() {
        User unassignedUser = User.builder()
                .id(UUID.randomUUID())
                .name("Unassigned")
                .email("unassigned@econz.net")
                .role(null)
                .isActive(true)
                .build();

        when(userPermissionRepository.findByUserIdAndPermissionName(unassignedUser.getId(), "company.view"))
                .thenReturn(Optional.empty());

        assertFalse(rbacService.hasPermission(unassignedUser, "company.view"));
    }

    @Test
    @DisplayName("Explicit user DENY overrides role grant")
    void testExplicitUserDenyPrecedence() {
        UserPermission denyOverride = UserPermission.builder()
                .id(UUID.randomUUID())
                .user(userWithDeny)
                .permission(viewCompanyPerm)
                .granted(false)
                .build();

        when(userPermissionRepository.findByUserIdAndPermissionName(userWithDeny.getId(), "company.view"))
                .thenReturn(Optional.of(denyOverride));

        assertFalse(rbacService.hasPermission(userWithDeny, "company.view"));
        assertThrows(ForbiddenException.class, () -> rbacService.requirePermission(userWithDeny, "company.view"));
    }

    @Test
    @DisplayName("Explicit user GRANT grants permission even if not in role")
    void testExplicitUserGrantPrecedence() {
        UserPermission grantOverride = UserPermission.builder()
                .id(UUID.randomUUID())
                .user(regularUser)
                .permission(deleteCompanyPerm)
                .granted(true)
                .build();

        when(userPermissionRepository.findByUserIdAndPermissionName(regularUser.getId(), "company.delete"))
                .thenReturn(Optional.of(grantOverride));

        assertTrue(rbacService.hasPermission(regularUser, "company.delete"));
        assertDoesNotThrow(() -> rbacService.requirePermission(regularUser, "company.delete"));
    }

    @Test
    @DisplayName("getEffectivePermissions computes role perms minus explicit denys plus explicit grants")
    void testGetEffectivePermissions() {
        UserPermission grantOverride = UserPermission.builder()
                .id(UUID.randomUUID())
                .user(regularUser)
                .permission(deleteCompanyPerm)
                .granted(true)
                .build();

        when(userPermissionRepository.findByUserId(regularUser.getId()))
                .thenReturn(List.of(grantOverride));

        Set<String> perms = rbacService.getEffectivePermissions(regularUser);
        assertTrue(perms.contains("company.view"));
        assertTrue(perms.contains("company.delete"));
    }
}
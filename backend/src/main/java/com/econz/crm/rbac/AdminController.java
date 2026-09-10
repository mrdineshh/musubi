package com.econz.crm.rbac;

import com.econz.crm.auth.CurrentUser;
import com.econz.crm.common.response.ApiResponse;
import com.econz.crm.rbac.dto.*;
import com.econz.crm.user.User;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

/**
 * Admin-only endpoints for user management, role configuration and permission management.
 * All endpoints require the caller to hold the ADMIN role.
 */
@RestController
@RequestMapping("/api/v1/admin")
@RequiredArgsConstructor
public class AdminController {

    private final AdminService adminService;
    private final RbacService rbacService;

    // ─── Users ────────────────────────────────────────────────────────────────

    /** GET /api/v1/admin/users — list all CRM users with their role info */
    @GetMapping("/users")
    public ResponseEntity<ApiResponse<List<UserAdminResponse>>> getAllUsers(
            @CurrentUser User currentUser) {
        rbacService.requirePermission(currentUser, "user.view");
        return ResponseEntity.ok(ApiResponse.of(adminService.getAllUsers()));
    }

    /** PATCH /api/v1/admin/users/{id} — change a user's role or active status */
    @PatchMapping("/users/{id}")
    public ResponseEntity<ApiResponse<UserAdminResponse>> updateUser(
            @PathVariable UUID id,
            @RequestBody UpdateUserRoleRequest req,
            @CurrentUser User currentUser) {
        rbacService.requirePermission(currentUser, "user.manage");
        return ResponseEntity.ok(ApiResponse.of(adminService.updateUser(id, req)));
    }

    // ─── Roles ────────────────────────────────────────────────────────────────

    /** GET /api/v1/admin/roles — list all roles with their permissions */
    @GetMapping("/roles")
    public ResponseEntity<ApiResponse<List<RoleResponse>>> getAllRoles(
            @CurrentUser User currentUser) {
        rbacService.requirePermission(currentUser, "role.view");
        return ResponseEntity.ok(ApiResponse.of(adminService.getAllRoles()));
    }

    /** GET /api/v1/admin/roles/{id}/permissions — get permissions for a specific role */
    @GetMapping("/roles/{id}/permissions")
    public ResponseEntity<ApiResponse<RoleResponse>> getRolePermissions(
            @PathVariable UUID id,
            @CurrentUser User currentUser) {
        rbacService.requirePermission(currentUser, "role.view");
        return ResponseEntity.ok(ApiResponse.of(adminService.getRoleById(id)));
    }

    /** PUT /api/v1/admin/roles/{id}/permissions — replace all permissions for a role */
    @PutMapping("/roles/{id}/permissions")
    public ResponseEntity<ApiResponse<RoleResponse>> updateRolePermissions(
            @PathVariable UUID id,
            @RequestBody @Valid UpdateRolePermissionsRequest req,
            @CurrentUser User currentUser) {
        rbacService.requirePermission(currentUser, "role.manage");
        return ResponseEntity.ok(ApiResponse.of(adminService.updateRolePermissions(id, req)));
    }

    // ─── Permissions ──────────────────────────────────────────────────────────

    /** GET /api/v1/admin/permissions — list all available permissions */
    @GetMapping("/permissions")
    public ResponseEntity<ApiResponse<List<PermissionResponse>>> getAllPermissions(
            @CurrentUser User currentUser) {
        rbacService.requirePermission(currentUser, "permission.manage");
        return ResponseEntity.ok(ApiResponse.of(adminService.getAllPermissions()));
    }
}

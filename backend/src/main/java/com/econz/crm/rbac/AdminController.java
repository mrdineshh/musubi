package com.econz.crm.rbac;

import com.econz.crm.auth.CurrentUser;
import com.econz.crm.common.response.ApiResponse;
import com.econz.crm.rbac.dto.*;
import com.econz.crm.user.User;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

/**
 * Admin endpoints for user management, role configuration, and permission management.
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

    /** POST /api/v1/admin/users — pre-register a new CRM user */
    @PostMapping("/users")
    public ResponseEntity<ApiResponse<UserAdminResponse>> createUser(
            @RequestBody @Valid CreateUserRequest req,
            @CurrentUser User currentUser) {
        rbacService.requirePermission(currentUser, "user.create");
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.of(adminService.createUser(req, currentUser)));
    }

    /** PATCH /api/v1/admin/users/{id} — change a user's role or active status */
    @PatchMapping("/users/{id}")
    public ResponseEntity<ApiResponse<UserAdminResponse>> updateUser(
            @PathVariable UUID id,
            @RequestBody UpdateUserRoleRequest req,
            @CurrentUser User currentUser) {
        rbacService.requirePermission(currentUser, "user.edit");
        return ResponseEntity.ok(ApiResponse.of(adminService.updateUser(id, req, currentUser)));
    }

    /** PUT /api/v1/admin/users/{id}/active — deactivate (block sign-in) or activate an account; the record stays */
    @PutMapping("/users/{id}/active")
    public ResponseEntity<ApiResponse<UserAdminResponse>> setUserActive(
            @PathVariable UUID id,
            @RequestBody @Valid SetUserActiveRequest req,
            @CurrentUser User currentUser) {
        rbacService.requirePermission(currentUser, "user.delete");
        return ResponseEntity.ok(ApiResponse.of(adminService.setUserActive(id, req.active(), currentUser)));
    }

    /** DELETE /api/v1/admin/users/{id} — delete user and safely reassign owned entities */
    @DeleteMapping("/users/{id}")
    public ResponseEntity<ApiResponse<Void>> deleteUser(
            @PathVariable UUID id,
            @CurrentUser User currentUser) {
        rbacService.requirePermission(currentUser, "user.delete");
        adminService.deleteUser(id, currentUser);
        return ResponseEntity.ok(ApiResponse.of(null));
    }

    /** GET /api/v1/admin/users/{id}/permissions — get user's effective permissions and overrides */
    @GetMapping("/users/{id}/permissions")
    public ResponseEntity<ApiResponse<EffectivePermissionsResponse>> getUserPermissions(
            @PathVariable UUID id,
            @CurrentUser User currentUser) {
        rbacService.requirePermission(currentUser, "user.manage_permissions");
        return ResponseEntity.ok(ApiResponse.of(adminService.getUserEffectivePermissions(id)));
    }

    /** POST /api/v1/admin/users/{id}/permissions — add/update explicit user permission override */
    @PostMapping("/users/{id}/permissions")
    public ResponseEntity<ApiResponse<UserPermissionResponse>> setUserPermissionOverride(
            @PathVariable UUID id,
            @RequestBody @Valid UserPermissionOverrideRequest req,
            @CurrentUser User currentUser) {
        rbacService.requirePermission(currentUser, "user.manage_permissions");
        return ResponseEntity.ok(ApiResponse.of(adminService.setUserPermissionOverride(id, req, currentUser)));
    }

    /** DELETE /api/v1/admin/users/{id}/permissions/{permissionId} — remove explicit user permission override */
    @DeleteMapping("/users/{id}/permissions/{permissionId}")
    public ResponseEntity<ApiResponse<Void>> removeUserPermissionOverride(
            @PathVariable UUID id,
            @PathVariable UUID permissionId,
            @CurrentUser User currentUser) {
        rbacService.requirePermission(currentUser, "user.manage_permissions");
        adminService.removeUserPermissionOverride(id, permissionId);
        return ResponseEntity.ok(ApiResponse.of(null));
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
        return ResponseEntity.ok(ApiResponse.of(adminService.updateRolePermissions(id, req, currentUser)));
    }

    // ─── Permissions ──────────────────────────────────────────────────────────

    /** GET /api/v1/admin/permissions — list all available permissions */
    @GetMapping("/permissions")
    public ResponseEntity<ApiResponse<List<PermissionResponse>>> getAllPermissions(
            @CurrentUser User currentUser) {
        rbacService.requirePermission(currentUser, "permission.manage");
        return ResponseEntity.ok(ApiResponse.of(adminService.getAllPermissions()));
    }

    // ─── Extension access ─────────────────────────────────────────────────────

    /** GET /api/v1/admin/extension-access — every user and whether the browser extension is switched on for them */
    @GetMapping("/extension-access")
    public ResponseEntity<ApiResponse<List<ExtensionAccessResponse>>> getExtensionAccess(
            @CurrentUser User currentUser) {
        rbacService.requirePermission(currentUser, "user.manage_permissions");
        return ResponseEntity.ok(ApiResponse.of(adminService.getExtensionAccess()));
    }

    /** PUT /api/v1/admin/extension-access/{id} — switch the browser extension on or off for one user */
    @PutMapping("/extension-access/{id}")
    public ResponseEntity<ApiResponse<ExtensionAccessResponse>> setExtensionAccess(
            @PathVariable UUID id,
            @RequestBody @Valid SetExtensionAccessRequest req,
            @CurrentUser User currentUser) {
        rbacService.requirePermission(currentUser, "user.manage_permissions");
        return ResponseEntity.ok(ApiResponse.of(adminService.setExtensionAccess(id, req.enabled(), currentUser)));
    }
}

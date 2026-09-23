package com.econz.crm.rbac;

import com.econz.crm.common.exception.ResourceNotFoundException;
import com.econz.crm.rbac.dto.*;
import com.econz.crm.user.User;
import com.econz.crm.user.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class AdminService {

    private final UserRepository userRepository;
    private final RoleRepository roleRepository;
    private final PermissionRepository permissionRepository;
    private final UserPermissionRepository userPermissionRepository;
    private final RbacService rbacService;
    private final JdbcTemplate jdbcTemplate;

    // ─── Users ────────────────────────────────────────────────────────────────

    public List<UserAdminResponse> getAllUsers() {
        return userRepository.findAll().stream()
                .map(this::toUserAdminResponse)
                .toList();
    }

    @Transactional
    public UserAdminResponse updateUser(UUID userId, UpdateUserRoleRequest req) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found: " + userId));

        boolean isBootstrapAdmin = com.econz.crm.user.UserService.isBootstrapAdminEmail(user.getEmail());

        if (req.isActive() != null) {
            if (isBootstrapAdmin && Boolean.FALSE.equals(req.isActive())) {
                throw new IllegalArgumentException("Cannot deactivate primary administrator account (" + user.getEmail() + ").");
            }
            user.setActive(req.isActive());
        }

        if (req.roleId() != null) {
            Role role = roleRepository.findById(req.roleId())
                    .orElseThrow(() -> new ResourceNotFoundException("Role not found: " + req.roleId()));
            if (isBootstrapAdmin && !"ADMIN".equalsIgnoreCase(role.getName())) {
                throw new IllegalArgumentException("Primary administrator account (" + user.getEmail() + ") must retain the ADMIN role.");
            }
            user.setRole(role);
        } else if (Boolean.TRUE.equals(req.unassignRole())) {
            if (isBootstrapAdmin) {
                throw new IllegalArgumentException("Cannot remove admin role from primary administrator account (" + user.getEmail() + ").");
            }
            user.setRole(null);
        }

        return toUserAdminResponse(userRepository.save(user));
    }

    @Transactional
    public void deleteUser(UUID userId, User actor) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found: " + userId));

        if (com.econz.crm.user.UserService.isBootstrapAdminEmail(user.getEmail())) {
            throw new IllegalArgumentException("Cannot delete primary administrator account (" + user.getEmail() + ").");
        }

        if (actor != null && actor.getId().equals(userId)) {
            throw new IllegalArgumentException("You cannot delete your own account.");
        }

        // Find fallback primary administrator
        UUID fallbackAdminId = userRepository.findByEmail("pardhesh.m@econz.net")
                .map(User::getId)
                .orElseGet(() -> actor != null ? actor.getId() : null);

        if (fallbackAdminId != null) {
            jdbcTemplate.update("UPDATE companies SET owner_id = ? WHERE owner_id = ?", fallbackAdminId, userId);
            jdbcTemplate.update("UPDATE companies SET created_by = ? WHERE created_by = ?", fallbackAdminId, userId);
            jdbcTemplate.update("UPDATE companies SET updated_by = ? WHERE updated_by = ?", fallbackAdminId, userId);

            jdbcTemplate.update("UPDATE contacts SET owner_id = ? WHERE owner_id = ?", fallbackAdminId, userId);
            jdbcTemplate.update("UPDATE contacts SET created_by = ? WHERE created_by = ?", fallbackAdminId, userId);
            jdbcTemplate.update("UPDATE contacts SET updated_by = ? WHERE updated_by = ?", fallbackAdminId, userId);

            jdbcTemplate.update("UPDATE deals SET deal_owner_id = ? WHERE deal_owner_id = ?", fallbackAdminId, userId);
            jdbcTemplate.update("UPDATE deals SET created_by = ? WHERE created_by = ?", fallbackAdminId, userId);
            jdbcTemplate.update("UPDATE deals SET updated_by = ? WHERE updated_by = ?", fallbackAdminId, userId);

            jdbcTemplate.update("UPDATE record_owner_history SET new_owner_id = ? WHERE new_owner_id = ?", fallbackAdminId, userId);
            jdbcTemplate.update("UPDATE record_owner_history SET previous_owner_id = ? WHERE previous_owner_id = ?", fallbackAdminId, userId);
            jdbcTemplate.update("UPDATE record_owner_history SET changed_by = ? WHERE changed_by = ?", fallbackAdminId, userId);
        } else {
            jdbcTemplate.update("UPDATE companies SET owner_id = NULL WHERE owner_id = ?", userId);
            jdbcTemplate.update("UPDATE companies SET created_by = NULL WHERE created_by = ?", userId);
            jdbcTemplate.update("UPDATE companies SET updated_by = NULL WHERE updated_by = ?", userId);

            jdbcTemplate.update("UPDATE contacts SET owner_id = NULL WHERE owner_id = ?", userId);
            jdbcTemplate.update("UPDATE contacts SET created_by = NULL WHERE created_by = ?", userId);
            jdbcTemplate.update("UPDATE contacts SET updated_by = NULL WHERE updated_by = ?", userId);

            jdbcTemplate.update("UPDATE deals SET deal_owner_id = NULL WHERE deal_owner_id = ?", userId);
            jdbcTemplate.update("UPDATE deals SET created_by = NULL WHERE created_by = ?", userId);
            jdbcTemplate.update("UPDATE deals SET updated_by = NULL WHERE updated_by = ?", userId);
        }

        // Clean up child tables and relational tables
        try {
            jdbcTemplate.update("DELETE FROM user_permissions WHERE user_id = ? OR created_by = ?", userId, userId);
        } catch (Exception ignored) {}
        try {
            jdbcTemplate.update("UPDATE audit_logs SET actor_user_id = NULL WHERE actor_user_id = ?", userId);
        } catch (Exception ignored) {}

        userRepository.delete(user);
    }

    // ─── Roles ────────────────────────────────────────────────────────────────

    public List<RoleResponse> getAllRoles() {
        return roleRepository.findAll().stream()
                .map(this::toRoleResponse)
                .toList();
    }

    public RoleResponse getRoleById(UUID roleId) {
        Role role = roleRepository.findById(roleId)
                .orElseThrow(() -> new ResourceNotFoundException("Role not found: " + roleId));
        return toRoleResponse(role);
    }

    @Transactional
    public RoleResponse updateRolePermissions(UUID roleId, UpdateRolePermissionsRequest req) {
        Role role = roleRepository.findById(roleId)
                .orElseThrow(() -> new ResourceNotFoundException("Role not found: " + roleId));

        List<Permission> permissions = permissionRepository.findAllById(req.permissionIds());
        role.setPermissions(new HashSet<>(permissions));

        return toRoleResponse(roleRepository.save(role));
    }

    // ─── Permissions ──────────────────────────────────────────────────────────

    public List<PermissionResponse> getAllPermissions() {
        return permissionRepository.findAll().stream()
                .map(this::toPermissionResponse)
                .sorted(java.util.Comparator.comparing(PermissionResponse::name))
                .toList();
    }

    // ─── User-Specific Permissions Overrides ──────────────────────────────────

    public EffectivePermissionsResponse getUserEffectivePermissions(UUID userId) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found: " + userId));

        Set<String> effective = rbacService.getEffectivePermissions(user);
        Set<String> rolePerms = user.getRole() != null ? user.getRole().getPermissionNames() : Set.of();
        List<UserPermissionResponse> overrides = userPermissionRepository.findByUserId(userId).stream()
                .map(this::toUserPermissionResponse)
                .toList();

        return new EffectivePermissionsResponse(
                user.getId(),
                user.getRole() != null ? user.getRole().getName() : "NO_ROLE",
                effective,
                rolePerms,
                overrides
        );
    }

    @Transactional
    public UserPermissionResponse setUserPermissionOverride(UUID userId, UserPermissionOverrideRequest req, User actor) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found: " + userId));
        Permission permission = permissionRepository.findById(req.permissionId())
                .orElseThrow(() -> new ResourceNotFoundException("Permission not found: " + req.permissionId()));

        UserPermission userPerm = userPermissionRepository.findByUserIdAndPermissionId(userId, req.permissionId())
                .orElseGet(() -> UserPermission.builder()
                        .user(user)
                        .permission(permission)
                        .createdBy(actor)
                        .build());

        userPerm.setGranted(req.granted());
        userPerm = userPermissionRepository.save(userPerm);

        return toUserPermissionResponse(userPerm);
    }

    @Transactional
    public void removeUserPermissionOverride(UUID userId, UUID permissionId) {
        userPermissionRepository.findByUserIdAndPermissionId(userId, permissionId)
                .ifPresent(userPermissionRepository::delete);
    }

    // ─── Mappers ──────────────────────────────────────────────────────────────

    private UserAdminResponse toUserAdminResponse(User u) {
        return new UserAdminResponse(
                u.getId(),
                u.getDisplayName(),
                u.getEmail(),
                u.getProfilePicture(),
                u.getRole() != null ? u.getRole().getName() : null,
                u.getRole() != null ? u.getRole().getId() : null,
                u.isActive(),
                u.getCreatedAt(),
                u.getUpdatedAt()
        );
    }

    private RoleResponse toRoleResponse(Role r) {
        List<PermissionResponse> perms = r.getPermissions().stream()
                .map(this::toPermissionResponse)
                .sorted(java.util.Comparator.comparing(PermissionResponse::name))
                .toList();
        return new RoleResponse(r.getId(), r.getName(), r.getDescription(), perms);
    }

    private PermissionResponse toPermissionResponse(Permission p) {
        return new PermissionResponse(p.getId(), p.getName(), p.getDescription(), p.getModule());
    }

    private UserPermissionResponse toUserPermissionResponse(UserPermission up) {
        return new UserPermissionResponse(
                up.getId(),
                up.getUser().getId(),
                up.getPermission().getId(),
                up.getPermission().getName(),
                up.getPermission().getModule(),
                up.getPermission().getDescription(),
                up.isGranted(),
                up.getCreatedAt(),
                up.getUpdatedAt()
        );
    }
}

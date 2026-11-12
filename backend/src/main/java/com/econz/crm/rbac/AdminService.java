package com.econz.crm.rbac;

import com.econz.crm.common.exception.ForbiddenException;
import com.econz.crm.common.exception.ResourceNotFoundException;
import com.econz.crm.audit.AuditLogService;
import com.econz.crm.rbac.dto.*;
import com.econz.crm.team.TeamMemberRepository;
import com.econz.crm.team.TeamRepository;
import com.econz.crm.team.dto.TeamSummaryResponse;
import com.econz.crm.user.User;
import com.econz.crm.user.UserRepository;
import com.econz.crm.user.UserService;
import com.econz.crm.user.UserVisibilityService;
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
    private final TeamMemberRepository teamMemberRepository;
    private final TeamRepository teamRepository;
    private final RbacService rbacService;
    private final JdbcTemplate jdbcTemplate;
    private final UserVisibilityService userVisibilityService;
    private final AuditLogService auditLogService;
    private final com.econz.crm.campaign.CampaignOffboardingService campaignOffboardingService;
    private final com.econz.crm.campaign.CampaignRepository campaignRepository;
    private final com.econz.crm.contract.ContractOwnership contractOwnership;

    // ─── Users ────────────────────────────────────────────────────────────────

    public List<UserAdminResponse> getAllUsers() {
        return userRepository.findAll().stream()
                .map(this::toUserAdminResponse)
                .toList();
    }

    @Transactional
    public UserAdminResponse createUser(CreateUserRequest req, User actor) {
        String normalizedEmail = req.email().trim().toLowerCase();
        if (userRepository.existsByEmailIgnoreCase(normalizedEmail)) {
            throw new IllegalArgumentException("A user with email '" + normalizedEmail + "' already exists.");
        }

        Role role = roleRepository.findById(req.roleId())
                .orElseThrow(() -> new ResourceNotFoundException("Role not found: " + req.roleId()));

        // Security check: Only SUPER_ADMIN can assign SUPER_ADMIN role
        if ("SUPER_ADMIN".equalsIgnoreCase(role.getName()) && !rbacService.isSuperAdmin(actor)) {
            throw new ForbiddenException("Only Super Admins can create users with the SUPER_ADMIN role.");
        }

        User newUser = User.builder()
                .email(normalizedEmail)
                .name(req.name() != null ? req.name().trim() : null)
                .role(role)
                .isActive(true)
                .build();

        User saved = userRepository.save(newUser);
        // Seed default visibility config based on the assigned role
        userVisibilityService.seedDefaultConfig(saved);
        auditLogService.log(actor, "USER_CREATED", "USER", saved.getId(),
                "User created: " + saved.getDisplayName() + " (" + saved.getEmail() + ") with role " + role.getName(),
                null,
                java.util.Map.of("email", saved.getEmail(), "role", role.getName()),
                null);
        return toUserAdminResponse(saved);
    }

    @Transactional
    public UserAdminResponse updateUser(UUID userId, UpdateUserRoleRequest req, User actor) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found: " + userId));

        boolean isBootstrapAdmin = UserService.isBootstrapAdminEmail(user.getEmail());
        boolean targetIsSuperAdmin = isBootstrapAdmin || (user.getRole() != null && "SUPER_ADMIN".equalsIgnoreCase(user.getRole().getName()));

        // Non-super-admins cannot modify super admins
        if (targetIsSuperAdmin && !rbacService.isSuperAdmin(actor)) {
            throw new ForbiddenException("Only Super Admins can modify Super Admin accounts.");
        }

        if (req.name() != null && !req.name().isBlank()) {
            user.setName(req.name().trim());
        }

        if (req.email() != null && !req.email().isBlank() && !req.email().equalsIgnoreCase(user.getEmail())) {
            if (isBootstrapAdmin) {
                throw new IllegalArgumentException("Cannot change email of bootstrap administrator account (" + user.getEmail() + ").");
            }
            String newEmail = req.email().trim().toLowerCase();
            if (userRepository.existsByEmailIgnoreCase(newEmail)) {
                throw new IllegalArgumentException("Email '" + newEmail + "' is already in use by another user.");
            }
            user.setEmail(newEmail);
        }

        if (req.isActive() != null) {
            if (isBootstrapAdmin && Boolean.FALSE.equals(req.isActive())) {
                throw new IllegalArgumentException("Cannot deactivate primary administrator account (" + user.getEmail() + ").");
            }
            // Block deactivation if the user is an active team manager
            if (Boolean.FALSE.equals(req.isActive()) && teamRepository.existsActiveByManagerId(user.getId())) {
                throw new IllegalArgumentException(
                        "Cannot deactivate '" + user.getDisplayName() + "' because they are currently managing one or more active teams. " +
                        "Please reassign the team(s) to another manager first.");
            }
            if (Boolean.FALSE.equals(req.isActive())) {
                requireNoCampaigns(user, "deactivate");
                requireNoContracts(user, "deactivate");
            }
            boolean wasActive = user.isActive();
            user.setActive(req.isActive());
            if (wasActive && Boolean.FALSE.equals(req.isActive())) {
                // Nothing may keep going out from a deactivated person's Gmail.
                campaignOffboardingService.pauseCampaignsOf(user, actor);
            }
        }

        if (req.roleId() != null) {
            Role role = roleRepository.findById(req.roleId())
                    .orElseThrow(() -> new ResourceNotFoundException("Role not found: " + req.roleId()));

            // Only Super Admins can assign SUPER_ADMIN role
            if ("SUPER_ADMIN".equalsIgnoreCase(role.getName()) && !rbacService.isSuperAdmin(actor)) {
                throw new ForbiddenException("Only Super Admins can assign the SUPER_ADMIN role.");
            }

            if (isBootstrapAdmin && !"SUPER_ADMIN".equalsIgnoreCase(role.getName())) {
                throw new IllegalArgumentException("Primary administrator account (" + user.getEmail() + ") must retain the SUPER_ADMIN role.");
            }

            // Block role change if user manages active teams and the new role is not SALES_MANAGER
            boolean newRoleIsSalesManager = "SALES_MANAGER".equalsIgnoreCase(role.getName());
            if (!newRoleIsSalesManager && teamRepository.existsActiveByManagerId(user.getId())) {
                throw new IllegalArgumentException(
                        "Cannot change the role of '" + user.getDisplayName() + "' because they are currently managing one or more active teams. " +
                        "Please reassign those teams to another manager before changing this user's role.");
            }

            boolean newRoleRunsCampaigns = "MARKETING".equalsIgnoreCase(role.getName())
                    || "ADMIN".equalsIgnoreCase(role.getName()) || "SUPER_ADMIN".equalsIgnoreCase(role.getName());
            if (!newRoleRunsCampaigns && !campaignRepository.findByOwnerId(user.getId()).isEmpty()) {
                throw new IllegalArgumentException(
                        "Cannot change the role of '" + user.getDisplayName() + "' because they own campaigns, and only admins and Marketing users can. " +
                        "Please reassign their campaigns to another Marketing user or an admin first.");
            }
            if ("MARKETING".equalsIgnoreCase(role.getName()) && contractOwnership.countOwnedBy(user.getId()) > 0) {
                throw new IllegalArgumentException(
                        "Cannot make '" + user.getDisplayName() + "' a Marketing user because they own contracts, which Marketing users cannot own. " +
                        "Please reassign their contracts to another user first (Reassignment).");
            }
            if ("MARKETING".equalsIgnoreCase(role.getName()) && !teamMemberRepository.findByUserId(user.getId()).isEmpty()) {
                throw new IllegalArgumentException(
                        "Cannot make '" + user.getDisplayName() + "' a Marketing user because they are in a team. " +
                        "Marketing users cannot be in teams: remove them from their teams first.");
            }

            user.setRole(role);
        } else if (Boolean.TRUE.equals(req.unassignRole())) {
            if (isBootstrapAdmin) {
                throw new IllegalArgumentException("Cannot remove role from primary administrator account (" + user.getEmail() + ").");
            }
            // Block role removal if user manages active teams
            if (teamRepository.existsActiveByManagerId(user.getId())) {
                throw new IllegalArgumentException(
                        "Cannot remove the role of '" + user.getDisplayName() + "' because they are currently managing one or more active teams. " +
                        "Please reassign those teams to another manager first.");
            }
            user.setRole(null);
        }

        UserAdminResponse result = toUserAdminResponse(userRepository.save(user));
        auditLogService.log(actor, "USER_UPDATED", "USER", userId,
                "User updated: " + user.getDisplayName() + " (" + user.getEmail() + ")",
                null, null, null);
        return result;
    }

    @Transactional
    public void deleteUser(UUID userId, User actor) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found: " + userId));

        if (UserService.isBootstrapAdminEmail(user.getEmail())) {
            throw new IllegalArgumentException("Cannot delete primary administrator account (" + user.getEmail() + ").");
        }

        boolean targetIsSuperAdmin = user.getRole() != null && "SUPER_ADMIN".equalsIgnoreCase(user.getRole().getName());
        if (targetIsSuperAdmin && !rbacService.isSuperAdmin(actor)) {
            throw new ForbiddenException("Only Super Admins can delete Super Admin accounts.");
        }

        if (actor != null && actor.getId().equals(userId)) {
            throw new IllegalArgumentException("You cannot delete your own account.");
        }

        // Block deletion if the user is an active team manager
        if (teamRepository.existsActiveByManagerId(userId)) {
            throw new IllegalArgumentException(
                    "Cannot delete '" + user.getDisplayName() + "' because they are currently managing one or more active teams. " +
                    "Please reassign those teams to another manager before deleting this user.");
        }

        requireNoCampaigns(user, "delete");
        requireNoContracts(user, "delete");

        // Find fallback primary administrator
        UUID fallbackAdminId = userRepository.findByEmailIgnoreCase("pardhesh.m@econz.net")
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

        String deletedName = user.getDisplayName();
        String deletedEmail = user.getEmail();
        userRepository.delete(user);
        auditLogService.log(actor, "USER_DELETED", "USER", userId,
                "User deleted: " + deletedName + " (" + deletedEmail + ")",
                java.util.Map.of("id", userId.toString(), "name", deletedName, "email", deletedEmail),
                null, null);
    }

    /** Like a team manager, someone who owns campaigns cannot be removed until the campaigns are handed on. */
    private void requireNoCampaigns(User user, String what) {
        long owned = campaignRepository.findByOwnerId(user.getId()).size();
        if (owned > 0) {
            throw new IllegalArgumentException(
                    "Cannot " + what + " '" + user.getDisplayName() + "' because they own " + owned + " campaign" + (owned == 1 ? "" : "s") + ". " +
                    "Please reassign their campaigns to another Marketing user or an admin first (Reassignment).");
        }
    }

    /**
     * The same for contracts: a contract always has an owner (and the database will not let its owner be deleted), so someone who
     * owns contracts cannot be removed until they are handed on.
     */
    private void requireNoContracts(User user, String what) {
        long owned = contractOwnership.countOwnedBy(user.getId());
        if (owned > 0) {
            throw new IllegalArgumentException(
                    "Cannot " + what + " '" + user.getDisplayName() + "' because they own " + owned + " contract" + (owned == 1 ? "" : "s") + ". " +
                    "Please reassign their contracts to another user first (Reassignment).");
        }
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
    public RoleResponse updateRolePermissions(UUID roleId, UpdateRolePermissionsRequest req, User actor) {
        Role role = roleRepository.findById(roleId)
                .orElseThrow(() -> new ResourceNotFoundException("Role not found: " + roleId));

        if ("SUPER_ADMIN".equalsIgnoreCase(role.getName()) && !rbacService.isSuperAdmin(actor)) {
            throw new ForbiddenException("Only Super Admins can modify Super Admin role permissions.");
        }

        List<Permission> permissions = permissionRepository.findAllById(req.permissionIds());
        role.setPermissions(new HashSet<>(permissions));

        Role savedRole = roleRepository.save(role);
        auditLogService.log(actor, "ROLE_PERMISSIONS_UPDATED", "ROLE", roleId,
                "Role permissions updated for: " + role.getName(),
                null,
                java.util.Map.of("roleName", role.getName(),
                        "permissionCount", String.valueOf(permissions.size())),
                null);
        return toRoleResponse(savedRole);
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

        auditLogService.log(actor, "USER_PERMISSION_OVERRIDE_SET", "USER", userId,
                (req.granted() ? "Granted" : "Revoked") + " permission '" + permission.getName() + "' for user " +
                        user.getDisplayName() + " (" + user.getEmail() + ")",
                null,
                java.util.Map.of("permissionName", permission.getName(), "granted", String.valueOf(req.granted())),
                null);
        return toUserPermissionResponse(userPerm);
    }

    @Transactional
    public void removeUserPermissionOverride(UUID userId, UUID permissionId) {
        userPermissionRepository.findByUserIdAndPermissionId(userId, permissionId)
                .ifPresent(up -> {
                    auditLogService.log(null, "USER_PERMISSION_OVERRIDE_REMOVED", "USER", userId,
                            "Permission override removed: '" + up.getPermission().getName() + "' for user " + userId,
                            java.util.Map.of("permissionName", up.getPermission().getName()),
                            null, null);
                    userPermissionRepository.delete(up);
                });
    }

    // ─── Mappers ──────────────────────────────────────────────────────────────

    private UserAdminResponse toUserAdminResponse(User u) {
        TeamSummaryResponse primaryTeam = teamMemberRepository.findPrimaryByUserId(u.getId())
                .map(tm -> new TeamSummaryResponse(tm.getTeam().getId(), tm.getTeam().getName(), tm.getTeam().isActive()))
                .orElse(null);

        return new UserAdminResponse(
                u.getId(),
                u.getDisplayName(),
                u.getEmail(),
                u.getProfilePicture(),
                u.getPhone(),
                u.getJobRole(),
                u.getLocation(),
                u.getRole() != null ? u.getRole().getName() : null,
                u.getRole() != null ? u.getRole().getId() : null,
                u.isActive(),
                u.getCreatedAt(),
                u.getUpdatedAt(),
                primaryTeam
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

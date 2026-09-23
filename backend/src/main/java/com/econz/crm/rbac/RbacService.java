package com.econz.crm.rbac;

import com.econz.crm.common.exception.ForbiddenException;
import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;

/**
 * Core RBAC service.
 *
 * Precedence:
 * 1. ADMIN bootstrap protection and ADMIN role -> all permissions granted.
 * 2. Explicit user-level DENY override (granted = false) -> denied.
 * 3. Explicit user-level GRANT override (granted = true) -> granted.
 * 4. Role-based permissions.
 * 5. Default deny.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class RbacService {

    private final UserPermissionRepository userPermissionRepository;
    private final PermissionRepository permissionRepository;

    /**
     * Throws ForbiddenException if the authenticated user does not have the
     * specified permission through their assigned role or user override.
     */
    public void requirePermission(User user, String permissionName) {
        if (!hasPermission(user, permissionName)) {
            log.warn("Access denied: user={} role={} requiredPermission={}",
                    user != null ? user.getEmail() : "anonymous",
                    user != null ? getRoleName(user) : "none",
                    permissionName);
            throw new ForbiddenException(
                    "You do not have permission to perform this action: " + permissionName);
        }
    }

    /**
     * Returns true if the user has the given permission according to the precedence rules.
     */
    public boolean hasPermission(User user, String permissionName) {
        if (user == null || !user.isActive()) {
            return false;
        }

        // 1. Admin bootstrap & ADMIN role check
        if (isAdmin(user)) {
            return true;
        }

        // 2 & 3. Explicit user-level permission override check
        if (user.getId() != null) {
            Optional<UserPermission> userOverride = userPermissionRepository
                    .findByUserIdAndPermissionName(user.getId(), permissionName);
            if (userOverride.isPresent()) {
                // Explicit user deny overrides role grant; explicit user grant overrides lack of role perm
                return userOverride.get().isGranted();
            }
        }

        // 4. Role-based permissions
        if (user.getRole() != null) {
            Set<String> permissions = user.getRole().getPermissionNames();
            if (permissions != null && permissions.contains(permissionName)) {
                return true;
            }
        } else {
            // Backward compat: treat no-role users as USER
            if (isUserPermission(permissionName)) {
                return true;
            }
        }

        // 5. Default deny
        return false;
    }

    /**
     * Computes the complete set of effective permission names for a user.
     */
    public Set<String> getEffectivePermissions(User user) {
        if (user == null || !user.isActive()) {
            return Set.of();
        }

        if (isAdmin(user)) {
            List<Permission> allPerms = permissionRepository.findAll();
            Set<String> names = new HashSet<>();
            for (Permission p : allPerms) {
                names.add(p.getName());
            }
            return names;
        }

        Set<String> effective = new HashSet<>();

        // Role permissions
        if (user.getRole() != null && user.getRole().getPermissionNames() != null) {
            effective.addAll(user.getRole().getPermissionNames());
        } else {
            // Legacy / no-role defaults
            effective.addAll(getDefaultUserPermissions());
        }

        // Apply user overrides
        if (user.getId() != null) {
            List<UserPermission> overrides = userPermissionRepository.findByUserId(user.getId());
            for (UserPermission up : overrides) {
                if (up.isGranted()) {
                    effective.add(up.getPermission().getName());
                } else {
                    effective.remove(up.getPermission().getName());
                }
            }
        }

        return effective;
    }

    /**
     * Convenience: checks whether the user holds the ADMIN role or is bootstrap admin.
     */
    public boolean isAdmin(User user) {
        if (user == null) return false;
        if (com.econz.crm.user.UserService.isBootstrapAdminEmail(user.getEmail())) {
            return true;
        }
        return user.getRole() != null && "ADMIN".equalsIgnoreCase(user.getRole().getName());
    }

    /**
     * Convenience: checks whether the user holds the VIEWER role.
     */
    public boolean isViewer(User user) {
        return user != null && user.getRole() != null && "VIEWER".equalsIgnoreCase(user.getRole().getName());
    }

    // ─── Helpers ──────────────────────────────────────────────────────────────

    private String getRoleName(User user) {
        return user.getRole() != null ? user.getRole().getName() : "NO_ROLE";
    }

    private boolean isUserPermission(String permissionName) {
        return getDefaultUserPermissions().contains(permissionName);
    }

    private Set<String> getDefaultUserPermissions() {
        return Set.of(
                "company.view", "company.create", "company.edit", "company.export", "company.assign_owner",
                "contact.view", "contact.create", "contact.edit", "contact.export", "contact.assign_owner",
                "deal.view", "deal.create", "deal.edit", "deal.export", "deal.assign_owner",
                "activity.view", "activity.create", "activity.edit",
                "activity.email.send", "email.thread.view", "email.thread.reply",
                "report.view", "report.export", "dashboard.view"
        );
    }
}

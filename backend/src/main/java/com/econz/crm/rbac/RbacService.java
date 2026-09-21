package com.econz.crm.rbac;

import com.econz.crm.common.exception.ForbiddenException;
import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.util.Set;

/**
 * Core RBAC service.
 *
 * Enforcement is role-level: a user's permissions are determined by
 * the permissions assigned to their role. Admin users can adjust
 * role-permission mappings through the Admin Console.
 *
 * If a user has no role assigned (e.g. legacy data), they are treated
 * as having the USER role for backward compatibility.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class RbacService {

    /**
     * Throws ForbiddenException if the authenticated user does not have the
     * specified permission through their assigned role.
     *
     * @param user           the authenticated CRM user
     * @param permissionName e.g. "company.create", "deal.delete"
     */
    public void requirePermission(User user, String permissionName) {
        if (!hasPermission(user, permissionName)) {
            log.warn("Access denied: user={} role={} requiredPermission={}",
                    user.getEmail(), getRoleName(user), permissionName);
            throw new ForbiddenException(
                    "You do not have permission to perform this action: " + permissionName);
        }
    }

    /**
     * Returns true if the user's role includes the given permission.
     * Users with no role assigned default to USER-equivalent: read/write CRM, no admin.
     */
    public boolean hasPermission(User user, String permissionName) {
        if (user == null) {
            return false;
        }
        if (isAdmin(user)) {
            return true;
        }
        if (user.getRole() == null) {
            // Backward compat: treat no-role users as USER (can do CRUD, not admin)
            return isUserPermission(permissionName);
        }
        Set<String> permissions = user.getRole().getPermissionNames();
        if (permissions != null && permissions.contains(permissionName)) {
            return true;
        }
        if (isUserPermission(permissionName) && !isViewer(user)) {
            return true;
        }
        return false;
    }

    /**
     * Convenience: checks whether the user holds the ADMIN role.
     */
    public boolean isAdmin(User user) {
        return user.getRole() != null && "ADMIN".equals(user.getRole().getName());
    }

    /**
     * Convenience: checks whether the user holds the VIEWER role.
     */
    public boolean isViewer(User user) {
        return user.getRole() != null && "VIEWER".equals(user.getRole().getName());
    }

    // ─── Helpers ──────────────────────────────────────────────────────────────

    private String getRoleName(User user) {
        return user.getRole() != null ? user.getRole().getName() : "NO_ROLE";
    }

    /**
     * Permissions granted to users with no assigned role (backward compat).
     * Mirrors the seeded USER role permissions.
     */
    private boolean isUserPermission(String permissionName) {
        return switch (permissionName) {
            case "company.view", "company.create", "company.edit", "company.delete",
                 "contact.view", "contact.create", "contact.edit", "contact.delete",
                 "deal.view", "deal.create", "deal.edit", "deal.delete",
                 "activity.view", "activity.create", "activity.edit", "activity.delete",
                 "activity.email.send", "email.thread.view", "email.thread.reply",
                 "report.view", "report.export", "dashboard.view" -> true;
            default -> false;
        };
    }
}

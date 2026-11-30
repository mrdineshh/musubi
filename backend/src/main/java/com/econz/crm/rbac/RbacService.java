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
 * 1. SUPER_ADMIN check (the SUPER_ADMIN role) -> all permissions granted.
 * 2. Explicit user-level DENY override (granted = false) -> denied.
 * 3. Explicit user-level GRANT override (granted = true) -> granted.
 * 4. Role-based permissions (from assigned role).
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

        // 1. Super Admin check (always has all permissions)
        if (isSuperAdmin(user)) {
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
        }

        // A person who has signed in but has no role yet may look at everything and change nothing
        if (hasNoRole(user)) {
            return isViewPermission(permissionName);
        }

        // 5. Default deny - no fallback to legacy permissions
        return false;
    }

    /** Signed in from the organisation, but an administrator has not given them a role yet. This is not a role anyone can assign. */
    public boolean hasNoRole(User user) {
        return user != null && user.getRole() == null;
    }

    /** The work areas someone without a role may look at. The administration screens and audit logs are not among them. */
    private static final Set<String> OPEN_AREAS = Set.of("company", "contact", "deal", "contract", "campaign", "activity", "report", "dashboard", "team");

    /** The permissions that only let someone read, in those areas. */
    public static boolean isViewPermission(String name) {
        if (name == null || name.indexOf('.') < 0) return false;
        String area = name.substring(0, name.indexOf('.'));
        String what = name.substring(name.indexOf('.') + 1);
        return OPEN_AREAS.contains(area) && (what.equals("view") || what.equals("view_all_records") || name.equals("team.view_members"));
    }

    /**
     * Computes the complete set of effective permission names for a user.
     */
    public Set<String> getEffectivePermissions(User user) {
        if (user == null || !user.isActive()) {
            return Set.of();
        }

        if (isSuperAdmin(user)) {
            List<Permission> allPerms = permissionRepository.findAll();
            Set<String> names = new HashSet<>();
            for (Permission p : allPerms) {
                names.add(p.getName());
            }
            return names;
        }

        Set<String> effective = new HashSet<>();

        if (hasNoRole(user)) {
            for (Permission p : permissionRepository.findAll()) {
                if (isViewPermission(p.getName())) effective.add(p.getName());
            }
        }

        // Role permissions
        if (user.getRole() != null && user.getRole().getPermissionNames() != null) {
            effective.addAll(user.getRole().getPermissionNames());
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
     * Checks whether the user is a Super Admin (holds the SUPER_ADMIN role).
     */
    public boolean isSuperAdmin(User user) {
        if (user == null || !user.isActive()) return false;
        return user.getRole() != null && "SUPER_ADMIN".equalsIgnoreCase(user.getRole().getName());
    }

    /**
     * Convenience: checks whether the user holds the ADMIN role (or is Super Admin).
     */
    public boolean isAdmin(User user) {
        if (user == null || !user.isActive()) return false;
        if (isSuperAdmin(user)) return true;
        return user.getRole() != null && "ADMIN".equalsIgnoreCase(user.getRole().getName());
    }

    /**
     * Convenience: checks whether the user holds the SALES_MANAGER role.
     */
    public boolean isSalesManager(User user) {
        return user != null && user.getRole() != null && "SALES_MANAGER".equalsIgnoreCase(user.getRole().getName());
    }

    /**
     * Convenience: checks whether the user holds the SALES_REPRESENTATIVE role.
     */
    public boolean isSalesRepresentative(User user) {
        return user != null && user.getRole() != null && "SALES_REPRESENTATIVE".equalsIgnoreCase(user.getRole().getName());
    }

    /** Convenience: checks whether the user holds the MARKETING role. */
    public boolean isMarketing(User user) {
        return user != null && user.getRole() != null && "MARKETING".equalsIgnoreCase(user.getRole().getName());
    }

    /** RevOps prepares contracts; RevOps Admin also approves and signs them. */
    public boolean isRevOps(User user) {
        return user != null && user.getRole() != null
                && ("REVOPS".equalsIgnoreCase(user.getRole().getName()) || "REVOPS_ADMIN".equalsIgnoreCase(user.getRole().getName()));
    }

    /** The Head of RevOps role: approves and signs contracts, and looks after every account's details. */
    public boolean isRevOpsAdmin(User user) {
        return user != null && user.getRole() != null && "REVOPS_ADMIN".equalsIgnoreCase(user.getRole().getName());
    }

    /** Roles that always see every company, contact and deal, whatever a stored visibility row says. */
    public boolean seesEverything(User user) {
        return hasNoRole(user) || isMarketing(user) || isRevOps(user);
    }

    /** Only admins and Marketing may own a campaign or send its emails, whatever else they were granted. */
    public boolean canRunCampaigns(User user) {
        return user != null && user.isActive() && (isAdmin(user) || isMarketing(user));
    }

    /**
     * Who may own a contract: admins, and anyone else who can work on contracts (edit them). Marketing never owns one, and neither
     * does a role that can only look at contracts.
     */
    public boolean canOwnContracts(User user) {
        return user != null && user.isActive() && (isAdmin(user) || (!isMarketing(user) && hasPermission(user, "contract.edit")));
    }

    // ─── Helpers ──────────────────────────────────────────────────────────────

    private String getRoleName(User user) {
        return user.getRole() != null ? user.getRole().getName() : "NO_ROLE";
    }
}

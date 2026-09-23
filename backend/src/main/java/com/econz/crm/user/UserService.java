package com.econz.crm.user;

import com.econz.crm.common.exception.UnauthorizedException;
import com.econz.crm.rbac.Role;
import com.econz.crm.rbac.RoleRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Set;

@Service
@RequiredArgsConstructor
@Slf4j
public class UserService {

    /**
     * Hard-coded bootstrap Super Admin emails.
     * These users will always be active and always hold the SUPER_ADMIN role.
     * They cannot be deactivated, deleted, or have their role changed.
     */
    public static final Set<String> BOOTSTRAP_ADMIN_EMAILS = Set.of(
            "pardhesh.m@econz.net",
            "dinesh.h@econz.net"
    );

    private final UserRepository userRepository;
    private final RoleRepository roleRepository;

    public static boolean isBootstrapAdminEmail(String email) {
        return email != null && BOOTSTRAP_ADMIN_EMAILS.contains(email.toLowerCase().trim());
    }

    /**
     * Authenticates a returning OAuth user against the CRM user registry.
     *
     * CONTROLLED ONBOARDING: This method does NOT auto-register unknown users.
     * A user must have been pre-created by an Admin or Super Admin before they
     * can log in. If the email is not found in the registry, an UnauthorizedException
     * is thrown and login is denied.
     *
     * Flow:
     *   1. Search by firebase_uid — return the user (update profile fields if changed).
     *   2. Search by email — link the firebase_uid to the pre-created account and return.
     *   3. Neither found — reject with UnauthorizedException.
     *
     * Bootstrap admins are guaranteed to always have SUPER_ADMIN role and active status,
     * even if manually changed in the DB.
     *
     * @param firebaseUid the UID from the verified Firebase ID token
     * @param email       the email from the Firebase ID token
     * @param name        the display name from the Firebase ID token (may be null)
     * @param photo       the profile photo URL from the Firebase ID token (may be null)
     * @return the authenticated, active CRM User entity
     * @throws UnauthorizedException if the email is not in the CRM user registry
     */
    @Transactional
    public User authenticateOAuthUser(String firebaseUid, String email, String name, String photo) {
        boolean isBootstrapAdmin = isBootstrapAdminEmail(email);

        // ── Step 1: Match by firebase_uid (returning user) ─────────────────────
        return userRepository.findByFirebaseUid(firebaseUid)
                .map(user -> {
                    // Update mutable profile fields from the OAuth token
                    if (email != null && !email.equalsIgnoreCase(user.getEmail())) {
                        user.setEmail(email);
                    }
                    if (name != null && !name.equals(user.getName())) {
                        user.setName(name);
                    }
                    if (photo != null && !photo.equals(user.getProfilePicture())) {
                        user.setProfilePicture(photo);
                    }

                    // Bootstrap admins are always elevated and kept active
                    if (isBootstrapAdmin || isBootstrapAdminEmail(user.getEmail())) {
                        user.setActive(true);
                        ensureSuperAdminRole(user);
                    }

                    return userRepository.save(user);
                })
                .orElseGet(() -> {
                    // ── Step 2: Match by email (pre-created user — first login) ──────────
                    User preCreated = (email != null)
                            ? userRepository.findByEmailIgnoreCase(email).orElse(null)
                            : null;

                    if (preCreated != null) {
                        // Link firebase UID and refresh profile from OAuth token
                        preCreated.setFirebaseUid(firebaseUid);
                        if (name != null) preCreated.setName(name);
                        if (photo != null) preCreated.setProfilePicture(photo);

                        // Bootstrap admins are always elevated and kept active
                        if (isBootstrapAdmin || isBootstrapAdminEmail(preCreated.getEmail())) {
                            preCreated.setActive(true);
                            ensureSuperAdminRole(preCreated);
                        }

                        return userRepository.save(preCreated);
                    }

                    // ── Step 3: Unknown user — DENY ACCESS ───────────────────────────────
                    // Controlled onboarding: only pre-registered users may access the CRM.
                    log.warn("Login rejected for unregistered email: {}. " +
                            "An Admin or Super Admin must create this user account first.", email);
                    throw new UnauthorizedException(
                            "Your email address (" + email + ") is not registered in the CRM. " +
                            "Please contact an administrator to request access.");
                });
    }

    /**
     * Ensures that a bootstrap admin always has the SUPER_ADMIN role.
     * If the role is missing from the DB (migration hasn't run yet), logs a warning.
     */
    private void ensureSuperAdminRole(User user) {
        if (user.getRole() == null || !"SUPER_ADMIN".equalsIgnoreCase(user.getRole().getName())) {
            roleRepository.findByName("SUPER_ADMIN").ifPresentOrElse(
                    user::setRole,
                    () -> log.warn("SUPER_ADMIN role not found in DB for bootstrap admin {}. " +
                            "Ensure V16 migration has been executed.", user.getEmail())
            );
        }
    }

    /**
     * Helper for backward compatibility. Delegates to isBootstrapAdminEmail.
     */
    public boolean isAdminEmail(String email) {
        return isBootstrapAdminEmail(email);
    }
}

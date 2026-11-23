package com.econz.crm.user;

import com.econz.crm.common.exception.UnauthorizedException;
import com.econz.crm.rbac.Role;
import com.econz.crm.rbac.RoleRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
@Slf4j
public class UserService {

    private final UserRepository userRepository;
    private final RoleRepository roleRepository;

    /**
     * Authenticates a returning OAuth user against the CRM user registry.
     *
     * CONTROLLED ONBOARDING: This method does NOT auto-register unknown users.
     * A user must have been pre-created by an Admin or Super Admin before they
     * can log in. If the email is not found in the registry, an UnauthorizedException
     * is thrown and login is denied.
     */
    @Transactional
    public User authenticateOAuthUser(String firebaseUid, String email, String name, String photo) {
        // ── Step 1: Match by firebase_uid (returning user) ─────────────────────
        return userRepository.findByFirebaseUid(firebaseUid)
                .map(user -> {
                    if (email != null && !email.equalsIgnoreCase(user.getEmail())) {
                        user.setEmail(email);
                    }
                    // The CRM owns the name (set at creation, editable by the user/admin); the identity
                    // provider's name is only a fallback for a user who has none.
                    if (name != null && (user.getName() == null || user.getName().isBlank())) {
                        user.setName(name);
                    }
                    if (photo != null && !photo.equals(user.getProfilePicture())) {
                        user.setProfilePicture(photo);
                    }

                    return userRepository.save(user);
                })
                .orElseGet(() -> {
                    // ── Step 2: Match by email (pre-created user — first login) ──────────
                    User preCreated = (email != null)
                            ? userRepository.findByEmailIgnoreCase(email).orElse(null)
                            : null;

                    if (preCreated != null) {
                        // A CRM account is linked to one sign-in identity. Never move it to another one that merely
                        // claims the same email: that would hand over the account (and, for the bootstrap address,
                        // super admin). An administrator can clear the link if a person's identity really changed.
                        if (preCreated.getFirebaseUid() != null && !preCreated.getFirebaseUid().equals(firebaseUid)) {
                            log.warn("Login rejected: {} is already linked to another sign-in identity", email);
                            throw new UnauthorizedException(
                                    "This CRM account is already linked to a different sign-in. Contact an administrator.");
                        }
                        preCreated.setFirebaseUid(firebaseUid);
                        if (name != null && (preCreated.getName() == null || preCreated.getName().isBlank())) {
                            preCreated.setName(name);
                        }
                        if (photo != null) preCreated.setProfilePicture(photo);

                        return userRepository.save(preCreated);
                    }

                    // ── Step 3: Unknown user — DENY ACCESS ───────────────────────────────
                    log.warn("Login rejected for unregistered email: {}. " +
                            "An Admin or Super Admin must create this user account first.", email);
                    throw new UnauthorizedException(
                            "Your email address (" + email + ") is not registered in the CRM. " +
                            "Please contact an administrator to request access.");
                });
    }
}

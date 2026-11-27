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
     * ONBOARDING: anyone whose verified email is in the organisation's domain gets an account on first sign-in,
     * with NO role: they can look at everything and change nothing until an administrator assigns a role.
     * Other addresses are refused (accounts that already exist keep working).
     */
    /** The email domains whose people may sign in. Exact domains only: a sub-domain is not included. */
    @org.springframework.beans.factory.annotation.Value("${app.auth.allowed-domains:econz.net}")
    private String allowedDomains = "econz.net";

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.econz.crm.audit.AuditLogService auditLogs;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.econz.crm.notification.NotificationService notifications;

    /** Every admin and super admin hears that someone is waiting for a role; sent once the account is saved. */
    private void tellAdmins(User joined) {
        if (notifications == null) return;
        var draft = com.econz.crm.notification.NotificationService.Draft.of(
                        com.econz.crm.notification.NotificationType.NEW_USER, "GENERAL",
                        "New person waiting for a role",
                        joined.getDisplayName() + " (" + joined.getEmail() + ") signed in for the first time and has view-only access. Assign a role in User Management.",
                        joined.getId(), joined.getDisplayName(), "/admin/users")
                .withPriority("HIGH")
                .withDedupe("new-user-" + joined.getId());
        for (String role : new String[] {"SUPER_ADMIN", "ADMIN"}) {
            for (User admin : userRepository.findByRole_NameOrderByCreatedAtAsc(role)) {
                notifications.notify(admin, null, draft);
            }
        }
    }

    boolean isOrganisationEmail(String email) {
        if (email == null) return false;
        int at = email.lastIndexOf('@');
        if (at <= 0) return false;
        String domain = email.substring(at + 1).trim().toLowerCase(java.util.Locale.ROOT);
        for (String allowed : allowedDomains.split(",")) {
            if (domain.equals(allowed.trim().toLowerCase(java.util.Locale.ROOT))) return true;
        }
        return false;
    }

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

                    // ── Step 3: first sign-in of someone in the organisation ─────────────
                    if (isOrganisationEmail(email)) {
                        User joined = userRepository.save(User.builder()
                                .firebaseUid(firebaseUid)
                                .email(email.trim().toLowerCase(java.util.Locale.ROOT))
                                .name(name != null && !name.isBlank() ? name : email.substring(0, email.indexOf('@')))
                                .profilePicture(photo)
                                .build());
                        log.info("New organisation user signed in for the first time: {}", joined.getEmail());
                        if (auditLogs != null) {
                            auditLogs.log(joined, "USER_SELF_REGISTERED", "USER", joined.getId(),
                                    "Signed in for the first time; view only until a role is assigned: " + joined.getEmail(), null, null, null);
                        }
                        tellAdmins(joined);
                        return joined;
                    }

                    // ── Step 4: Anyone else — DENY ACCESS ────────────────────────────────
                    log.warn("Login rejected for an address outside the organisation: {}", email);
                    throw new UnauthorizedException(
                            "Sign in with your organisation account (@" + allowedDomains.replace(",", ", @") + "). "
                            + email + " cannot use this application.");
                });
    }
}

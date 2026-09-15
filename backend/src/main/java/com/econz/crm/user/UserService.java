package com.econz.crm.user;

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
     * Finds an existing CRM user by Firebase UID, or creates one on first login.
     * Bootstrap admin emails automatically receive the ADMIN role and are always kept active.
     * New users otherwise receive the default USER role.
     * Called on every authenticated API request.
     */
    @Transactional
    public User findOrCreate(String firebaseUid, String email, String name, String profilePicture) {
        boolean isBootstrapAdmin = isBootstrapAdminEmail(email);

        return userRepository.findByFirebaseUid(firebaseUid)
                .map(user -> {
                    // Update user fields if changed
                    if (email != null && !email.equalsIgnoreCase(user.getEmail())) {
                        user.setEmail(email);
                    }
                    if (name != null && !name.equals(user.getName())) {
                        user.setName(name);
                    }
                    if (profilePicture != null && !profilePicture.equals(user.getProfilePicture())) {
                        user.setProfilePicture(profilePicture);
                    }

                    // Bootstrap admins are always guaranteed active status and ADMIN role
                    if (isBootstrapAdmin || isBootstrapAdminEmail(user.getEmail())) {
                        user.setActive(true);
                        if (user.getRole() == null || !"ADMIN".equalsIgnoreCase(user.getRole().getName())) {
                            roleRepository.findByName("ADMIN").ifPresent(user::setRole);
                        }
                    }

                    return userRepository.save(user);
                })
                .orElseGet(() -> {
                    // Check if user was pre-seeded or already exists by email
                    User existingByEmail = (email != null) ? userRepository.findByEmail(email).orElse(null) : null;
                    if (existingByEmail != null) {
                        existingByEmail.setFirebaseUid(firebaseUid);
                        if (name != null) existingByEmail.setName(name);
                        if (profilePicture != null) existingByEmail.setProfilePicture(profilePicture);
                        if (isBootstrapAdmin || isBootstrapAdminEmail(existingByEmail.getEmail())) {
                            existingByEmail.setActive(true);
                            roleRepository.findByName("ADMIN").ifPresent(existingByEmail::setRole);
                        }
                        return userRepository.save(existingByEmail);
                    }

                    // Look up appropriate role (ADMIN for bootstrap admin emails, USER for regular users)
                    Role assignedRole;
                    if (isBootstrapAdmin) {
                        assignedRole = roleRepository.findByName("ADMIN").orElse(null);
                        if (assignedRole == null) {
                            log.warn("ADMIN role not found in DB — ensure V2__rbac_seed.sql has been executed.");
                        }
                    } else {
                        assignedRole = roleRepository.findByName("USER").orElse(null);
                        if (assignedRole == null) {
                            log.warn("Default USER role not found in DB — user will have no role assigned. " +
                                    "Ensure V2__rbac_seed.sql has been executed.");
                        }
                    }

                    User newUser = User.builder()
                            .firebaseUid(firebaseUid)
                            .email(email)
                            .name(name)
                            .profilePicture(profilePicture)
                            .role(assignedRole)
                            .isActive(true)
                            .build();
                    return userRepository.save(newUser);
                });
    }

    public boolean isAdminEmail(String email) {
        return isBootstrapAdminEmail(email);
    }
}

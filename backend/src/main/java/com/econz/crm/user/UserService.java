package com.econz.crm.user;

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
     * Finds an existing CRM user by Firebase UID, or creates one on first login.
     * New users are assigned the default USER role.
     * Called on every authenticated API request.
     */
    @Transactional
    public User findOrCreate(String firebaseUid, String email, String name, String profilePicture) {
        return userRepository.findByFirebaseUid(firebaseUid).orElseGet(() -> {
            // Look up the default USER role; if not yet seeded, role will be null
            // (RbacService handles null role as USER for backward compatibility)
            Role defaultRole = roleRepository.findByName("USER").orElse(null);
            if (defaultRole == null) {
                log.warn("Default USER role not found in DB — user will have no role assigned. " +
                        "Ensure V2__rbac_seed.sql has been executed.");
            }

            User newUser = User.builder()
                    .firebaseUid(firebaseUid)
                    .email(email)
                    .name(name)
                    .profilePicture(profilePicture)
                    .role(defaultRole)
                    .isActive(true)
                    .build();
            return userRepository.save(newUser);
        });
    }
}

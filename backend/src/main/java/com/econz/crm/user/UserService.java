package com.econz.crm.user;

import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class UserService {

    private final UserRepository userRepository;

    /**
     * Finds an existing CRM user by Firebase UID, or creates one on first login.
     * Called on every authenticated API request.
     */
    @Transactional
    public User findOrCreate(String firebaseUid, String email, String name, String profilePicture) {
        return userRepository.findByFirebaseUid(firebaseUid).orElseGet(() -> {
            User newUser = User.builder()
                    .firebaseUid(firebaseUid)
                    .email(email)
                    .name(name)
                    .profilePicture(profilePicture)
                    .build();
            return userRepository.save(newUser);
        });
    }
}

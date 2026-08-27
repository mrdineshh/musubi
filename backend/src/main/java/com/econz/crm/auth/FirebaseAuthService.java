package com.econz.crm.auth;

import com.econz.crm.common.exception.UnauthorizedException;
import com.econz.crm.user.User;
import com.econz.crm.user.UserService;
import com.google.firebase.auth.FirebaseAuth;
import com.google.firebase.auth.FirebaseAuthException;
import com.google.firebase.auth.FirebaseToken;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
@Slf4j
public class FirebaseAuthService {

    private final UserService userService;

    /**
     * Verifies a Firebase ID token and returns (or creates) the corresponding CRM user.
     *
     * @param idToken raw Bearer token from Authorization header
     * @return authenticated CRM User entity
     * @throws UnauthorizedException if the token is invalid or expired
     */
    public User verifyAndGetUser(String idToken) {
        try {
            FirebaseToken decoded = FirebaseAuth.getInstance().verifyIdToken(idToken);
            return userService.findOrCreate(
                    decoded.getUid(),
                    decoded.getEmail(),
                    decoded.getName(),
                    decoded.getPicture()
            );
        } catch (FirebaseAuthException e) {
            log.warn("Firebase token verification failed: {}", e.getMessage());
            throw new UnauthorizedException("Invalid or expired authentication token.");
        }
    }
}

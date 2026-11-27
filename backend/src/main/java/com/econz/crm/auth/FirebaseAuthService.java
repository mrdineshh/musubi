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
     * Verifies a Firebase ID token and returns the corresponding CRM user.
     *
     * Someone from the organisation signing in for the first time gets an account with no role (view only).
     *
     * @param idToken raw Bearer token from Authorization header
     * @return authenticated CRM User entity
     * @throws UnauthorizedException if the token is invalid, expired, or the email is outside the organisation
     */
    public User verifyAndGetUser(String idToken) {
        try {
            FirebaseToken decoded = FirebaseAuth.getInstance().verifyIdToken(idToken);
            // Accounts are matched by email, and the bootstrap address becomes super admin, so the email must be one
            // the identity provider has verified. Google always verifies; this matters if another sign-in method
            // (for example email and password) is ever enabled in Firebase.
            if (!decoded.isEmailVerified()) {
                log.warn("Login rejected: unverified email {}", decoded.getEmail());
                throw new UnauthorizedException("Your sign-in email is not verified. Sign in with your Google work account.");
            }
            try {
                return userService.authenticateOAuthUser(decoded.getUid(), decoded.getEmail(), decoded.getName(), decoded.getPicture());
            } catch (org.springframework.dao.DataIntegrityViolationException alreadyCreated) {
                // the page's first requests arrive together, and another one created the account a moment ago
                return userService.authenticateOAuthUser(decoded.getUid(), decoded.getEmail(), decoded.getName(), decoded.getPicture());
            }
        } catch (FirebaseAuthException e) {
            log.warn("Firebase token verification failed: {}", e.getMessage());
            throw new UnauthorizedException("Invalid or expired authentication token.");
        }
        // UnauthorizedException from authenticateOAuthUser propagates up naturally
    }
}

package com.econz.crm.googleauth;

import com.econz.crm.email.UserOAuthToken;
import com.econz.crm.email.UserOAuthTokenRepository;
import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.List;

/**
 * Runs as the "google-connection-check" job (every few minutes). Asks Google whether each user's saved connection
 * still works, so one that died (password change, revoked access, admin policy) is flagged "reconnect needed" within
 * minutes, even for someone who is not using the CRM. The UI then shows the reconnect prompt, campaigns hold their
 * emails, and nothing has to fail first to find out.
 */
@Component
@RequiredArgsConstructor
@Slf4j
public class GoogleConnectionChecker {

    private final UserOAuthTokenRepository tokens;
    private final GoogleTokenService tokenService;
    private final PlatformTransactionManager txManager;

    public void checkAll() {
        List<User> users = new TransactionTemplate(txManager).execute(s -> tokens.findAllRefreshable().stream()
                .map(UserOAuthToken::getUser).toList());
        if (users == null) return;
        for (User user : users) {
            try {
                tokenService.verify(user);
            } catch (Exception e) {
                log.warn("[GoogleConnectionCheck] Could not check userId={}: {}", user.getId(), e.getMessage());
            }
        }
    }
}

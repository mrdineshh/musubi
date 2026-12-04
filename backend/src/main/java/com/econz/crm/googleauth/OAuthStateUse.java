package com.econz.crm.googleauth;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import java.sql.Timestamp;
import java.time.Instant;

/**
 * Remembers which sign-in "state" values have already come back from Google, so each one works once (V83). It is kept in
 * the database, not in memory, because the callback can reach any server instance.
 */
@Component
@RequiredArgsConstructor
public class OAuthStateUse {

    private final JdbcTemplate jdbc;

    /** @return true the first time this nonce is used, false if it was used before */
    public boolean claim(String nonce, Instant expiresAt) {
        jdbc.update("DELETE FROM oauth_state_used WHERE expires_at < ?", Timestamp.from(Instant.now()));
        return jdbc.update("INSERT INTO oauth_state_used (nonce, expires_at) VALUES (?, ?) ON CONFLICT (nonce) DO NOTHING",
                nonce, Timestamp.from(expiresAt)) == 1;
    }
}

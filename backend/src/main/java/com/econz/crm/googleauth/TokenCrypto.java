package com.econz.crm.googleauth;

import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import java.nio.ByteBuffer;
import java.security.SecureRandom;
import java.util.Base64;

/**
 * Encrypts OAuth tokens before they are written to the database (AES-256-GCM).
 *
 * Stored format: {@code enc1:} + base64(iv || ciphertext+tag).
 * Values without the prefix are treated as legacy plaintext and returned unchanged, which keeps
 * reads working for rows written before encryption was enabled.
 *
 * Fails closed: with no key the application refuses to start, unless ALLOW_PLAINTEXT_TOKENS=true is set
 * (local development), in which case values are stored as plaintext and a warning is logged.
 */
@Component
@Slf4j
public class TokenCrypto {

    private static final String PREFIX = "enc1:";
    private static final int IV_LEN = 12;
    private static final int TAG_BITS = 128;

    private final SecretKeySpec key;
    private final SecureRandom random = new SecureRandom();

    public TokenCrypto(GoogleOAuthProperties props) {
        SecretKeySpec k = null;
        String b64 = props.getTokenEncryptionKey();
        if (b64 != null && !b64.isBlank()) {
            byte[] raw = Base64.getDecoder().decode(b64.trim());
            if (raw.length != 32) {
                throw new IllegalStateException("app.google.oauth.token-encryption-key must decode to 32 bytes (AES-256)");
            }
            k = new SecretKeySpec(raw, "AES");
        } else if (props.isAllowPlaintextTokens()) {
            log.warn("[TokenCrypto] No token encryption key configured — OAuth tokens will be stored UNENCRYPTED "
                    + "(ALLOW_PLAINTEXT_TOKENS=true). Never use this against a shared or production database.");
        } else {
            throw new IllegalStateException("GOOGLE_TOKEN_ENC_KEY (base64, 32 bytes) is not set. Refusing to start, "
                    + "because OAuth tokens would be stored unencrypted. For local development without Google "
                    + "tokens set ALLOW_PLAINTEXT_TOKENS=true.");
        }
        this.key = k;
    }

    public boolean isEnabled() {
        return key != null;
    }

    public String encrypt(String plain) {
        if (plain == null || key == null) return plain;
        try {
            byte[] iv = new byte[IV_LEN];
            random.nextBytes(iv);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, key, new GCMParameterSpec(TAG_BITS, iv));
            byte[] ct = cipher.doFinal(plain.getBytes(java.nio.charset.StandardCharsets.UTF_8));
            ByteBuffer buf = ByteBuffer.allocate(iv.length + ct.length);
            buf.put(iv).put(ct);
            return PREFIX + Base64.getEncoder().encodeToString(buf.array());
        } catch (Exception e) {
            throw new IllegalStateException("Token encryption failed", e);
        }
    }

    public String decrypt(String stored) {
        if (stored == null || !stored.startsWith(PREFIX)) return stored;
        if (key == null) {
            throw new IllegalStateException("Encrypted token found but no encryption key is configured");
        }
        try {
            byte[] all = Base64.getDecoder().decode(stored.substring(PREFIX.length()));
            ByteBuffer buf = ByteBuffer.wrap(all);
            byte[] iv = new byte[IV_LEN];
            buf.get(iv);
            byte[] ct = new byte[buf.remaining()];
            buf.get(ct);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(TAG_BITS, iv));
            return new String(cipher.doFinal(ct), java.nio.charset.StandardCharsets.UTF_8);
        } catch (Exception e) {
            throw new IllegalStateException("Token decryption failed", e);
        }
    }
}

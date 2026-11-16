package com.econz.crm.googleauth;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.Base64;

import static org.junit.jupiter.api.Assertions.*;

class TokenCryptoTest {

    private static String key() {
        byte[] k = new byte[32];
        for (int i = 0; i < k.length; i++) k[i] = (byte) (i + 1);
        return Base64.getEncoder().encodeToString(k);
    }

    private static TokenCrypto crypto(String base64Key) {
        return crypto(base64Key, true);
    }

    private static TokenCrypto crypto(String base64Key, boolean allowPlaintext) {
        GoogleOAuthProperties p = new GoogleOAuthProperties();
        p.setTokenEncryptionKey(base64Key);
        p.setAllowPlaintextTokens(allowPlaintext);
        return new TokenCrypto(p);
    }

    @Test
    @DisplayName("without a key the application refuses to start unless plaintext is explicitly allowed")
    void failsClosedWithoutKey() {
        assertThrows(IllegalStateException.class, () -> crypto("", false));
        assertThrows(IllegalStateException.class, () -> crypto(null, false));
        assertDoesNotThrow(() -> crypto("", true));
    }

    @Test
    @DisplayName("encrypt/decrypt round-trips and never stores the plain token")
    void roundTrip() {
        TokenCrypto c = crypto(key());
        String enc = c.encrypt("ya29.secret-token");
        assertNotEquals("ya29.secret-token", enc);
        assertTrue(enc.startsWith("enc1:"));
        assertFalse(enc.contains("secret-token"));
        assertEquals("ya29.secret-token", c.decrypt(enc));
    }

    @Test
    @DisplayName("same token encrypts differently each time (random IV)")
    void randomIv() {
        TokenCrypto c = crypto(key());
        assertNotEquals(c.encrypt("abc"), c.encrypt("abc"));
    }

    @Test
    @DisplayName("legacy plaintext values are returned unchanged")
    void legacyPlaintext() {
        assertEquals("plain-legacy", crypto(key()).decrypt("plain-legacy"));
    }

    @Test
    @DisplayName("tampered ciphertext is rejected")
    void tamperDetected() {
        TokenCrypto c = crypto(key());
        String enc = c.encrypt("abc");
        String tampered = enc.substring(0, enc.length() - 2) + (enc.endsWith("A") ? "B=" : "A=");
        assertThrows(IllegalStateException.class, () -> c.decrypt(tampered));
    }

    @Test
    @DisplayName("without a key tokens pass through (development mode)")
    void disabledPassThrough() {
        TokenCrypto c = crypto("");
        assertFalse(c.isEnabled());
        assertEquals("abc", c.encrypt("abc"));
        assertEquals("abc", c.decrypt("abc"));
    }

    @Test
    @DisplayName("an encrypted value cannot be read when the key is missing")
    void encryptedWithoutKeyFails() {
        String enc = crypto(key()).encrypt("abc");
        assertThrows(IllegalStateException.class, () -> crypto("").decrypt(enc));
    }

    @Test
    @DisplayName("a key that is not 32 bytes is rejected at startup")
    void badKeyLength() {
        assertThrows(IllegalStateException.class,
                () -> crypto(Base64.getEncoder().encodeToString(new byte[16])));
    }
}

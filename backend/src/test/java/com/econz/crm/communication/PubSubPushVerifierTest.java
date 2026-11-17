package com.econz.crm.communication;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import static org.junit.jupiter.api.Assertions.*;

class PubSubPushVerifierTest {

    private static PubSubPushVerifier verifier(boolean enabled, String audience) {
        PubSubPushVerifier v = new PubSubPushVerifier();
        ReflectionTestUtils.setField(v, "authEnabled", enabled);
        ReflectionTestUtils.setField(v, "audience", audience);
        ReflectionTestUtils.setField(v, "serviceAccount", "invoker@testing-pardhesh.iam.gserviceaccount.com");
        return v;
    }

    @Test
    @DisplayName("auth disabled (local development) lets requests through")
    void disabled() {
        assertTrue(verifier(false, "").isAuthentic(null));
    }

    @Test
    @DisplayName("auth enabled but audience not configured fails closed")
    void failsClosedWhenNotConfigured() {
        assertFalse(verifier(true, "").isAuthentic("Bearer anything"));
        assertFalse(verifier(true, null).isAuthentic("Bearer anything"));
    }

    @Test
    @DisplayName("missing or non-bearer Authorization header is rejected")
    void missingHeader() {
        PubSubPushVerifier v = verifier(true, "https://api.example.com");
        assertFalse(v.isAuthentic(null));
        assertFalse(v.isAuthentic(""));
        assertFalse(v.isAuthentic("Basic abc"));
    }

    @Test
    @DisplayName("a garbage token is rejected (never throws)")
    void garbageToken() {
        assertFalse(verifier(true, "https://api.example.com").isAuthentic("Bearer not.a.jwt"));
    }

    @Test
    @DisplayName("rejects every request when no service account is configured, even with an audience")
    void rejectsWhenServiceAccountMissing() {
        PubSubPushVerifier v = verifier(true, "https://api.example.com");
        ReflectionTestUtils.setField(v, "serviceAccount", "");
        assertFalse(v.isAuthentic("Bearer a.b.c"));
        ReflectionTestUtils.setField(v, "serviceAccount", null);
        assertFalse(v.isAuthentic("Bearer a.b.c"));
    }
}

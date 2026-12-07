package com.econz.crm.auth;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;

import static org.junit.jupiter.api.Assertions.*;

class PublicEndpointGuardTest {

    @Test
    @DisplayName("path tricks that could make a private URL look public are refused")
    void detectsPathTrickery() {
        assertTrue(FirebaseAuthFilter.looksLikePathTrickery("/api/v1/public/sign/../../v1/users/me"));
        assertTrue(FirebaseAuthFilter.looksLikePathTrickery("/api/v1/public/sign/..;/v1/users/me"));
        assertTrue(FirebaseAuthFilter.looksLikePathTrickery("/api/v1/public/sign/%2e%2e/v1/users"));
        assertTrue(FirebaseAuthFilter.looksLikePathTrickery("/api/v1/public/campaign/..%2Fv1/users"));
        assertTrue(FirebaseAuthFilter.looksLikePathTrickery("/api/v1/public/sign/./x"));
        assertFalse(FirebaseAuthFilter.looksLikePathTrickery("/api/v1/contacts/3f2a6b7c-1d2e-4f5a-8b9c-0d1e2f3a4b5c"));
        assertFalse(FirebaseAuthFilter.looksLikePathTrickery("/api/v1/communications/email/attachments/1a1ed4f0/ANGjdJ8-x_y"));
    }

    @Test
    @DisplayName("public pages and campaign links get their own tiers; signed-in and Google-verified paths none")
    void classifiesTiers() {
        assertEquals(PublicRateLimiter.Tier.STRICT, FirebaseAuthFilter.publicTier("/api/v1/public/sign"));
        assertEquals(PublicRateLimiter.Tier.STRICT, FirebaseAuthFilter.publicTier("/api/v1/public/sign/verify"));
        assertEquals(PublicRateLimiter.Tier.STRICT, FirebaseAuthFilter.publicTier("/api/v1/public/campaign/unsubscribe/abc"));
        assertEquals(PublicRateLimiter.Tier.STRICT, FirebaseAuthFilter.publicTier("/api/v1/integrations/google/oauth/callback"));
        assertEquals(PublicRateLimiter.Tier.TRACKING, FirebaseAuthFilter.publicTier("/api/v1/public/campaign/t/o/abc"));
        assertNull(FirebaseAuthFilter.publicTier("/api/v1/gmail/webhook"));
        assertNull(FirebaseAuthFilter.publicTier("/api/v1/internal/jobs/x"));
        assertNull(FirebaseAuthFilter.publicTier("/api/v1/contacts"));
    }

    @Test
    @DisplayName("the client address is the last X-Forwarded-For entry (the one Cloud Run adds)")
    void clientIpIsLastForwardedEntry() {
        MockHttpServletRequest r = new MockHttpServletRequest();
        r.addHeader("X-Forwarded-For", "1.1.1.1, 9.9.9.9");
        assertEquals("9.9.9.9", FirebaseAuthFilter.clientIp(r));
        MockHttpServletRequest plain = new MockHttpServletRequest();
        plain.setRemoteAddr("5.5.5.5");
        assertEquals("5.5.5.5", FirebaseAuthFilter.clientIp(plain));
    }

    @Test
    @DisplayName("through our load balancer the client is the entry before its address; forged entries are ignored")
    void clientIpBehindLoadBalancer() {
        java.util.Set<String> lb = java.util.Set.of("34.110.191.42");
        MockHttpServletRequest viaLb = new MockHttpServletRequest();
        viaLb.addHeader("X-Forwarded-For", "6.6.6.6, 9.9.9.9, 34.110.191.42");   // forged, client, load balancer
        assertEquals("9.9.9.9", FirebaseAuthFilter.clientIp(viaLb, lb));
        MockHttpServletRequest direct = new MockHttpServletRequest();
        direct.addHeader("X-Forwarded-For", "34.110.191.42, 9.9.9.9");           // run.app directly, forged LB entry
        assertEquals("9.9.9.9", FirebaseAuthFilter.clientIp(direct, lb));
        MockHttpServletRequest onlyLb = new MockHttpServletRequest();
        onlyLb.addHeader("X-Forwarded-For", "34.110.191.42");
        assertEquals("34.110.191.42", FirebaseAuthFilter.clientIp(onlyLb, lb));
        assertEquals(java.util.Set.of("34.110.191.42"), new TrustedProxies(" 34.110.191.42 , ").addresses());
        assertTrue(new TrustedProxies("").addresses().isEmpty());
    }

    @Test
    @DisplayName("each tier has its own per-address limit")
    void tiersLimitSeparately() {
        PublicRateLimiter limiter = new PublicRateLimiter(2, 3);
        long now = 1_000_000L;
        assertEquals(0, limiter.tryAcquire("1.2.3.4", PublicRateLimiter.Tier.STRICT, now));
        assertEquals(0, limiter.tryAcquire("1.2.3.4", PublicRateLimiter.Tier.STRICT, now));
        assertTrue(limiter.tryAcquire("1.2.3.4", PublicRateLimiter.Tier.STRICT, now) > 0);
        assertEquals(0, limiter.tryAcquire("5.6.7.8", PublicRateLimiter.Tier.STRICT, now), "another address is not affected");
        assertEquals(0, limiter.tryAcquire("1.2.3.4", PublicRateLimiter.Tier.TRACKING, now), "tracking has its own budget");
        assertEquals(0, limiter.tryAcquire("1.2.3.4", PublicRateLimiter.Tier.STRICT, now + 60_001), "a new window starts");
    }
}

package com.econz.crm.auth;

import org.junit.jupiter.api.Test;

import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

class ApiRateLimiterTest {

    private final UUID user = UUID.randomUUID();

    @Test
    void allowsUpToTheLimitThenRejectsWithRetryAfter() {
        ApiRateLimiter limiter = new ApiRateLimiter(3);
        for (int i = 0; i < 3; i++) assertEquals(0, limiter.tryAcquire(user, 1_000));
        int retry = limiter.tryAcquire(user, 11_000);
        assertTrue(retry > 0 && retry <= 60, "retry=" + retry);
    }

    @Test
    void windowResetsAfterAMinute() {
        ApiRateLimiter limiter = new ApiRateLimiter(1);
        assertEquals(0, limiter.tryAcquire(user, 0));
        assertTrue(limiter.tryAcquire(user, 1) > 0);
        assertEquals(0, limiter.tryAcquire(user, 60_000));
    }

    @Test
    void usersAreCountedSeparatelyAndZeroDisablesTheLimit() {
        ApiRateLimiter limiter = new ApiRateLimiter(1);
        assertEquals(0, limiter.tryAcquire(user, 0));
        assertEquals(0, limiter.tryAcquire(UUID.randomUUID(), 0));
        ApiRateLimiter off = new ApiRateLimiter(0);
        for (int i = 0; i < 100; i++) assertEquals(0, off.tryAcquire(user, 0));
    }
}

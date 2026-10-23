package com.econz.crm.auth;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Per-user request cap, a guard against runaway clients and abuse of a stolen token - not a billing control.
 * Fixed one-minute windows held in memory, so the cap applies per Cloud Run instance; the limit is set well above
 * what the web app and the extension generate. {@code app.rate-limit.requests-per-minute=0} disables it.
 */
@Component
public class ApiRateLimiter {

    private static final long WINDOW_MS = 60_000L;

    private record Window(long startedAt, int count) {}

    private final ConcurrentHashMap<UUID, Window> windows = new ConcurrentHashMap<>();
    private final int limit;

    public ApiRateLimiter(@Value("${app.rate-limit.requests-per-minute:600}") int limit) {
        this.limit = limit;
    }

    /** @return 0 when the request may proceed, otherwise the seconds until the user's window resets */
    public int tryAcquire(UUID userId) {
        return tryAcquire(userId, System.currentTimeMillis());
    }

    int tryAcquire(UUID userId, long now) {
        if (limit <= 0) return 0;
        if (windows.size() > 10_000) windows.entrySet().removeIf(e -> now - e.getValue().startedAt() >= WINDOW_MS);

        Window w = windows.merge(userId, new Window(now, 1),
                (old, fresh) -> now - old.startedAt() >= WINDOW_MS ? fresh : new Window(old.startedAt(), old.count() + 1));
        if (w.count() <= limit) return 0;
        return (int) Math.max(1, (WINDOW_MS - (now - w.startedAt()) + 999) / 1000);
    }
}

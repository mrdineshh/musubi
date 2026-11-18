package com.econz.crm.auth;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.util.concurrent.ConcurrentHashMap;

/**
 * Per-IP request cap for the endpoints that need no CRM sign-in (the customer signing page, unsubscribe, the Google
 * OAuth callback and the campaign open/click links). Fixed one-minute windows in memory, per Cloud Run instance.
 *
 * Two tiers: STRICT for pages a person uses (signing, unsubscribe, OAuth callback) and TRACKING for campaign opens and
 * clicks, which is much higher because Gmail fetches images for all its users from a small pool of Google addresses.
 * Google's own pushes (Gmail, Calendar, Pub/Sub, Scheduler) are not limited here: they are verified by token instead.
 * A limit of 0 turns a tier off.
 */
@Component
public class PublicRateLimiter {

    public enum Tier { STRICT, TRACKING }

    private static final long WINDOW_MS = 60_000L;

    private record Window(long startedAt, int count) {}

    private final ConcurrentHashMap<String, Window> windows = new ConcurrentHashMap<>();
    private final int strictLimit;
    private final int trackingLimit;

    public PublicRateLimiter(@Value("${app.rate-limit.public-requests-per-minute:60}") int strictLimit,
                             @Value("${app.rate-limit.tracking-requests-per-minute:1200}") int trackingLimit) {
        this.strictLimit = strictLimit;
        this.trackingLimit = trackingLimit;
    }

    /** @return 0 when the request may proceed, otherwise the seconds until this address's window resets */
    public int tryAcquire(String clientIp, Tier tier) {
        return tryAcquire(clientIp, tier, System.currentTimeMillis());
    }

    int tryAcquire(String clientIp, Tier tier, long now) {
        int limit = tier == Tier.STRICT ? strictLimit : trackingLimit;
        if (limit <= 0 || clientIp == null || clientIp.isBlank()) return 0;
        if (windows.size() > 50_000) windows.entrySet().removeIf(e -> now - e.getValue().startedAt() >= WINDOW_MS);
        Window w = windows.merge(tier + "|" + clientIp, new Window(now, 1),
                (old, fresh) -> now - old.startedAt() >= WINDOW_MS ? fresh : new Window(old.startedAt(), old.count() + 1));
        if (w.count() <= limit) return 0;
        return (int) Math.max(1, (WINDOW_MS - (now - w.startedAt()) + 999) / 1000);
    }
}

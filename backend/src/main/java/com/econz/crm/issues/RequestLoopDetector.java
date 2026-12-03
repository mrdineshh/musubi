package com.econz.crm.issues;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Notices a screen that asks for the same thing over and over (a loop in the page, not a person clicking). It counts
 * reads of one address by one person in a minute; past the limit the address is recorded once for that minute. Only the
 * address as declared in the code (no ids) and a person's id are kept. Counting is in memory, per server instance.
 */
@Component
public class RequestLoopDetector {

    private static final long WINDOW_MS = 60_000;
    private static final int MAX_TRACKED = 5_000;

    /** Addresses the application itself asks for on a timer. */
    private static final java.util.regex.Pattern ON_A_TIMER = java.util.regex.Pattern.compile(
            "/(changes|notifications|presence|heartbeat|health|live|events|stream)(/|$)");

    private static final class Window {
        long started;
        int count;
        boolean reported;
    }

    private final Map<String, Window> windows = new ConcurrentHashMap<>();

    @Value("${app.issues.loop-requests-per-minute:90}")
    private int limit = 90;

    /** @return true when this request is the one that crosses the limit for its minute */
    public boolean crossesLimit(UUID user, String method, String route, long nowMs) {
        if (user == null || !"GET".equals(method) || route == null || ON_A_TIMER.matcher(route).find()) return false;
        if (windows.size() > MAX_TRACKED) windows.values().removeIf(w -> nowMs - w.started > WINDOW_MS);
        if (windows.size() > MAX_TRACKED) return false;   // a flood of different addresses: stop counting rather than grow
        Window w = windows.computeIfAbsent(user + "|" + route, k -> new Window());
        synchronized (w) {
            if (nowMs - w.started > WINDOW_MS) {
                w.started = nowMs;
                w.count = 0;
                w.reported = false;
            }
            w.count++;
            if (w.count > limit && !w.reported) {
                w.reported = true;
                return true;
            }
            return false;
        }
    }

    int limit() { return limit; }
}

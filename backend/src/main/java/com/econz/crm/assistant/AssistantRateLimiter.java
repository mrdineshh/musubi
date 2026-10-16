package com.econz.crm.assistant;

import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.time.LocalDateTime;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Per-user guard in front of the model, which costs money on every call.
 *
 * <ul>
 *   <li>concurrency and per-minute rate are tracked in memory (per server instance: with N instances a user can
 *       reach at most N times the limit, which is fine for abuse protection);</li>
 *   <li>the rolling 24-hour token budget is summed from the saved answers, so it is exact and shared by all
 *       instances.</li>
 * </ul>
 *
 * Usage: call {@link #acquire} before doing work and {@link #release} in a {@code finally}.
 */
@Component
@RequiredArgsConstructor
@Slf4j
public class AssistantRateLimiter {

    private final AssistantProperties props;
    private final AiMessageRepository messages;

    private final Map<UUID, Deque<Long>> recent = new ConcurrentHashMap<>();
    private final Map<UUID, AtomicInteger> inFlight = new ConcurrentHashMap<>();

    /** @throws RateLimitException when a limit is hit; nothing is held in that case. */
    public void acquire(User user) {
        AssistantProperties.Limits limits = props.limits();
        UUID id = user.getId();

        boolean concurrencyHeld = false;
        if (limits.maxConcurrent() > 0) {
            AtomicInteger counter = inFlight.computeIfAbsent(id, k -> new AtomicInteger());
            if (counter.incrementAndGet() > limits.maxConcurrent()) {
                counter.decrementAndGet();
                throw new RateLimitException(
                        "You already have " + limits.maxConcurrent() + " questions being answered. Please wait for one to finish.", 5);
            }
            concurrencyHeld = true;
        }

        try {
            if (limits.requestsPerMinute() > 0) {
                Deque<Long> window = recent.computeIfAbsent(id, k -> new ArrayDeque<>());
                long now = System.currentTimeMillis();
                synchronized (window) {
                    while (!window.isEmpty() && now - window.peekFirst() > 60_000) window.pollFirst();
                    if (window.size() >= limits.requestsPerMinute()) {
                        int wait = (int) Math.max(1, (60_000 - (now - window.peekFirst())) / 1000);
                        throw new RateLimitException(
                                "You're sending messages too quickly. Please try again in " + wait + " seconds.", wait);
                    }
                    window.addLast(now);
                }
            }

            if (limits.dailyTokenLimit() > 0) {
                Long used = messages.sumTokensSince(id, LocalDateTime.now().minusHours(24));
                if (used != null && used >= limits.dailyTokenLimit()) {
                    log.warn("[Assistant] daily token budget reached for {} ({} >= {})", user.getEmail(), used, limits.dailyTokenLimit());
                    throw new RateLimitException(
                            "You've reached the AI assistant's usage limit for now. It frees up gradually over the next 24 hours.", 3600);
                }
            }
        } catch (RuntimeException e) {
            if (concurrencyHeld) release(user);
            throw e;
        }
    }

    public void release(User user) {
        if (props.limits().maxConcurrent() <= 0) return;
        AtomicInteger counter = inFlight.get(user.getId());
        if (counter != null && counter.decrementAndGet() < 0) counter.set(0);
    }
}

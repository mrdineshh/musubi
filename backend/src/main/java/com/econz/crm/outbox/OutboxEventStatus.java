package com.econz.crm.outbox;

/**
 * Lifecycle states of an outbox event row.
 *
 * PENDING   → event has been written transactionally; not yet published.
 * PUBLISHED → successfully published to Pub/Sub; terminal success state.
 * FAILED    → last publish attempt failed; eligible for retry based on available_at.
 * DEAD      → exceeded maxAttempts; no longer retried; must be investigated manually.
 */
public enum OutboxEventStatus {
    PENDING,
    PUBLISHED,
    FAILED,
    DEAD
}

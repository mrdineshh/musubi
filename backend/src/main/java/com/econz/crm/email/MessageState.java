package com.econz.crm.email;

/**
 * Lifecycle / synchronization state of an individual CRM email message.
 *
 * V3 spec §6.3:
 * - ACTIVE        : message is live in CRM and present in Gmail.
 * - DELETED       : Gmail deletion detected; message soft-deleted in CRM per
 *                   retention policy (§13.2). deleted_at is set.
 * - SYNC_PENDING  : message has been queued for synchronization but the
 *                   Gmail content fetch has not yet completed.
 * - SYNC_ERROR    : synchronization failed; message is in an incomplete
 *                   state and will be retried by reconciliation.
 */
public enum MessageState {

    /** Message is fully persisted and active. */
    ACTIVE,

    /**
     * Gmail deletion has been detected. deleted_at is set; the CRM row
     * is soft-deleted according to the final retention policy.
     */
    DELETED,

    /**
     * The Gmail message identifier has been received (e.g. via webhook or
     * extension) but the full content fetch (body, headers, attachments)
     * has not yet completed.
     */
    SYNC_PENDING,

    /**
     * A synchronization attempt failed. The message may have incomplete
     * content and will be retried by the reconciliation scheduler.
     */
    SYNC_ERROR
}

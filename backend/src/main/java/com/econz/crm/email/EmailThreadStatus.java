package com.econz.crm.email;

/**
 * Lifecycle status of a CRM email thread.
 *
 * V3 spec §6.2 / §6.3:
 * - ACTIVE     : thread is live in CRM and Gmail.
 * - DELETED    : all messages have been deleted in Gmail and CRM representation
 *                has been marked per the deletion synchronization policy.
 * - SYNC_ERROR : synchronization failed; thread requires manual intervention
 *                or reconciliation.
 */
public enum EmailThreadStatus {

    /** Thread is live and accessible. */
    ACTIVE,

    /**
     * Thread has been removed from Gmail and the CRM representation
     * has been soft-deleted per the sync policy (§13.2).
     */
    DELETED,

    /**
     * A non-transient synchronization error occurred; thread is in an
     * inconsistent state and needs reconciliation.
     */
    SYNC_ERROR
}

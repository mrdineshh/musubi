package com.econz.crm.meeting;

/**
 * Execution status for a CalendarSyncJob.
 */
public enum CalendarSyncJobStatus {
    /** Sync execution is currently underway. */
    RUNNING,

    /** Sync completed successfully (all or partial events processed). */
    COMPLETED,

    /** Sync failed due to network, auth, or processing exceptions. */
    FAILED
}

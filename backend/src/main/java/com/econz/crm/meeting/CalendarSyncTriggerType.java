package com.econz.crm.meeting;

/**
 * Identifies the trigger source for a Calendar synchronization job.
 */
public enum CalendarSyncTriggerType {
    /** Triggered by incoming Google Calendar push notification webhook. */
    WEBHOOK,

    /** Triggered manually by the user via UI or API. */
    MANUAL,

    /** Initial full sync on first account connection. */
    INITIAL_SYNC,

    /** Incremental sync trigger. */
    INCREMENTAL,

    /** Triggered upon account reconnect / token refresh. */
    RECONNECT,

    /** Triggered by background recovery / sync token 410 reset. */
    RECOVERY,

    /** Triggered by the periodic reconciliation scheduler (safety-net, drift correction). */
    SCHEDULED
}

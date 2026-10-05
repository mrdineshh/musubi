package com.econz.crm.meeting;

/**
 * Lifecycle status of a Google Calendar events.watch() channel.
 */
public enum WatchStatus {
    /** Watch channel is active and receiving push notifications. */
    ACTIVE,

    /** Watch channel is nearing its expiration time (< 48h remaining). */
    EXPIRING,

    /** Watch channel has expired and is pending renewal. */
    EXPIRED,

    /** Watch registration or renewal encountered an error. */
    FAILED,

    /** Watch was deliberately stopped (e.g. user disconnected). */
    STOPPED
}

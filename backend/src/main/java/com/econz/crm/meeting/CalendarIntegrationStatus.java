package com.econz.crm.meeting;

/**
 * Health status of a user's Google Calendar OAuth integration.
 * Mirrors {@code GmailIntegrationStatus} for design consistency.
 */
public enum CalendarIntegrationStatus {
    /** Active and valid OAuth scopes confirmed. */
    CONNECTED,
    /** Credentials expired or revoked; user must re-authorize. */
    REAUTH_REQUIRED,
    /** User deliberately disconnected. */
    DISCONNECTED,
    /** Connected but required Calendar scopes are missing. */
    SCOPE_INCOMPLETE
}

package com.econz.crm.email;

/**
 * Lifecycle status of a user's Gmail integration with Econz CRM.
 *
 * V3 spec §6.4 — gmail_integration_state table:
 * - CONNECTED         : active; valid OAuth scopes confirmed.
 * - DISCONNECTED      : user revoked access or removed the integration.
 * - SCOPE_INCOMPLETE  : connected but required Gmail scopes are missing.
 * - ERROR             : last health-check or sync failed; requires re-auth.
 */
public enum GmailIntegrationStatus {

    /** Integration is active and all required Gmail scopes are confirmed. */
    CONNECTED,

    /**
     * User explicitly disconnected or OAuth tokens were revoked.
     * Re-authentication is required to restore the integration.
     */
    DISCONNECTED,

    /**
     * The user authenticated but did not grant all required Gmail scopes.
     * The integration is partially active; re-consent is required.
     */
    SCOPE_INCOMPLETE,

    /**
     * The last sync or health-check failed with a non-transient error.
     * last_error_message contains details. Re-authentication may be required.
     */
    ERROR,

    /**
     * Google no longer accepts the saved connection (revoked, expired or never granted).
     * The user must reconnect Google; the Gmail history cursor is preserved so no mail is skipped.
     */
    REAUTH_REQUIRED
}

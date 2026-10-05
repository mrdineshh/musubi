package com.econz.crm.email;

/**
 * Identifies the system component that created or synchronized a CRM email message.
 *
 * V3 spec §6.3 — web_source field on email_messages:
 * - CRM            : message was sent from the CRM compose window.
 * - GMAIL_EXTENSION: message was stored/discovered by the Chrome extension
 *                    via Store in CRM or auto-log flow.
 * - GMAIL_SYNC     : message was brought in by the backend Gmail watch /
 *                    Pub/Sub notification or reconciliation scheduler.
 */
public enum WebSource {

    /**
     * Message originated from a CRM-initiated send
     * (POST /api/v1/communications/email/send).
     */
    CRM,

    /**
     * Message was imported by the Chrome extension through the
     * Store in CRM or auto-log extension action.
     */
    GMAIL_EXTENSION,

    /**
     * Message was synchronized by the backend Gmail watch/Pub/Sub
     * notification pipeline or daily reconciliation scheduler.
     */
    GMAIL_SYNC
}

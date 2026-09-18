package com.econz.crm.event;

/**
 * Stable, versioned event type names for all CRM domain events.
 *
 * These strings are written into outbox_events.event_type and into the
 * CrmEventEnvelope published to Pub/Sub. They must never be renamed once
 * consumers are deployed, as downstream subscribers key on them.
 */
public enum CrmEventType {

    // ── Company ───────────────────────────────────────────────────────────────
    COMPANY_CREATED,
    COMPANY_UPDATED,
    COMPANY_DELETED,

    // ── Contact ───────────────────────────────────────────────────────────────
    CONTACT_CREATED,
    CONTACT_UPDATED,
    CONTACT_DELETED,

    // ── Deal ──────────────────────────────────────────────────────────────────
    DEAL_CREATED,
    DEAL_UPDATED,
    DEAL_DELETED,

    // ── Activity ──────────────────────────────────────────────────────────────
    ACTIVITY_CREATED,
    ACTIVITY_UPDATED,
    ACTIVITY_DELETED,

    // ── Association ───────────────────────────────────────────────────────────
    ASSOCIATION_CREATED,
    ASSOCIATION_DELETED,

    // ── Custom Properties ─────────────────────────────────────────────────────
    CUSTOM_PROPERTY_CREATED,
    CUSTOM_PROPERTY_UPDATED,
    CUSTOM_PROPERTY_DELETED,
    CUSTOM_PROPERTY_VALUE_UPDATED,

    // ── Communications ────────────────────────────────────────────────────────
    EMAIL_SENT,

    /**
     * Emitted AFTER an inbound Gmail reply has been fully persisted in the database
     * as a new EMAIL activity. This is an internal CRM event — it is NOT the raw
     * Gmail push notification. The Gmail notification is the external trigger;
     * EMAIL_RECEIVED is the CRM semantic event for audit and future integrations.
     */
    EMAIL_RECEIVED
}

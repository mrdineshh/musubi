package com.econz.crm.event;

/**
 * Stable, versioned event type names for all CRM domain events.
 *
 * These strings are written into outbox_events.event_type and into the
 * CrmEventEnvelope published to Pub/Sub. They must never be renamed once
 * consumers are deployed, as downstream subscribers key on them.
 *
 * V3 events (spec §15.1) are grouped at the bottom.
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

    // ── Communications (V2) ───────────────────────────────────────────────────

    /** CRM successfully created a sent EMAIL Activity and EmailMessage. */
    EMAIL_SENT,

    /**
     * An inbound Gmail reply has been fully persisted as a new EMAIL activity.
     * This is a CRM semantic event — NOT the raw Gmail push notification.
     */
    EMAIL_RECEIVED,

    // ── Email V3 events (spec §15.1) ──────────────────────────────────────────

    /**
     * Emitted when a new CRM email thread is established (via CRM compose,
     * Chrome extension Store in CRM, or auto-log of owned contact's email).
     * Payload: crmThreadId, contactId, initiatedByUserId, gmailThreadId.
     */
    EMAIL_THREAD_CREATED,

    /**
     * Emitted when a user explicitly stores a Gmail thread in CRM via the
     * Chrome extension Store in CRM action.
     * Payload: crmThreadId, contactId, actorUserId, gmailThreadId, messageCount.
     */
    EMAIL_STORED,

    /**
     * Emitted when Gmail deletion synchronization marks a CRM email message
     * as deleted. Payload: emailMessageId, gmailMessageId, crmThreadId,
     * detectedAt.
     */
    EMAIL_MESSAGE_DELETED,

    /**
     * Emitted when the Chrome extension creates a new Contact from a Gmail
     * message context (unknown sender flow, spec §5.2).
     * Payload: contactId, createdByUserId, sourceGmailAddress, gmailThreadId.
     */
    CONTACT_CREATED_FROM_EMAIL,

    /**
     * Emitted when the Loop In Owner action successfully routes a Gmail
     * conversation to the Contact's primary owner (spec §5.3).
     * Payload: contactId, actorUserId, ownerUserId, gmailThreadId.
     */
    EMAIL_OWNER_ROUTED,

    /**
     * Emitted when a synchronization failure is non-transient or terminal.
     * Payload: crmThreadId or gmailThreadId, gmailMessageId (if known),
     * failureReason, attemptCount.
     */
    EMAIL_SYNC_FAILED,

    // ── Meetings (Meeting Feature V1) ──────────────────────────────────────────

    /** CRM Meeting created (from CRM UI or Calendar sync). Payload: meetingId, activityId, source. */
    MEETING_CREATED,

    /** CRM Meeting details updated (from CRM edit or Calendar sync). */
    MEETING_UPDATED,

    /** Meeting cancelled (from CRM or Calendar cancellation). */
    MEETING_CANCELLED,

    /** CRM user marked the Meeting as COMPLETED. */
    MEETING_COMPLETED,

    /** CRM user updated the Meeting outcome (SCHEDULED, COMPLETED, NO_SHOW, etc.). */
    MEETING_OUTCOME_UPDATED,

    /** An attendee was added or their RSVP status changed (from Calendar sync). */
    MEETING_ATTENDEE_UPDATED,

    /**
     * A Contact was created from an unknown Calendar attendee via the Chrome extension.
     * Payload: contactId, meetingId, attendeeId, createdByUserId.
     */
    CONTACT_CREATED_FROM_CALENDAR,

    /** Google Calendar sync failed (transient or non-transient). Payload: userId, errorReason. */
    CALENDAR_SYNC_FAILED
}

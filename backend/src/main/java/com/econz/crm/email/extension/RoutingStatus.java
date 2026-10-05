package com.econz.crm.email.extension;

/**
 * Routing decisions returned by {@link EmailRoutingService#resolve}.
 *
 * V3 spec §9.3 — Contact Resolution Algorithm.
 */
public enum RoutingStatus {

    /**
     * Contact exists and the current CRM user is the primary owner.
     * Incoming mail should be automatically logged to the Contact activity.
     */
    AUTO_LOG,

    /**
     * No CRM Contact matches the normalized sender email address.
     * The extension should offer "Add Contact".
     */
    CONTACT_NOT_FOUND,

    /**
     * A Contact was found but it has no primary owner (owner_id is null).
     * The extension should allow the user to assign/store and optionally
     * set themselves or another user as owner.
     */
    CONTACT_NO_OWNER,

    /**
     * A Contact was found and it is owned by a different CRM user.
     * The extension should show the owner details and offer "Loop In Owner".
     */
    OWNER_MISMATCH,

    /**
     * The Gmail message or thread is already tracked in CRM.
     * The extension should show the existing CRM state and avoid duplication.
     */
    ALREADY_TRACKED
}

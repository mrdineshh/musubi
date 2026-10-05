package com.econz.crm.email.extension;

import com.econz.crm.contact.Contact;
import com.econz.crm.email.EmailThread;
import lombok.*;

/**
 * Internal result object returned by {@link EmailRoutingService#resolve}.
 *
 * Carries the routing decision plus all resolved entities so that callers
 * do not need to re-fetch them from the database.
 */
@Getter
@Builder
public class RoutingResult {

    /** The routing decision. */
    private final RoutingStatus status;

    /**
     * The matched Contact, or null when status is CONTACT_NOT_FOUND.
     */
    private final Contact contact;

    /**
     * The existing CRM thread for the queried Gmail thread, or null when
     * the thread is not yet tracked.
     */
    private final EmailThread existingThread;

    /**
     * True when the specific Gmail message (not just the thread) is already
     * persisted in CRM. Used to set the messageAlreadyTracked flag in the
     * extension response.
     */
    private final boolean messageAlreadyTracked;
}

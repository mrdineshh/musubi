package com.econz.crm.contact;

/**
 * An Econz team member (an internal address such as name@econz.net) was about to be added as a CRM contact.
 * Contacts are customers and prospects, never colleagues. A 400 with its own error code, so screens and the extension can
 * show the message as it is.
 */
public class InternalContactNotAllowedException extends IllegalArgumentException {
    public InternalContactNotAllowedException(String message) {
        super(message);
    }
}

package com.econz.crm.contact;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.util.Arrays;
import java.util.List;
import java.util.Locale;

/**
 * Ground rule: an internal Econz address (name@econz.net, or any sub-domain such as name@demo.econz.net) can never become
 * a CRM contact, whichever way the contact is made: the contact form, the Gmail and Calendar extension, the contract form's
 * signing authority, or anything added later. Every place that creates a Contact, or changes a contact's email address, calls
 * {@link #requireExternal}. A database trigger (V77) enforces the same rule underneath, as a safety net.
 *
 * <p>The domains come from {@code app.contacts.blocked-domains} (comma separated, default {@code econz.net}). If you change
 * them, change the trigger's pattern in a new migration too.</p>
 */
@Component
public class InternalContactPolicy {

    private final List<String> blockedDomains;

    public InternalContactPolicy(@Value("${app.contacts.blocked-domains:econz.net}") String blockedDomains) {
        this.blockedDomains = Arrays.stream(blockedDomains.split(","))
                .map(s -> s.trim().toLowerCase(Locale.ROOT).replaceFirst("^@", ""))
                .filter(s -> !s.isEmpty())
                .toList();
    }

    /** True when the address belongs to a blocked (internal) domain or one of its sub-domains. */
    public boolean isInternal(String email) {
        if (email == null) return false;
        String e = email.trim().toLowerCase(Locale.ROOT);
        int at = e.lastIndexOf('@');
        if (at < 0 || at == e.length() - 1) return false;
        String domain = e.substring(at + 1);
        for (String blocked : blockedDomains) {
            if (domain.equals(blocked) || domain.endsWith("." + blocked)) return true;
        }
        return false;
    }

    /** @throws InternalContactNotAllowedException when the address is an internal Econz one. */
    public void requireExternal(String email) {
        if (isInternal(email)) {
            throw new InternalContactNotAllowedException(message(email));
        }
    }

    /** Same rule, with wording for a customer's signing authority on a contract. */
    public void requireExternalSignatory(String email) {
        if (isInternal(email)) {
            throw new InternalContactNotAllowedException(email.trim() + " is an Econz team address, so it cannot be a customer's signing "
                    + "authority: that person would be added to the CRM as a contact, and Econz team members cannot be contacts. "
                    + "Use the customer's own email address.");
        }
    }

    private static String message(String email) {
        return email.trim() + " is an Econz team address. Econz team members cannot be added as contacts: contacts are customers and "
                + "prospects. Use the person's own company email address instead.";
    }
}

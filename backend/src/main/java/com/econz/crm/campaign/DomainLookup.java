package com.econz.crm.campaign;

import java.util.Collection;
import java.util.Map;

/** Asks the internet whether domains can receive email. */
public interface DomainLookup {

    enum Mail {
        /** The domain has a mail server (an MX record, or an address record mail falls back to). */
        ACCEPTS,
        /** The domain does not exist. */
        NO_DOMAIN,
        /** The domain exists but publishes no mail server. */
        NO_MAIL_SERVER,
        /** The lookup failed or timed out: nothing is known, so nothing should be reported. */
        UNKNOWN
    }

    /** One answer per given domain (lower-case). Never throws; a domain that could not be checked is UNKNOWN. */
    Map<String, Mail> lookup(Collection<String> domains);
}

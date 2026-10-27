package com.econz.crm.communication;

/**
 * Told about every message in a connected mailbox that the CRM does not log (no known contact is involved). A feature
 * that sent mail on its own, to people who are not CRM contacts, can use this to notice their replies.
 *
 * Called from the mailbox sync with headers only, so it must be cheap: it runs for every unrelated message, and must
 * never throw into the sync.
 */
public interface UnrelatedMailListener {

    /** @param threadId the conversation id in the mailbox the message arrived in; @param fromAddress the From header */
    void onUnrelatedMessage(String threadId, String fromAddress);
}

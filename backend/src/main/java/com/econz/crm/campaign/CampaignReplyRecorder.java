package com.econz.crm.campaign;

import com.econz.crm.communication.InboundEmailIngested;
import com.econz.crm.communication.UnrelatedMailListener;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

/**
 * Records a REPLY when a recipient answers a campaign email: a received message on the conversation of a sent
 * campaign email, from the address it was sent to. Runs after the ingestion commits and never throws into it.
 *
 * Automatic replies (out of office) are indistinguishable here and count as replies.
 */
@Component
@RequiredArgsConstructor
@Slf4j
public class CampaignReplyRecorder implements UnrelatedMailListener {

    private final CampaignSendRepository sends;
    private final CampaignEventRepository events;

    /**
     * A person who is not a CRM contact answered: their reply is not logged in the CRM, so the mailbox sync reports it
     * here (by conversation and sender) instead of through the ingestion event.
     */
    @Override
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void onUnrelatedMessage(String threadId, String fromAddress) {
        try {
            record(new InboundEmailIngested(threadId, fromAddress));
        } catch (Exception e) {
            log.warn("[CampaignReply] Could not record a reply on thread {}: {}", threadId, e.getMessage());
        }
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void onInboundEmail(InboundEmailIngested event) {
        try {
            record(event);
        } catch (Exception e) {
            log.warn("[CampaignReply] Could not record a reply on thread {}: {}", event.gmailThreadId(), e.getMessage());
        }
    }

    void record(InboundEmailIngested event) {
        if (event.gmailThreadId() == null || event.gmailThreadId().isBlank()) return;
        String address = CampaignSendService.normalize(event.fromAddress());
        if (address == null) return;
        for (CampaignSend send : sends.findSentByThreadAndAddress(event.gmailThreadId(), address)) {
            if (!events.existsBySendIdAndType(send.getId(), CampaignEvent.Type.REPLY)) {
                events.save(CampaignEvent.of(send, CampaignEvent.Type.REPLY, null));
            }
        }
    }
}

package com.econz.crm.campaign;

import com.econz.crm.association.ObjectType;
import com.econz.crm.association.dto.AssociationRef;
import com.econz.crm.common.service.HtmlSanitizerService;
import com.econz.crm.communication.GmailService;
import com.econz.crm.communication.dto.EmailAttachmentDto;
import com.econz.crm.communication.dto.SendEmailRequest;
import com.econz.crm.googleauth.GoogleReauthRequiredException;
import com.econz.crm.communication.dto.SendEmailResponse;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Duration;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.*;

/**
 * Sends queued campaign emails. Runs as the "campaign-send" job (Cloud Scheduler in production, a timer locally).
 *
 * Each run claims a small batch of the oldest queued sends of ACTIVE campaigns, then sends them one by one from the
 * sender's Gmail. Before each send it re-checks the unsubscribe list and the sender's daily allowance; a send that
 * cannot go out yet is put back in the queue and picked up by a later run.
 *
 * A message is never retried automatically after a failure or an interrupted run, so a recipient cannot be emailed
 * twice by accident; the owner re-queues failed sends from the campaign.
 */
@Component
@RequiredArgsConstructor
@Slf4j
public class CampaignSendWorker {

    private static final Duration STALE_AFTER = Duration.ofMinutes(15);
    private static final int MAX_ERROR_CHARS = 500;

    private final CampaignProperties props;
    private final CampaignSendRepository sends;
    private final EmailSuppressionRepository suppressions;
    private final CampaignSendPolicy policy;
    private final CampaignEmailRenderer renderer;
    private final CampaignLinkService linkService;
    private final HtmlSanitizerService htmlSanitizer;
    private final GmailService gmailService;
    private final PlatformTransactionManager txManager;
    private final CampaignAttachmentService attachmentService;

    public void processQueue() {
        if (!props.isSendingEnabled()) return;
        TransactionTemplate tx = new TransactionTemplate(txManager);

        tx.executeWithoutResult(s -> sends.failStale(now().minus(STALE_AFTER)));
        List<UUID> claimed = tx.execute(s -> {
            List<UUID> ids = sends.lockQueued(Math.max(1, props.getBatchSize()));
            if (!ids.isEmpty()) sends.markSending(ids, now());
            return ids;
        });
        if (claimed == null || claimed.isEmpty()) return;

        long deadline = System.currentTimeMillis() + props.getMaxRunSeconds() * 1000;
        Set<UUID> cappedSenders = new HashSet<>();
        // The files of an email are read once per run, however many people this run sends it to.
        Map<UUID, List<EmailAttachmentDto>> files = new HashMap<>();
        int sent = 0;
        for (UUID id : claimed) {
            if (System.currentTimeMillis() > deadline) {
                release(tx, id);
                continue;
            }
            if (processOne(tx, id, cappedSenders, files)) sent++;
        }
        log.info("[CampaignSend] Run finished: claimed={} sent={}", claimed.size(), sent);
    }

    /** @return true when the message was sent. */
    private boolean processOne(TransactionTemplate tx, UUID id, Set<UUID> cappedSenders,
                               Map<UUID, List<EmailAttachmentDto>> files) {
        CampaignSend send = sends.findDetailedById(id).orElse(null);
        if (send == null || send.getStatus() != CampaignSend.Status.SENDING) return false;

        UUID senderId = send.getSender().getId();
        if (send.getCampaign().getStatus() != CampaignStatus.ACTIVE || cappedSenders.contains(senderId)) {
            release(tx, id);
            return false;
        }
        if (!send.getSender().isActive()) {
            // A deactivated person's Gmail must not send. Deactivation pauses their campaigns; this is the backstop for
            // anything queued around that moment. The message stays queued.
            log.warn("[CampaignSend] Sender {} is deactivated; holding their queued messages", senderId);
            cappedSenders.add(senderId);
            release(tx, id);
            return false;
        }
        if (suppressions.existsById(send.getToAddress())) {
            finish(tx, id, CampaignSend.Status.SKIPPED, "Unsubscribed", null, null, null, false);
            return false;
        }
        if (send.getContact() == null && !send.isImportedRecipient()) {
            finish(tx, id, CampaignSend.Status.SKIPPED, "The contact no longer exists", null, null, null, false);
            return false;
        }
        if (policy.allowance(send.getSender()).remaining() <= 0) {
            log.info("[CampaignSend] Daily limit reached for sender {}; holding the rest of the queue", senderId);
            cappedSenders.add(senderId);
            release(tx, id);
            return false;
        }

        try {
            if (send.isImportedRecipient()) {
                // Not a CRM contact: nothing to log the email against, so it is sent without a CRM record. The
                // conversation id is kept so the person's reply can still be noticed.
                GmailService.UnloggedSend sent = gmailService.sendUnloggedWithThread(buildRequest(send, files), send.getSender());
                finish(tx, id, CampaignSend.Status.SENT, null, sent.messageId(), null, sent.threadId(), true);
                return true;
            }
            SendEmailResponse response = gmailService.sendEmail(buildRequest(send, files), send.getSender());
            UUID activityId = response.getActivity() == null ? null : response.getActivity().getId();
            String threadId = response.getActivity() == null ? null : response.getActivity().getGmailThreadId();
            finish(tx, id, CampaignSend.Status.SENT, null, response.getGmailMessageId(), activityId, threadId, true);
            return true;
        } catch (GoogleReauthRequiredException e) {
            // The sender's Google connection is broken, not the email. Keep the message queued and hold the sender's
            // other messages too: they go out once the sender reconnects Google, instead of failing for good.
            log.warn("[CampaignSend] Sender {} must reconnect Google; holding the queue: {}", senderId, e.getMessage());
            cappedSenders.add(senderId);
            release(tx, id);
            return false;
        } catch (Exception e) {
            log.warn("[CampaignSend] Send {} failed: {}", id, e.getMessage());
            finish(tx, id, CampaignSend.Status.FAILED, truncate(e.getMessage()), null, null, null, true);
            return false;
        }
    }

    private SendEmailRequest buildRequest(CampaignSend send, Map<UUID, List<EmailAttachmentDto>> files) {
        CampaignEmail email = send.getCampaignEmail();
        String token = send.getUnsubscribeToken();
        String url = publicUrl("unsubscribe/" + token);
        CampaignEmailRenderer.Tracking tracking = new CampaignEmailRenderer.Tracking(
                url,
                publicUrl("t/o/" + token),
                target -> publicUrl("t/c/" + token + "/" + linkService.idFor(email, target)));
        String plain = htmlSanitizer.convertToPlainText(email.getBodyHtml());
        CampaignEmailRenderer.Recipient recipient = recipientOf(send);
        CampaignEmailRenderer.Rendered r = renderer.render(email, recipient, send.getSender(), tracking, plain);
        // What the CRM keeps (and shows on the contact) has no pixel and no tracked links: looking at it there must not
        // count as the recipient opening or clicking.
        String recorded = renderer.render(email, recipient, send.getSender(),
                new CampaignEmailRenderer.Tracking(url, null, null), plain).html();
        return SendEmailRequest.builder()
                .recordBodyHtml(recorded)
                .to(send.getToAddress())
                .subject(r.subject())
                .body(r.text())
                .bodyHtml(r.html())
                .preformattedHtml(email.getContentType() == CampaignEmail.ContentType.HTML)
                .attachments(files.computeIfAbsent(email.getId(), attachmentService::forSending))
                .campaignId(send.getCampaign().getId())
                .associations(send.getContact() == null ? List.of() : List.of(AssociationRef.builder()
                        .objectType(ObjectType.CONTACT)
                        .recordId(send.getContact().getId())
                        .associationType("ACTIVITY_TO_CONTACT")
                        .build()))
                .extraHeaders(Map.of(
                        "List-Unsubscribe", "<" + url + ">",
                        "List-Unsubscribe-Post", "List-Unsubscribe=One-Click"))
                .build();
    }

    private static CampaignEmailRenderer.Recipient recipientOf(CampaignSend send) {
        return send.getContact() != null
                ? CampaignEmailRenderer.Recipient.of(send.getContact())
                : new CampaignEmailRenderer.Recipient(send.getRecipientFirstName(), send.getRecipientLastName(), null);
    }

    /** Public, unauthenticated URL under /api/v1/public/campaign/ (unsubscribe and engagement tracking). */
    String publicUrl(String path) {
        String base = props.getPublicBaseUrl().replaceAll("/+$", "");
        return base + "/api/v1/public/campaign/" + path;
    }

    private void finish(TransactionTemplate tx, UUID id, CampaignSend.Status status, String error,
                        String gmailMessageId, UUID activityId, String gmailThreadId, boolean attempted) {
        tx.executeWithoutResult(s -> sends.findById(id).ifPresent(row -> {
            row.setStatus(status);
            row.setError(error);
            row.setGmailMessageId(gmailMessageId);
            row.setActivityId(activityId);
            row.setGmailThreadId(gmailThreadId);
            if (attempted) row.setAttempts(row.getAttempts() + 1);
            if (status == CampaignSend.Status.SENT) row.setSentAt(now());
            sends.save(row);
        }));
    }

    private void release(TransactionTemplate tx, UUID id) {
        tx.executeWithoutResult(s -> sends.findById(id).ifPresent(row -> {
            if (row.getStatus() == CampaignSend.Status.SENDING) {
                row.setStatus(CampaignSend.Status.QUEUED);
                row.setClaimedAt(null);
                sends.save(row);
            }
        }));
    }

    private static LocalDateTime now() {
        return LocalDateTime.now(ZoneOffset.UTC);
    }

    private static String truncate(String message) {
        if (message == null || message.isBlank()) return "Send failed";
        return message.length() <= MAX_ERROR_CHARS ? message : message.substring(0, MAX_ERROR_CHARS);
    }
}

package com.econz.crm.campaign;

import com.econz.crm.campaign.CampaignContact.JourneyStatus;
import com.econz.crm.campaign.JourneyDefinition.Action;
import com.econz.crm.campaign.JourneyDefinition.Check;
import com.econz.crm.campaign.JourneyDefinition.Step;
import com.econz.crm.campaign.JourneyDefinition.Target;
import com.econz.crm.user.User;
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
 * Moves contacts through their campaign's journey. Runs as the "campaign-journey-tick" job (Cloud Scheduler in
 * production, a timer locally).
 *
 * Each run claims the contacts that are due (the lock keeps two runs from taking the same contact), then walks each
 * one forward until something makes it wait: a WAIT step, or an email that has not been delivered yet. Emails are not
 * sent here: the engine queues them as campaign sends and the send job delivers them, which keeps the unsubscribe
 * check and the daily limit in one place.
 *
 * A contact leaves the journey early when they unsubscribe, reply (if the journey stops on reply), have no email
 * address, or an email to them fails. Every other contact ends at an END step or after the last step.
 */
@Component
@RequiredArgsConstructor
@Slf4j
public class CampaignJourneyEngine {

    static final int BATCH = 100;
    /** A claimed contact is not picked up again for this long, even if the run dies halfway. */
    static final Duration LEASE = Duration.ofMinutes(5);
    /**
     * A contact counts as due this much before its time. The job runs once a minute, so without this a contact due a
     * few milliseconds after a run would wait for the next one, and every step would take about twice as long.
     */
    static final Duration DUE_TOLERANCE = Duration.ofSeconds(30);
    /** How often a contact waiting for its email to be delivered is looked at. */
    static final Duration SEND_POLL = Duration.ofMinutes(1);
    /** Guard against a runaway loop; a journey has at most 50 steps and only moves forward. */
    private static final int MAX_STEPS_PER_RUN = 60;

    private final CampaignProperties props;
    private final CampaignContactRepository contacts;
    private final CampaignRepository campaigns;
    private final CampaignEmailRepository emails;
    private final CampaignSendRepository sends;
    private final CampaignEventRepository events;
    private final EmailSuppressionRepository suppressions;
    private final CampaignStepEntryRepository entries;
    private final CampaignSenderApprovalRepository approvals;
    private final PlatformTransactionManager txManager;

    public void tick() {
        if (!props.isSendingEnabled()) return;
        TransactionTemplate tx = new TransactionTemplate(txManager);

        List<UUID> due = tx.execute(s -> {
            LocalDateTime now = now();
            List<UUID> ids = contacts.lockDue(now.plus(DUE_TOLERANCE), BATCH);
            if (!ids.isEmpty()) contacts.lease(ids, now.plus(LEASE));
            return ids;
        });
        if (due == null || due.isEmpty()) return;

        Set<UUID> touched = new HashSet<>();
        for (UUID id : due) {
            try {
                UUID campaignId = tx.execute(s -> process(id));
                if (campaignId != null) touched.add(campaignId);
            } catch (Exception e) {
                log.warn("[CampaignJourney] Contact {} failed and will be retried: {}", id, e.getMessage());
            }
        }
        for (UUID campaignId : touched) {
            try {
                tx.executeWithoutResult(s -> completeIfFinished(campaignId));
            } catch (Exception e) {
                log.warn("[CampaignJourney] Could not complete campaign {}: {}", campaignId, e.getMessage());
            }
        }
        log.info("[CampaignJourney] Run finished: contacts={}", due.size());
    }

    /** @return the campaign id, or null when the contact no longer exists */
    UUID process(UUID linkId) {
        // Wait here if a journey edit is saving: the contact is then read with the journey as it was saved.
        if (contacts.lockOne(linkId).isEmpty()) return null;
        CampaignContact link = contacts.findDetailedById(linkId).orElse(null);
        if (link == null || link.getJourneyStatus() != JourneyStatus.ACTIVE) return null;
        Campaign campaign = link.getCampaign();
        if (campaign.getStatus() != CampaignStatus.ACTIVE || !CampaignJourneyService.hasJourney(campaign)) return campaign.getId();
        advance(link, campaign, campaign.getJourney(), now());
        contacts.save(link);
        return campaign.getId();
    }

    void advance(CampaignContact link, Campaign campaign, JourneyDefinition journey, LocalDateTime now) {
        List<Step> steps = journey.getSteps();

        for (int guard = 0; guard < MAX_STEPS_PER_RUN; guard++) {
            String address = link.address();
            if (address == null) { exit(link, "NO_EMAIL"); return; }
            if (suppressions.existsById(address)) { exit(link, "UNSUBSCRIBED"); return; }
            if (journey.isStopOnReply() && events.hasReplied(campaign.getId(), address)) { exit(link, "REPLIED"); return; }

            int index = link.getCurrentStep();
            if (index >= steps.size()) { complete(link); return; }
            if (!entries.existsByCampaignIdAndMemberIdAndStepIndex(campaign.getId(), link.getId(), index)) {
                entries.save(new CampaignStepEntry(campaign.getId(), link.getId(), index));
            }

            Step step = steps.get(index);
            switch (step.getType()) {
                case END -> { complete(link); return; }
                case WAIT -> {
                    link.setCurrentStep(index + 1);
                    link.setNextRunAt(now.plusMinutes(step.getWaitMinutes()));
                    return;
                }
                case CONDITION -> {
                    boolean match = evaluate(step.getCheck(), link.getLastSendId());
                    Target target = match ? step.getOnMatch() : step.getOnNoMatch();
                    if (target == null || target.getAction() == null || target.getAction() == Action.CONTINUE) {
                        link.setCurrentStep(index + 1);
                    } else if (target.getAction() == Action.END) {
                        complete(link);
                        return;
                    } else {
                        link.setCurrentStep(target.getStep());
                    }
                }
                case SEND_EMAIL -> {
                    if (!sendStep(link, campaign, step, address, now)) return;
                }
            }
        }
        // Never reached with a validated journey; park the contact rather than loop.
        exit(link, "JOURNEY_ERROR");
    }

    /** @return true when the email has been delivered and the contact can move on; false when it must wait or left. */
    private boolean sendStep(CampaignContact link, Campaign campaign, Step step, String address, LocalDateTime now) {
        CampaignEmail email = emails.findById(step.getEmailId()).orElse(null);
        if (email == null) { exit(link, "EMAIL_DELETED"); return false; }
        // The campaign owner sends every email of the journey, from their own Gmail, and must have approved it.
        User sender = campaign.getOwner();
        if (!approvals.existsByCampaignIdAndUserId(campaign.getId(), sender.getId())) {
            exit(link, "SENDER_NOT_APPROVED");
            return false;
        }
        CampaignSend send = sends.findByCampaignEmailIdAndToAddress(email.getId(), address)
                .orElseGet(() -> sends.save(CampaignSendService.newSend(campaign, email, link, sender, address)));
        switch (send.getStatus()) {
            case SENT -> {
                link.setLastSendId(send.getId());
                link.setCurrentStep(link.getCurrentStep() + 1);
                return true;
            }
            case FAILED -> { exit(link, "SEND_FAILED"); return false; }
            case SKIPPED -> { exit(link, "SEND_SKIPPED"); return false; }
            default -> {
                link.setNextRunAt(now.plus(SEND_POLL));
                return false;
            }
        }
    }

    private boolean evaluate(Check check, UUID lastSendId) {
        if (check == null || lastSendId == null) return false;
        return switch (check) {
            case OPENED -> opened(lastSendId);
            case NOT_OPENED -> !opened(lastSendId);
            case CLICKED -> events.existsBySendIdAndType(lastSendId, CampaignEvent.Type.CLICK);
            case NOT_CLICKED -> !events.existsBySendIdAndType(lastSendId, CampaignEvent.Type.CLICK);
            case REPLIED -> events.existsBySendIdAndType(lastSendId, CampaignEvent.Type.REPLY);
            case NOT_REPLIED -> !events.existsBySendIdAndType(lastSendId, CampaignEvent.Type.REPLY);
        };
    }

    /** A click counts as an open: the pixel may have been blocked. */
    private boolean opened(UUID sendId) {
        return events.existsBySendIdAndTypeIn(sendId, List.of(CampaignEvent.Type.OPEN, CampaignEvent.Type.CLICK));
    }

    void completeIfFinished(UUID campaignId) {
        Campaign c = campaigns.findById(campaignId).orElse(null);
        if (c == null || c.getStatus() != CampaignStatus.ACTIVE || !CampaignJourneyService.hasJourney(c)) return;
        if (contacts.countUnfinished(campaignId) == 0 && contacts.countByCampaignId(campaignId) > 0) {
            c.setStatus(CampaignStatus.COMPLETED);
            campaigns.save(c);
            log.info("[CampaignJourney] Campaign {} completed: every contact has finished the journey", campaignId);
        }
    }

    private static void complete(CampaignContact link) {
        link.setJourneyStatus(JourneyStatus.COMPLETED);
        link.setNextRunAt(null);
    }

    private static void exit(CampaignContact link, String reason) {
        link.setJourneyStatus(JourneyStatus.EXITED);
        link.setExitReason(reason);
        link.setNextRunAt(null);
    }

    private static LocalDateTime now() {
        return LocalDateTime.now(ZoneOffset.UTC);
    }
}

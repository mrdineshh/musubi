package com.econz.crm.campaign;

import com.econz.crm.access.RecordAccessService;
import com.econz.crm.campaign.CampaignDtos.CampaignRequest;
import com.econz.crm.campaign.CampaignDtos.CampaignView;
import com.econz.crm.campaign.CampaignDtos.CloneRequest;
import com.econz.crm.campaign.CampaignDtos.CloneResult;
import com.econz.crm.common.exception.ResourceNotFoundException;
import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

/**
 * Copies a campaign into a new draft owned by the person who copies it, so a campaign that worked can be run again
 * without building it from the start: its audience, its emails (with their files) and its journey.
 *
 * What is copied is a starting point, not a run: nobody starts the journey, dates are left empty for the new run,
 * the journey's senders must approve it again, and none of the sends, opens or clicks of the original come along.
 * CRM contacts the person copying may not see are not copied (they could not have added them themselves).
 */
@Service
@RequiredArgsConstructor
public class CampaignCloneService {

    private final CampaignRepository campaigns;
    private final CampaignEmailRepository emails;
    private final CampaignEmailAttachmentRepository attachments;
    private final CampaignContactRepository members;
    private final CampaignService campaignService;
    private final RecordAccessService access;

    @Transactional
    public CloneResult clone(UUID campaignId, CloneRequest req, User user) {
        Campaign source = campaigns.findById(campaignId)
                .orElseThrow(() -> ResourceNotFoundException.of("Campaign", "id", campaignId));
        if (req == null || req.name() == null || req.name().isBlank()) {
            throw new IllegalArgumentException("Give the new campaign a name.");
        }
        boolean copyAudience = req.copyAudience() == null || req.copyAudience();
        boolean copyEmails = req.copyEmails() == null || req.copyEmails();

        CampaignView created = campaignService.create(
                new CampaignRequest(req.name().trim(), source.getDescription(), source.getGoal(), null, null, null), user);
        Campaign target = campaigns.findById(created.id())
                .orElseThrow(() -> ResourceNotFoundException.of("Campaign", "id", created.id()));

        int emailCount = 0;
        if (copyEmails) {
            Map<UUID, UUID> newIdOf = new HashMap<>();
            for (CampaignEmail e : emails.findByCampaignIdOrderByPositionAscCreatedAtAsc(campaignId)) {
                CampaignEmail copy = new CampaignEmail();
                copy.setCampaign(target);
                copy.setName(e.getName());
                copy.setSubject(e.getSubject());
                copy.setSender(e.getSender());
                copy.setContentType(e.getContentType());
                copy.setBodyHtml(e.getBodyHtml());
                copy.setPosition(e.getPosition());
                CampaignEmail saved = emails.save(copy);
                newIdOf.put(e.getId(), saved.getId());
                copyFiles(e.getId(), saved.getId(), user);
                emailCount++;
            }
            if (source.getJourney() != null && !source.getJourney().getSteps().isEmpty()) {
                target.setJourney(copyJourney(source.getJourney(), newIdOf));
                campaigns.save(target);
            }
        }

        int audience = 0;
        int skippedNoAccess = 0;
        if (copyAudience) {
            for (CampaignContact m : members.findAllByCampaignId(campaignId)) {
                CampaignContact copy = new CampaignContact();
                copy.setCampaign(target);
                copy.setAddedBy(user);
                if (m.isImported()) {
                    copy.setEmail(m.getEmail());
                    copy.setFirstName(m.getFirstName());
                    copy.setLastName(m.getLastName());
                } else if (access.canViewContact(user, m.getContact())) {
                    copy.setContact(m.getContact());
                } else {
                    skippedNoAccess++;
                    continue;
                }
                members.save(copy);
                audience++;
            }
        }
        return new CloneResult(target.getId(), target.getName(), emailCount, audience, skippedNoAccess);
    }

    private void copyFiles(UUID fromEmail, UUID toEmail, User user) {
        for (CampaignEmailAttachment a : attachments.findByCampaignEmailIdOrderByCreatedAtAscIdAsc(fromEmail)) {
            CampaignEmailAttachment copy = new CampaignEmailAttachment();
            copy.setCampaignEmailId(toEmail);
            copy.setFileName(a.getFileName());
            copy.setContentType(a.getContentType());
            copy.setSizeBytes(a.getSizeBytes());
            copy.setData(a.getData());
            copy.setCreatedBy(user.getId());
            attachments.save(copy);
        }
    }

    /** The same steps, pointing at the copies of the emails instead of the originals. */
    static JourneyDefinition copyJourney(JourneyDefinition from, Map<UUID, UUID> newIdOf) {
        JourneyDefinition copy = new JourneyDefinition();
        copy.setStopOnReply(from.isStopOnReply());
        List<JourneyDefinition.Step> steps = new ArrayList<>();
        for (JourneyDefinition.Step s : from.getSteps()) {
            JourneyDefinition.Step c = new JourneyDefinition.Step();
            c.setType(s.getType());
            c.setEmailId(s.getEmailId() == null ? null : newIdOf.get(s.getEmailId()));
            c.setWaitMinutes(s.getWaitMinutes());
            c.setCheck(s.getCheck());
            c.setOnMatch(copyTarget(s.getOnMatch()));
            c.setOnNoMatch(copyTarget(s.getOnNoMatch()));
            steps.add(c);
        }
        copy.setSteps(steps);
        return copy;
    }

    private static JourneyDefinition.Target copyTarget(JourneyDefinition.Target t) {
        return t == null ? null : JourneyDefinition.Target.of(t.getAction(), t.getStep());
    }
}

package com.econz.crm.campaign;

import com.econz.crm.access.RecordAccessService;
import com.econz.crm.campaign.CampaignDtos.CampaignRequest;
import com.econz.crm.campaign.CampaignDtos.CampaignView;
import com.econz.crm.campaign.CampaignDtos.CreateFromEmailRequest;
import com.econz.crm.campaign.CampaignDtos.CreatedCampaignResult;
import com.econz.crm.common.exception.ResourceNotFoundException;
import com.econz.crm.contact.Contact;
import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

/**
 * Makes a new campaign out of the people of one group of one email's results ("everyone who opened", "who clicked",
 * "who did not open" ...), so the next campaign can start from them without the list ever leaving the CRM.
 *
 * The group is worked out here, with the same rule the page uses, not taken from the browser; the browser only says
 * which group and which people the user unticked. The people are added as they are in the source campaign: CRM
 * contacts stay contacts, people from an uploaded list stay uploaded people. Left out: anyone who unsubscribed (they
 * can never be emailed), and CRM contacts the user may not see.
 */
@Service
@RequiredArgsConstructor
public class CampaignFollowUpService {

    private final CampaignRepository campaigns;
    private final CampaignEmailRepository emails;
    private final CampaignSendRepository sends;
    private final CampaignContactRepository members;
    private final EmailSuppressionRepository suppressions;
    private final CampaignEngagementService engagement;
    private final CampaignService campaignService;
    private final RecordAccessService access;

    @Transactional
    public CreatedCampaignResult createFromEmail(UUID campaignId, UUID emailId, CreateFromEmailRequest req, User user) {
        Campaign source = campaigns.findById(campaignId)
                .orElseThrow(() -> ResourceNotFoundException.of("Campaign", "id", campaignId));
        CampaignEmail email = emails.findByIdAndCampaignId(emailId, campaignId)
                .orElseThrow(() -> ResourceNotFoundException.of("Campaign email", "id", emailId));
        if (req == null || req.name() == null || req.name().isBlank()) {
            throw new IllegalArgumentException("Give the new campaign a name.");
        }
        EmailSegment segment = EmailSegment.parse(req.segment());
        Set<String> left = new HashSet<>();
        if (req.excludeEmails() != null) {
            req.excludeEmails().stream().filter(Objects::nonNull)
                    .map(e -> e.trim().toLowerCase(Locale.ROOT)).forEach(left::add);
        }

        List<CampaignSend> all = sends.findDetailedByCampaignEmailId(emailId);
        Map<UUID, CampaignEngagementService.SendStats> stats = engagement.perSend(emailId);
        Set<String> addresses = new HashSet<>();
        all.forEach(s -> {
            String a = CampaignSendService.normalize(s.getToAddress());
            if (a != null) addresses.add(a);
        });
        Set<String> unsubscribed = addresses.isEmpty() ? Set.of() : new HashSet<>(suppressions.findSuppressed(addresses));
        CampaignEngagementService.SendStats none = new CampaignEngagementService.SendStats(null, false, false, false, List.of());

        LinkedHashMap<String, CampaignSend> chosen = new LinkedHashMap<>();
        int skippedUnsubscribed = 0;
        int skippedNoAccess = 0;
        for (CampaignSend s : all) {
            String address = CampaignSendService.normalize(s.getToAddress());
            if (address == null || chosen.containsKey(address)) continue;
            CampaignEngagementService.SendStats st = stats.getOrDefault(s.getId(), none);
            boolean gone = unsubscribed.contains(address);
            if (!segment.matches(s.getStatus().name(), st.opened(), st.clicked(), st.replied(), gone)) continue;
            if (left.contains(address)) continue;
            if (gone) {
                skippedUnsubscribed++;
                continue;
            }
            if (!s.isImportedRecipient()) {
                Contact contact = s.getContact();
                if (contact == null || !access.canViewContact(user, contact)) {
                    skippedNoAccess++;
                    continue;
                }
            }
            chosen.put(address, s);
        }
        if (chosen.isEmpty()) {
            throw new IllegalArgumentException(skippedUnsubscribed > 0 && skippedNoAccess == 0
                    ? "Everyone in this group has unsubscribed from campaign emails, so nobody can be added."
                    : "There is nobody to add. Choose a group with people in it, and leave at least one ticked.");
        }

        String label = segment == EmailSegment.EVERYONE ? "everyone" : "who " + segment.label();
        CampaignView created = campaignService.create(new CampaignRequest(req.name().trim(),
                "Made from the people of the email \"" + email.getName() + "\" in the campaign \"" + source.getName()
                        + "\" (" + label + ").", null, null, null, null), user);
        Campaign target = campaigns.findById(created.id())
                .orElseThrow(() -> ResourceNotFoundException.of("Campaign", "id", created.id()));

        for (CampaignSend s : chosen.values()) {
            CampaignContact m = new CampaignContact();
            m.setCampaign(target);
            m.setAddedBy(user);
            if (s.isImportedRecipient()) {
                m.setEmail(CampaignSendService.normalize(s.getToAddress()));
                m.setFirstName(s.getRecipientFirstName());
                m.setLastName(s.getRecipientLastName());
            } else {
                m.setContact(s.getContact());
            }
            members.save(m);
        }
        return new CreatedCampaignResult(target.getId(), target.getName(), chosen.size(), skippedUnsubscribed, skippedNoAccess);
    }
}

package com.econz.crm.campaign;

import com.econz.crm.audit.AuditLogService;
import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.EnumSet;
import java.util.List;

/**
 * What happens to campaigns when a person leaves: a deactivated user's running campaigns are paused so nothing keeps
 * going out from their Gmail, and ownership transfer (OwnershipService) hands their campaigns on with the rest of their records.
 */
@Service
@RequiredArgsConstructor
public class CampaignOffboardingService {

    private static final EnumSet<CampaignStatus> LIVE = EnumSet.of(CampaignStatus.SCHEDULED, CampaignStatus.ACTIVE);

    private final CampaignRepository campaigns;
    private final AuditLogService auditLogService;

    /**
     * Pauses every running campaign the user owns or sends an email for. They stay paused until someone with access
     * resumes them, after choosing a sender who is still active.
     *
     * @return the names of the campaigns that were paused
     */
    @Transactional
    public List<String> pauseCampaignsOf(User user, User actor) {
        List<Campaign> affected = campaigns.findLiveInvolving(user.getId(), LIVE);
        for (Campaign c : affected) {
            c.setStatus(CampaignStatus.PAUSED);
            campaigns.save(c);
            auditLogService.log(actor, "CAMPAIGN_STATUS_CHANGED", "CAMPAIGN", c.getId(),
                    "Campaign \"" + c.getName() + "\" was paused because " + user.getDisplayName() + " was deactivated",
                    null, null, null);
        }
        return affected.stream().map(Campaign::getName).toList();
    }
}

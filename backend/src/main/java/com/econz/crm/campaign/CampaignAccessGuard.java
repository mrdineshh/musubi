package com.econz.crm.campaign;

import com.econz.crm.access.RecordAccessService;
import com.econz.crm.common.exception.ResourceNotFoundException;
import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.util.UUID;

/**
 * Applies the CRM's record visibility to one campaign. A campaign the user may not see answers "not found", exactly as
 * if it did not exist, so its existence is not revealed. Every endpoint that takes a campaign id goes through here.
 */
@Component
@RequiredArgsConstructor
public class CampaignAccessGuard {

    private final CampaignRepository campaigns;
    private final RecordAccessService access;

    @Transactional(readOnly = true)
    public Campaign requireView(User user, UUID campaignId) {
        Campaign c = campaigns.findById(campaignId)
                .orElseThrow(() -> ResourceNotFoundException.of("Campaign", "id", campaignId));
        if (!access.canViewCampaign(user, c)) {
            throw ResourceNotFoundException.of("Campaign", "id", campaignId);
        }
        return c;
    }
}

package com.econz.crm.campaign;

import com.econz.crm.audit.AuditLogService;
import com.econz.crm.auth.CurrentUser;
import com.econz.crm.campaign.CampaignDtos.*;
import com.econz.crm.common.response.ApiResponse;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

/**
 * New campaigns made from existing ones.
 *
 * <ul>
 *   <li>POST /{id}/emails/{emailId}/create-campaign - a campaign of the people of one group of an email's results</li>
 *   <li>POST /{id}/clone - a copy of the campaign (audience, emails, files, journey) as a new draft</li>
 * </ul>
 * Both need campaign.create and a campaign the user can see. The new campaign is the user's own.
 */
@RestController
@RequestMapping("/api/v1/campaigns")
@RequiredArgsConstructor
public class CampaignCopyController {

    private final CampaignFollowUpService followUp;
    private final CampaignCloneService cloneService;
    private final RbacService rbacService;
    private final CampaignAccessGuard guard;
    private final AuditLogService auditLog;

    @PostMapping("/{id}/emails/{emailId}/create-campaign")
    public ResponseEntity<ApiResponse<CreatedCampaignResult>> createFromEmail(
            @CurrentUser User user, @PathVariable UUID id, @PathVariable UUID emailId,
            @RequestBody CreateFromEmailRequest req) {
        rbacService.requirePermission(user, "campaign.view");
        rbacService.requirePermission(user, "campaign.create");
        Campaign source = guard.requireView(user, id);
        CreatedCampaignResult result = followUp.createFromEmail(id, emailId, req, user);
        auditLog.log(user, "CAMPAIGN_CREATED_FROM_EMAIL", "CAMPAIGN", result.campaignId(),
                "Created campaign \"" + result.name() + "\" with " + result.added() + " people from an email of \""
                        + source.getName() + "\"", null, null, null);
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.of(result));
    }

    @PostMapping("/{id}/clone")
    public ResponseEntity<ApiResponse<CloneResult>> clone(
            @CurrentUser User user, @PathVariable UUID id, @RequestBody CloneRequest req) {
        rbacService.requirePermission(user, "campaign.view");
        rbacService.requirePermission(user, "campaign.create");
        Campaign source = guard.requireView(user, id);
        CloneResult result = cloneService.clone(id, req, user);
        auditLog.log(user, "CAMPAIGN_CLONED", "CAMPAIGN", result.campaignId(),
                "Copied campaign \"" + source.getName() + "\" as \"" + result.name() + "\" (" + result.emails()
                        + " emails, " + result.audience() + " people)", null, null, null);
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.of(result));
    }
}

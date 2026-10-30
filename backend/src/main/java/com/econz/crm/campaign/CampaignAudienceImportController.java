package com.econz.crm.campaign;

import com.econz.crm.audit.AuditLogService;
import com.econz.crm.auth.CurrentUser;
import com.econz.crm.campaign.CampaignDtos.*;
import com.econz.crm.common.response.ApiResponse;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

/**
 * Audience from an uploaded list.
 *
 * <ul>
 *   <li>POST /{id}/audience/import/preview - check an uploaded file, change nothing</li>
 *   <li>POST /{id}/audience/import - add the people the user kept</li>
 *   <li>POST /{id}/audience/add-matching - add every contact a search, filters and saved view find</li>
 *   <li>DELETE /{id}/audience/{memberId} - remove one member (a contact or an uploaded person)</li>
 * </ul>
 * Needs campaign.edit; the service then checks ownership (or campaign.manage) and that the campaign is editable.
 */
@RestController
@RequestMapping("/api/v1/campaigns")
@RequiredArgsConstructor
public class CampaignAudienceImportController {

    private final CampaignAudienceImportService importService;
    private final CampaignService campaignService;
    private final RbacService rbacService;
    private final CampaignAccessGuard guard;
    private final AuditLogService auditLog;

    @PostMapping("/{id}/audience/import/preview")
    public ResponseEntity<ApiResponse<ImportPreview>> preview(
            @CurrentUser User user, @PathVariable UUID id, @RequestBody ImportPreviewRequest req) {
        rbacService.requirePermission(user, "campaign.edit");
        guard.requireView(user, id);
        return ResponseEntity.ok(ApiResponse.of(importService.preview(id, req == null ? null : req.csv(), user)));
    }

    @PostMapping("/{id}/audience/import")
    public ResponseEntity<ApiResponse<ImportResult>> importRows(
            @CurrentUser User user, @PathVariable UUID id, @RequestBody ImportRequest req) {
        rbacService.requirePermission(user, "campaign.edit");
        guard.requireView(user, id);
        ImportResult result = importService.commit(id, req == null ? null : req.rows(), user);
        auditLog.log(user, "CAMPAIGN_AUDIENCE_IMPORTED", "CAMPAIGN", id,
                "Added " + result.added() + " people from an uploaded list to the audience", null, null, null);
        return ResponseEntity.ok(ApiResponse.of(result));
    }

    @PostMapping("/{id}/audience/add-matching")
    public ResponseEntity<ApiResponse<AddContactsResult>> addMatching(
            @CurrentUser User user, @PathVariable UUID id, @RequestBody(required = false) AddMatchingRequest req) {
        rbacService.requirePermission(user, "campaign.edit");
        rbacService.requirePermission(user, "contact.view");
        guard.requireView(user, id);
        AddContactsResult result = importService.addMatching(id, req, user);
        auditLog.log(user, "CAMPAIGN_AUDIENCE_ADDED", "CAMPAIGN", id,
                "Added " + result.added() + " contact(s) to the audience from a filtered list", null, null, null);
        return ResponseEntity.ok(ApiResponse.of(result));
    }

    @DeleteMapping("/{id}/audience/{memberId}")
    public ResponseEntity<Void> removeMember(
            @CurrentUser User user, @PathVariable UUID id, @PathVariable UUID memberId) {
        rbacService.requirePermission(user, "campaign.edit");
        guard.requireView(user, id);
        campaignService.removeMember(id, memberId, user);
        auditLog.log(user, "CAMPAIGN_AUDIENCE_REMOVED", "CAMPAIGN", id, "Removed a person from the audience", null, null, null);
        return ResponseEntity.noContent().build();
    }
}

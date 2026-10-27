package com.econz.crm.campaign;

import com.econz.crm.audit.AuditLogService;
import com.econz.crm.auth.CurrentUser;
import com.econz.crm.common.response.ApiResponse;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

/**
 * POST /api/v1/campaigns/{id}/emails/{emailId}/export/google-sheets - export one email's analytics to a Google Sheet.
 * Needs campaign.view and campaign.export, and the campaign must be visible to the user. The Google token (drive.file)
 * comes from the browser, as for the other exports.
 */
@RestController
@RequestMapping("/api/v1/campaigns")
@RequiredArgsConstructor
public class CampaignExportController {

    private final CampaignExportService exportService;
    private final RbacService rbacService;
    private final CampaignAccessGuard guard;
    private final AuditLogService auditLog;

    @PostMapping("/{id}/emails/{emailId}/export/google-sheets")
    public ResponseEntity<ApiResponse<String>> export(
            @CurrentUser User user,
            @PathVariable UUID id,
            @PathVariable UUID emailId,
            @RequestHeader("Google-Access-Token") String googleToken,
            @RequestBody(required = false) CampaignExportService.ExportRequest req) {
        rbacService.requirePermission(user, "campaign.view");
        rbacService.requirePermission(user, "campaign.export");
        Campaign campaign = guard.requireView(user, id);
        String url = exportService.export(id, emailId, req, googleToken, user);
        auditLog.log(user, "CAMPAIGN_EXPORTED", "CAMPAIGN", id,
                "Exported the analytics of an email of campaign \"" + campaign.getName() + "\" to Google Sheets",
                null, null, null);
        return ResponseEntity.ok(ApiResponse.of(url));
    }
}

package com.econz.crm.campaign;

import com.econz.crm.audit.AuditLogService;
import com.econz.crm.auth.CurrentUser;
import com.econz.crm.campaign.CampaignDtos.AttachmentUpload;
import com.econz.crm.campaign.CampaignDtos.AttachmentView;
import com.econz.crm.common.response.ApiResponse;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

/**
 * Files attached to a campaign email.
 *
 * <ul>
 *   <li>POST /{id}/emails/{emailId}/attachments - attach a file (base64 in the body)</li>
 *   <li>DELETE /{id}/emails/{emailId}/attachments/{attachmentId} - remove one</li>
 * </ul>
 * Needs campaign.edit; the service then checks ownership (or campaign.manage) and that the campaign is editable. The
 * list of files comes with the email itself.
 */
@RestController
@RequestMapping("/api/v1/campaigns")
@RequiredArgsConstructor
public class CampaignAttachmentController {

    private final CampaignAttachmentService service;
    private final RbacService rbacService;
    private final CampaignAccessGuard guard;
    private final AuditLogService auditLog;

    @PostMapping("/{id}/emails/{emailId}/attachments")
    public ResponseEntity<ApiResponse<AttachmentView>> add(
            @CurrentUser User user, @PathVariable UUID id, @PathVariable UUID emailId,
            @RequestBody AttachmentUpload upload) {
        rbacService.requirePermission(user, "campaign.edit");
        guard.requireView(user, id);
        AttachmentView added = service.add(id, emailId, upload, user);
        auditLog.log(user, "CAMPAIGN_EMAIL_ATTACHMENT_ADDED", "CAMPAIGN", id,
                "Attached \"" + added.fileName() + "\" to a campaign email", null, null, null);
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.of(added));
    }

    @DeleteMapping("/{id}/emails/{emailId}/attachments/{attachmentId}")
    public ResponseEntity<Void> remove(
            @CurrentUser User user, @PathVariable UUID id, @PathVariable UUID emailId, @PathVariable UUID attachmentId) {
        rbacService.requirePermission(user, "campaign.edit");
        guard.requireView(user, id);
        service.remove(id, emailId, attachmentId, user);
        auditLog.log(user, "CAMPAIGN_EMAIL_ATTACHMENT_REMOVED", "CAMPAIGN", id,
                "Removed a file from a campaign email", null, null, null);
        return ResponseEntity.noContent().build();
    }
}

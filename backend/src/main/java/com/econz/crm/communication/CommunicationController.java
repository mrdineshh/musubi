package com.econz.crm.communication;

import com.econz.crm.auth.CurrentUser;
import com.econz.crm.common.response.ApiResponse;
import com.econz.crm.communication.dto.SendEmailRequest;
import com.econz.crm.communication.dto.SendEmailResponse;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequiredArgsConstructor
public class CommunicationController {

    private final GmailService gmailService;
    private final RbacService rbacService;

    /**
     * POST /api/v1/communications/email/send
     *
     * Sends an email via the authenticated user's Gmail account and records
     * a full CRM EMAIL activity on the specified associated records.
     *
     * The request body must include:
     *   - googleAccessToken  : Google OAuth2 access token with gmail.send scope
     *   - to / subject / body: standard email fields
     *   - associations       : at least one CRM record to attach the activity to
     */
    @PostMapping("/api/v1/communications/email/send")
    public ResponseEntity<ApiResponse<SendEmailResponse>> sendEmail(
            @Valid @RequestBody SendEmailRequest req,
            @CurrentUser User currentUser) {

        rbacService.requirePermission(currentUser, "activity.create");
        SendEmailResponse response = gmailService.sendEmail(req, currentUser);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.of(response));
    }

    /**
     * GET /api/v1/communications/email/attachments/{gmailMessageId}/{attachmentId}
     *
     * Downloads an email attachment securely via Gmail API on behalf of authenticated CRM user.
     */
    @GetMapping("/api/v1/communications/email/attachments/{gmailMessageId}/{attachmentId}")
    public ResponseEntity<byte[]> downloadAttachment(
            @PathVariable String gmailMessageId,
            @PathVariable String attachmentId,
            @RequestParam(required = false) String accessToken,
            @CurrentUser User currentUser) throws Exception {

        rbacService.requirePermission(currentUser, "activity.view");
        byte[] data = gmailService.downloadAttachment(gmailMessageId, attachmentId, accessToken, currentUser);
        return ResponseEntity.ok()
                .header("Content-Disposition", "inline; filename=\"attachment\"")
                .body(data);
    }
}

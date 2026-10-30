package com.econz.crm.assistant.compose;

import com.econz.crm.assistant.RateLimitException;
import com.econz.crm.assistant.compose.EmailDraftDtos.DraftRequest;
import com.econz.crm.assistant.compose.EmailDraftDtos.DraftResponse;
import com.econz.crm.assistant.compose.EmailDraftDtos.Purpose;
import com.econz.crm.assistant.gemini.GeminiException;
import com.econz.crm.auth.CurrentUser;
import com.econz.crm.common.response.ApiResponse;
import com.econz.crm.common.response.ErrorResponse;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

/**
 * POST /api/v1/ai/email-draft - write or revise an email with Gemini.
 *
 * A CRM email needs the right to send email (activity.create); a campaign email needs campaign.edit. Nothing is saved:
 * the answer goes back into the editor and the user decides what to keep.
 */
@RestController
@RequestMapping("/api/v1/ai")
@RequiredArgsConstructor
@Slf4j
public class EmailDraftController {

    private final EmailDraftService service;
    private final RbacService rbacService;

    @PostMapping("/email-draft")
    public ApiResponse<DraftResponse> draft(@CurrentUser User user, @Valid @RequestBody DraftRequest request) {
        rbacService.requirePermission(user, request.purpose() == Purpose.CRM_EMAIL ? "activity.create" : "campaign.edit");
        return ApiResponse.of(service.draft(user, request));
    }

    @ExceptionHandler(GeminiException.class)
    public ResponseEntity<ErrorResponse> handleGemini(GeminiException ex) {
        log.warn("[EmailDraft] model call failed: {}", ex.getMessage(), ex.getCause());
        return ResponseEntity.status(HttpStatus.BAD_GATEWAY).contentType(MediaType.APPLICATION_JSON)
                .body(ErrorResponse.of("ASSISTANT_UNAVAILABLE", ex.getMessage()));
    }

    @ExceptionHandler(RateLimitException.class)
    public ResponseEntity<ErrorResponse> handleRateLimit(RateLimitException ex) {
        return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
                .header("Retry-After", String.valueOf(ex.getRetryAfterSeconds()))
                .contentType(MediaType.APPLICATION_JSON)
                .body(ErrorResponse.of("RATE_LIMITED", ex.getMessage()));
    }

    @ExceptionHandler(EmailDraftService.DraftUnavailableException.class)
    public ResponseEntity<ErrorResponse> handleDisabled(EmailDraftService.DraftUnavailableException ex) {
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).contentType(MediaType.APPLICATION_JSON)
                .body(ErrorResponse.of("ASSISTANT_DISABLED", ex.getMessage()));
    }
}

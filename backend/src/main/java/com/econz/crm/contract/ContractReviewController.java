package com.econz.crm.contract;

import com.econz.crm.auth.CurrentUser;
import com.econz.crm.common.response.ApiResponse;
import com.econz.crm.contract.ContractReviewService.CommentView;
import com.econz.crm.contract.ContractReviewService.StaffReview;
import com.econz.crm.contract.ContractReviewService.WordingVersion;
import com.econz.crm.contract.dto.ContractDtos.ContractView;
import com.econz.crm.user.User;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

/**
 * A contract's review with the customer, on Econz's side (see {@link ContractReviewService}).
 *
 * <ul>
 *   <li>GET /{id}/review: the agreement as a page, the comment threads, the wording versions</li>
 *   <li>POST /{id}/comments, POST /{id}/comments/{threadId}/replies, POST /{id}/comments/{threadId}/resolve, DELETE /{id}/comments/{commentId}</li>
 *   <li>POST /{id}/send-back: the same document back to the customer with the replies (the contract does not change)</li>
 *   <li>POST /{id}/wording (save a version), POST /{id}/wording/reset, POST /{id}/wording/preview (a PDF)</li>
 * </ul>
 * Changing the contract after a review uses POST /{id}/reopen, as for a rejected contract.
 */
@RestController
@RequestMapping("/api/v1/contracts")
@RequiredArgsConstructor
public class ContractReviewController {

    private final ContractReviewService review;

    public record CommentRequest(@Size(max = 160) String anchorKey, @Size(max = 200) String anchorLabel, @Size(max = 2000) String quote,
                                 @Size(max = 4000) String body, boolean internal) {}

    public record ReplyRequest(@Size(max = 4000) String body, boolean internal) {}

    public record ResolveRequest(boolean resolved) {}

    public record WordingRequest(@Size(max = 200_000) String body, @Size(max = 500) String note) {}

    public record PreviewRequest(@Size(max = 200_000) String body) {}

    @GetMapping("/{id}/review")
    public ResponseEntity<ApiResponse<StaffReview>> get(@PathVariable UUID id, @CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(review.review(id, user)));
    }

    @PostMapping("/{id}/comments")
    public ResponseEntity<ApiResponse<CommentView>> comment(@PathVariable UUID id, @RequestBody @Valid CommentRequest req, @CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(review.comment(id, req.anchorKey(), req.anchorLabel(), req.quote(), req.body(), req.internal(), user)));
    }

    @PostMapping("/{id}/comments/{threadId}/replies")
    public ResponseEntity<ApiResponse<CommentView>> reply(@PathVariable UUID id, @PathVariable UUID threadId, @RequestBody @Valid ReplyRequest req,
                                                          @CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(review.reply(id, threadId, req.body(), req.internal(), user)));
    }

    @PostMapping("/{id}/comments/{threadId}/resolve")
    public ResponseEntity<Void> resolve(@PathVariable UUID id, @PathVariable UUID threadId, @RequestBody ResolveRequest req, @CurrentUser User user) {
        review.resolve(id, threadId, req.resolved(), user);
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/{id}/comments/{commentId}")
    public ResponseEntity<Void> delete(@PathVariable UUID id, @PathVariable UUID commentId, @CurrentUser User user) {
        review.delete(id, commentId, user);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/{id}/send-back")
    public ResponseEntity<ApiResponse<ContractView>> sendBack(@PathVariable UUID id, @CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(review.sendBack(id, user)));
    }

    @PostMapping("/{id}/wording")
    public ResponseEntity<ApiResponse<WordingVersion>> saveWording(@PathVariable UUID id, @RequestBody @Valid WordingRequest req, @CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(review.saveWording(id, req.body(), req.note(), user)));
    }

    @PostMapping("/{id}/wording/reset")
    public ResponseEntity<ApiResponse<WordingVersion>> resetWording(@PathVariable UUID id, @CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(review.resetWording(id, user)));
    }

    @PostMapping("/{id}/wording/preview")
    public ResponseEntity<byte[]> preview(@PathVariable UUID id, @RequestBody(required = false) @Valid PreviewRequest req, @CurrentUser User user) {
        byte[] pdf = review.previewWording(id, req == null ? null : req.body(), user);
        return ResponseEntity.ok().contentType(MediaType.APPLICATION_PDF)
                .header(HttpHeaders.CONTENT_DISPOSITION, "inline; filename=\"wording-preview.pdf\"")
                .body(pdf);
    }
}

package com.econz.crm.contract;

import com.econz.crm.common.response.ApiResponse;
import com.econz.crm.contract.ContractSigningService.PublicInfo;
import com.econz.crm.contract.dto.ContractDtos.DeclineRequest;
import com.econz.crm.contract.dto.ContractDtos.SignatureRequest;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.Map;
import java.util.UUID;

/**
 * What the customer's signing page calls. No CRM login: the token from the emailed link identifies the signer, a code
 * emailed to them proves the address, and the session that comes back lets them see the document and sign. See
 * {@link ContractSigningService}.
 *
 * <p>The token travels in the {@code X-Signing-Token} header, never in the URL: request URLs end up in server and proxy
 * logs, headers do not. The emailed link carries it after a "#", which browsers do not send either.
 */
@RestController
@RequestMapping("/api/v1/public/sign")
@RequiredArgsConstructor
public class PublicSigningController {

    static final String TOKEN_HEADER = "X-Signing-Token";
    static final String SESSION_HEADER = "X-Signing-Session";

    private final ContractSigningService signing;
    private final ContractReviewService review;

    public record CodeRequest(String code) {}

    public record SignBody(@NotNull @Valid SignatureRequest signature, boolean consent) {}

    public record CommentBody(@Size(max = 160) String anchorKey, @Size(max = 200) String anchorLabel, @Size(max = 2000) String quote,
                              @Size(max = 4000) String body) {}

    public record TextBody(@Size(max = 4000) String body) {}

    public record SendBackBody(@Size(max = 4000) String message) {}

    @GetMapping
    public ResponseEntity<ApiResponse<PublicInfo>> info(@RequestHeader(value = TOKEN_HEADER, required = false) String token) {
        return ResponseEntity.ok(ApiResponse.of(signing.info(token)));
    }

    @PostMapping("/code")
    public ResponseEntity<Void> requestCode(@RequestHeader(value = TOKEN_HEADER, required = false) String token) {
        signing.requestCode(token);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/verify")
    public ResponseEntity<ApiResponse<Map<String, String>>> verify(@RequestHeader(value = TOKEN_HEADER, required = false) String token,
                                                                   @RequestBody CodeRequest req) {
        return ResponseEntity.ok(ApiResponse.of(Map.of("session", signing.verifyCode(token, req.code()))));
    }

    @GetMapping("/document")
    public ResponseEntity<byte[]> document(@RequestHeader(value = TOKEN_HEADER, required = false) String token,
                                           @RequestHeader(value = SESSION_HEADER, required = false) String session) {
        return ResponseEntity.ok()
                .contentType(MediaType.APPLICATION_PDF)
                .header(HttpHeaders.CONTENT_DISPOSITION, "inline; filename=\"contract.pdf\"")
                .header(HttpHeaders.CACHE_CONTROL, "no-store")
                .body(signing.document(token, session));
    }

    @PostMapping("/sign")
    public ResponseEntity<Void> sign(@RequestHeader(value = TOKEN_HEADER, required = false) String token,
                                     @RequestHeader(value = SESSION_HEADER, required = false) String session,
                                     @RequestBody @Valid SignBody body, HttpServletRequest http) {
        signing.sign(token, session, body.signature(), body.consent(), clientIp(http), http.getHeader("User-Agent"));
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/decline")
    public ResponseEntity<Void> decline(@RequestHeader(value = TOKEN_HEADER, required = false) String token,
                                        @RequestHeader(value = SESSION_HEADER, required = false) String session,
                                        @RequestBody @Valid DeclineRequest body) {
        signing.decline(token, session, body.reason());
        return ResponseEntity.noContent().build();
    }

    // ─── Reviewing: the agreement as a page, comments, sending it back ─────────

    @GetMapping("/review")
    public ResponseEntity<ApiResponse<ContractReviewService.CustomerReview>> review(@RequestHeader(value = TOKEN_HEADER, required = false) String token,
                                                                                  @RequestHeader(value = SESSION_HEADER, required = false) String session) {
        return ResponseEntity.ok().header(HttpHeaders.CACHE_CONTROL, "no-store").body(ApiResponse.of(review.customerReview(token, session)));
    }

    @PostMapping("/comments")
    public ResponseEntity<ApiResponse<ContractReviewService.CommentView>> comment(@RequestHeader(value = TOKEN_HEADER, required = false) String token,
                                                                                 @RequestHeader(value = SESSION_HEADER, required = false) String session,
                                                                                 @RequestBody @Valid CommentBody body) {
        return ResponseEntity.ok(ApiResponse.of(review.customerComment(token, session, body.anchorKey(), body.anchorLabel(), body.quote(), body.body())));
    }

    @PostMapping("/comments/{threadId}/replies")
    public ResponseEntity<ApiResponse<ContractReviewService.CommentView>> reply(@RequestHeader(value = TOKEN_HEADER, required = false) String token,
                                                                               @RequestHeader(value = SESSION_HEADER, required = false) String session,
                                                                               @PathVariable UUID threadId, @RequestBody @Valid TextBody body) {
        return ResponseEntity.ok(ApiResponse.of(review.customerReply(token, session, threadId, body.body())));
    }

    @PutMapping("/comments/{commentId}")
    public ResponseEntity<ApiResponse<ContractReviewService.CommentView>> edit(@RequestHeader(value = TOKEN_HEADER, required = false) String token,
                                                                              @RequestHeader(value = SESSION_HEADER, required = false) String session,
                                                                              @PathVariable UUID commentId, @RequestBody @Valid TextBody body) {
        return ResponseEntity.ok(ApiResponse.of(review.customerEdit(token, session, commentId, body.body())));
    }

    @DeleteMapping("/comments/{commentId}")
    public ResponseEntity<Void> delete(@RequestHeader(value = TOKEN_HEADER, required = false) String token,
                                       @RequestHeader(value = SESSION_HEADER, required = false) String session,
                                       @PathVariable UUID commentId) {
        review.customerDelete(token, session, commentId);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/request-changes")
    public ResponseEntity<Void> requestChanges(@RequestHeader(value = TOKEN_HEADER, required = false) String token,
                                               @RequestHeader(value = SESSION_HEADER, required = false) String session,
                                               @RequestBody(required = false) @Valid SendBackBody body) {
        review.requestChanges(token, session, body == null ? null : body.message());
        return ResponseEntity.noContent().build();
    }

    private static String clientIp(HttpServletRequest http) {
        // Cloud Run appends the real client address as the LAST entry. Earlier entries are whatever the caller sent,
        // so they can be forged: the signing evidence must use the last one.
        String forwarded = http.getHeader("X-Forwarded-For");
        if (forwarded != null && !forwarded.isBlank()) {
            String[] parts = forwarded.split(",");
            return parts[parts.length - 1].trim();
        }
        return http.getRemoteAddr();
    }
}

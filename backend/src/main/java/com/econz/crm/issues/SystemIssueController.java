package com.econz.crm.issues;

import com.econz.crm.auth.CurrentUser;
import com.econz.crm.common.exception.ForbiddenException;
import com.econz.crm.common.exception.ResourceNotFoundException;
import com.econz.crm.common.response.ApiResponse;
import com.econz.crm.common.response.PagedApiResponse;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import com.econz.crm.assistant.RateLimitException;
import com.econz.crm.assistant.gemini.GeminiException;
import com.econz.crm.common.response.ErrorResponse;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;

/** The automatically detected issues shown on the Bugs page. Super Admins only. */
@RestController
@RequestMapping("/api/v1/system-issues")
@RequiredArgsConstructor
public class SystemIssueController {

    public record StatusChange(String status) {}

    private static final Set<String> STATUSES = Set.of("OPEN", "RESOLVED", "IGNORED");

    private final IssueStore store;
    private final RbacService rbacService;
    private final IssueExplainer explainer;

    private void requireSuperAdmin(User user) {
        if (!rbacService.isSuperAdmin(user)) {
            throw new ForbiddenException("Only a Super Admin can see the automatically detected issues.");
        }
    }

    @GetMapping
    public ResponseEntity<PagedApiResponse<IssueStore.Issue>> list(
            @CurrentUser User user,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size,
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String source,
            @RequestParam(required = false) String search) {
        requireSuperAdmin(user);
        return ResponseEntity.ok(PagedApiResponse.of(store.list(
                oneOf(status), source == null || source.isBlank() ? null : IssueEvent.Source.valueOf(source.toUpperCase(Locale.ROOT)).name(),
                search == null || search.isBlank() ? null : search.trim(),
                Math.max(0, page), Math.min(Math.max(1, size), 100))));
    }

    @GetMapping("/summary")
    public ResponseEntity<ApiResponse<IssueStore.Summary>> summary(@CurrentUser User user) {
        requireSuperAdmin(user);
        return ResponseEntity.ok(ApiResponse.of(store.summary()));
    }

    @PutMapping("/{id}/status")
    public ResponseEntity<ApiResponse<IssueStore.Issue>> setStatus(
            @CurrentUser User user, @PathVariable UUID id, @RequestBody StatusChange change) {
        requireSuperAdmin(user);
        String status = oneOf(change == null ? null : change.status());
        if (status == null) throw new IllegalArgumentException("status is required");
        require(id);
        store.setStatus(id, status, user.getDisplayName(), LocalDateTime.now(ZoneOffset.UTC));
        return ResponseEntity.ok(ApiResponse.of(require(id)));
    }

    /** Asks the assistant for a short "what probably happened" and keeps it on the issue. */
    @PostMapping("/{id}/explain")
    public ResponseEntity<ApiResponse<IssueStore.Issue>> explain(@CurrentUser User user, @PathVariable UUID id) {
        requireSuperAdmin(user);
        return ResponseEntity.ok(ApiResponse.of(explainer.explain(require(id))));
    }

    @ExceptionHandler(GeminiException.class)
    public ResponseEntity<ErrorResponse> handleGemini(GeminiException ex) {
        return ResponseEntity.status(HttpStatus.BAD_GATEWAY).contentType(MediaType.APPLICATION_JSON)
                .body(ErrorResponse.of("ASSISTANT_UNAVAILABLE", "The assistant could not explain this right now. Try again in a moment."));
    }

    @ExceptionHandler(RateLimitException.class)
    public ResponseEntity<ErrorResponse> handleRateLimit(RateLimitException ex) {
        return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS).header("Retry-After", String.valueOf(ex.getRetryAfterSeconds()))
                .contentType(MediaType.APPLICATION_JSON).body(ErrorResponse.of("RATE_LIMITED", ex.getMessage()));
    }

    @ExceptionHandler(IssueExplainer.UnavailableException.class)
    public ResponseEntity<ErrorResponse> handleDisabled(IssueExplainer.UnavailableException ex) {
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).contentType(MediaType.APPLICATION_JSON)
                .body(ErrorResponse.of("ASSISTANT_DISABLED", ex.getMessage()));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(@CurrentUser User user, @PathVariable UUID id) {
        requireSuperAdmin(user);
        if (store.delete(id) == 0) throw ResourceNotFoundException.of("Issue", "id", id);
        return ResponseEntity.noContent().build();
    }

    private IssueStore.Issue require(UUID id) {
        return store.find(id).orElseThrow(() -> ResourceNotFoundException.of("Issue", "id", id));
    }

    private static String oneOf(String status) {
        if (status == null || status.isBlank()) return null;
        String s = status.toUpperCase(Locale.ROOT);
        if (!STATUSES.contains(s)) throw new IllegalArgumentException("Unknown status: " + status);
        return s;
    }
}

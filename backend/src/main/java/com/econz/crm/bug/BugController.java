package com.econz.crm.bug;

import com.econz.crm.auth.CurrentUser;
import com.econz.crm.bug.BugDtos.BugView;
import com.econz.crm.bug.BugDtos.ReportRequest;
import com.econz.crm.bug.BugDtos.Screenshot;
import com.econz.crm.bug.BugDtos.StatusRequest;
import com.econz.crm.bug.BugDtos.Summary;
import com.econz.crm.common.pagination.PageableUtils;
import com.econz.crm.common.response.ApiResponse;
import com.econz.crm.common.response.PagedApiResponse;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Pageable;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.time.Duration;
import java.util.UUID;

/**
 * Bug reporting API. Reporting (POST /) is open to every signed-in user; everything else needs bug.manage.
 */
@RestController
@RequestMapping("/api/v1/bugs")
@RequiredArgsConstructor
public class BugController {

    private static final String MANAGE = "bug.manage";

    private final BugService bugService;
    private final RbacService rbacService;

    @PostMapping
    public ResponseEntity<ApiResponse<BugView>> report(
            @CurrentUser User user,
            @RequestBody ReportRequest req,
            @RequestHeader(value = HttpHeaders.USER_AGENT, required = false) String userAgent) {
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.of(bugService.report(user, req, userAgent)));
    }

    @GetMapping
    public ResponseEntity<PagedApiResponse<BugView>> list(
            @CurrentUser User user,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "25") int size,
            @RequestParam(required = false) BugStatus status,
            @RequestParam(required = false) String search) {
        rbacService.requirePermission(user, MANAGE);
        Pageable pageable = PageableUtils.build(page, size, "createdAt", "desc");
        return ResponseEntity.ok(PagedApiResponse.of(bugService.list(status, search, pageable)));
    }

    @GetMapping("/summary")
    public ResponseEntity<ApiResponse<Summary>> summary(@CurrentUser User user) {
        rbacService.requirePermission(user, MANAGE);
        return ResponseEntity.ok(ApiResponse.of(bugService.summary()));
    }

    @GetMapping("/{id}/screenshot")
    public ResponseEntity<byte[]> screenshot(@CurrentUser User user, @PathVariable UUID id) {
        rbacService.requirePermission(user, MANAGE);
        Screenshot s = bugService.screenshot(id);
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(s.contentType()))
                .header("X-Content-Type-Options", "nosniff")
                .cacheControl(CacheControl.maxAge(Duration.ofHours(1)).cachePrivate())
                .body(s.data());
    }

    @PutMapping("/{id}/status")
    public ResponseEntity<ApiResponse<BugView>> setStatus(
            @CurrentUser User user, @PathVariable UUID id, @RequestBody StatusRequest req) {
        rbacService.requirePermission(user, MANAGE);
        return ResponseEntity.ok(ApiResponse.of(bugService.setStatus(id, req.status(), req.note(), user)));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(@CurrentUser User user, @PathVariable UUID id) {
        rbacService.requirePermission(user, MANAGE);
        bugService.delete(id, user);
        return ResponseEntity.noContent().build();
    }
}

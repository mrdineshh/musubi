package com.econz.crm.notification;

import com.econz.crm.auth.CurrentUser;
import com.econz.crm.common.response.ApiResponse;
import com.econz.crm.common.response.PagedApiResponse;
import com.econz.crm.notification.NotificationService.PreferenceView;
import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** A user's own notifications. Everything here is scoped to the signed-in user, so there is nothing further to authorise. */
@RestController
@RequestMapping("/api/v1/notifications")
@RequiredArgsConstructor
public class NotificationController {

    private final NotificationService service;

    public record NotificationView(UUID id, String type, String module, String title, String message, String priority,
                                   UUID recordId, String recordIdentifier, String linkUrl, String actorName,
                                   Instant timestamp, boolean read) {
        static NotificationView from(Notification n) {
            return new NotificationView(n.getId(), n.getType(), n.getModule(), n.getTitle(), n.getMessage(),
                    n.getPriority(), n.getRecordId(), n.getRecordLabel(), n.getLinkUrl(), n.getActorName(),
                    n.getCreatedAt().atZone(ZoneId.systemDefault()).toInstant(), n.getReadAt() != null);
        }
    }

    public record PreferencesRequest(Map<String, Boolean> preferences) {}

    @GetMapping
    public ResponseEntity<PagedApiResponse<NotificationView>> list(
            @CurrentUser User user,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "30") int size,
            @RequestParam(defaultValue = "false") boolean unreadOnly) {
        return ResponseEntity.ok(PagedApiResponse.of(
                service.list(user.getId(), unreadOnly, page, size).map(NotificationView::from)));
    }

    @GetMapping("/unread-count")
    public ResponseEntity<ApiResponse<Long>> unreadCount(@CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(service.unreadCount(user.getId())));
    }

    @PostMapping("/{id}/read")
    public ResponseEntity<ApiResponse<Void>> markRead(@CurrentUser User user, @PathVariable UUID id) {
        service.markRead(user.getId(), id);
        return ResponseEntity.ok(ApiResponse.of(null));
    }

    @PostMapping("/read-all")
    public ResponseEntity<ApiResponse<Void>> markAllRead(@CurrentUser User user) {
        service.markAllRead(user.getId());
        return ResponseEntity.ok(ApiResponse.of(null));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<ApiResponse<Void>> delete(@CurrentUser User user, @PathVariable UUID id) {
        service.delete(user.getId(), id);
        return ResponseEntity.ok(ApiResponse.of(null));
    }

    @DeleteMapping
    public ResponseEntity<ApiResponse<Void>> deleteAll(@CurrentUser User user) {
        service.deleteAll(user.getId());
        return ResponseEntity.ok(ApiResponse.of(null));
    }

    @GetMapping("/preferences")
    public ResponseEntity<ApiResponse<List<PreferenceView>>> preferences(@CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(service.preferences(user.getId())));
    }

    @PutMapping("/preferences")
    public ResponseEntity<ApiResponse<List<PreferenceView>>> savePreferences(
            @CurrentUser User user, @RequestBody PreferencesRequest req) {
        return ResponseEntity.ok(ApiResponse.of(
                service.savePreferences(user.getId(), req.preferences() != null ? req.preferences() : Map.of())));
    }
}

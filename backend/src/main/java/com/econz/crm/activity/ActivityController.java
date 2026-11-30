package com.econz.crm.activity;

import com.econz.crm.activity.dto.ActivityCreateRequest;
import com.econz.crm.activity.dto.ActivityResponse;
import com.econz.crm.activity.dto.ActivityUpdateRequest;
import com.econz.crm.association.ObjectType;
import com.econz.crm.auth.CurrentUser;
import com.econz.crm.common.response.ApiResponse;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequiredArgsConstructor
public class ActivityController {

    private final ActivityService activityService;
    private final RbacService rbacService;
    private final com.econz.crm.access.RecordLinkGuard linkGuard;

    /**
     * POST /api/v1/activities
     * Create a new activity linked to one or more CRM records.
     */
    @PostMapping("/api/v1/activities")
    public ResponseEntity<ApiResponse<ActivityResponse>> create(
            @Valid @RequestBody ActivityCreateRequest req,
            @CurrentUser User currentUser) {
        rbacService.requirePermission(currentUser, "activity.create");
        linkGuard.requireNewLinks(currentUser, null, req.getAssociations());
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.of(activityService.create(req, currentUser)));
    }

    /**
     * GET /api/v1/activities/{id}
     * Get an activity by ID.
     */
    @GetMapping("/api/v1/activities/{id}")
    public ResponseEntity<ApiResponse<ActivityResponse>> getById(
            @PathVariable UUID id,
            @CurrentUser User currentUser) {
        rbacService.requirePermission(currentUser, "activity.view");
        return ResponseEntity.ok(ApiResponse.of(activityService.getById(id, currentUser)));
    }

    /**
     * PATCH /api/v1/activities/{id}
     * Update an activity.
     */
    @PatchMapping("/api/v1/activities/{id}")
    public ResponseEntity<ApiResponse<ActivityResponse>> update(
            @PathVariable UUID id,
            @RequestBody ActivityUpdateRequest req,
            @CurrentUser User currentUser) {
        rbacService.requirePermission(currentUser, "activity.edit");
        linkGuard.requireNewLinks(currentUser, id, req.getAssociations());
        return ResponseEntity.ok(ApiResponse.of(activityService.update(id, req, currentUser)));
    }

    /**
     * DELETE /api/v1/activities/{id}
     * Delete an activity.
     */
    @DeleteMapping("/api/v1/activities/{id}")
    public ResponseEntity<ApiResponse<Void>> delete(
            @PathVariable UUID id,
            @CurrentUser User currentUser) {
        rbacService.requirePermission(currentUser, "activity.delete");
        activityService.delete(id, currentUser);
        return ResponseEntity.ok(ApiResponse.of(null));
    }

    /**
     * GET /api/v1/activities?entityType=COMPANY&entityId={id}&type=NOTE
     * Get activities for a specific entity with optional type filter.
     */
    @GetMapping("/api/v1/activities")
    public ResponseEntity<ApiResponse<List<ActivityResponse>>> getActivities(
            @RequestParam ObjectType entityType,
            @RequestParam UUID entityId,
            @RequestParam(required = false) ActivityType type,
            @CurrentUser User currentUser) {
        rbacService.requirePermission(currentUser, "activity.view");
        return ResponseEntity.ok(ApiResponse.of(activityService.getActivitiesForEntity(entityType, entityId, type, currentUser)));
    }

    /**
     * GET /api/v1/companies/{companyId}/activities
     */
    @GetMapping("/api/v1/companies/{companyId}/activities")
    public ResponseEntity<ApiResponse<List<ActivityResponse>>> getCompanyActivities(
            @PathVariable UUID companyId,
            @RequestParam(required = false) ActivityType type,
            @CurrentUser User currentUser) {
        rbacService.requirePermission(currentUser, "activity.view");
        return ResponseEntity.ok(ApiResponse.of(activityService.getActivitiesForEntity(ObjectType.COMPANY, companyId, type, currentUser)));
    }

    /**
     * GET /api/v1/contacts/{contactId}/activities
     */
    @GetMapping("/api/v1/contacts/{contactId}/activities")
    public ResponseEntity<ApiResponse<List<ActivityResponse>>> getContactActivities(
            @PathVariable UUID contactId,
            @RequestParam(required = false) ActivityType type,
            @CurrentUser User currentUser) {
        rbacService.requirePermission(currentUser, "activity.view");
        return ResponseEntity.ok(ApiResponse.of(activityService.getActivitiesForEntity(ObjectType.CONTACT, contactId, type, currentUser)));
    }

    /**
     * GET /api/v1/deals/{dealId}/activities
     */
    @GetMapping("/api/v1/deals/{dealId}/activities")
    public ResponseEntity<ApiResponse<List<ActivityResponse>>> getDealActivities(
            @PathVariable UUID dealId,
            @RequestParam(required = false) ActivityType type,
            @CurrentUser User currentUser) {
        rbacService.requirePermission(currentUser, "activity.view");
        return ResponseEntity.ok(ApiResponse.of(activityService.getActivitiesForEntity(ObjectType.DEAL, dealId, type, currentUser)));
    }
}

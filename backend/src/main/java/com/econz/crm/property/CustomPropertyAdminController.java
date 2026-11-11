package com.econz.crm.property;

import com.econz.crm.auth.CurrentUser;
import com.econz.crm.common.response.ApiResponse;
import com.econz.crm.property.dto.*;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

/**
 * Admin-only endpoints for managing custom property definitions.
 * All endpoints require the property.manage permission.
 */
@RestController
@RequestMapping("/api/v1/admin/properties")
@RequiredArgsConstructor
public class CustomPropertyAdminController {

    private final CustomPropertyService propertyService;
    private final RbacService rbacService;

    /** GET /api/v1/admin/properties?entityType=COMPANY — list all properties (active + inactive) */
    @GetMapping
    public ResponseEntity<ApiResponse<List<CustomPropertyResponse>>> list(
            @RequestParam(required = false) EntityType entityType,
            @CurrentUser User currentUser) {
        // The record forms need the field definitions of their own object type, so anyone who can view that type
        // may read them. Listing every type (the admin page) still needs property.view.
        boolean readsOwnType = entityType != null && rbacService.hasPermission(currentUser, entityType.name().toLowerCase() + ".view");
        if (!readsOwnType) rbacService.requirePermission(currentUser, "property.view");
        return ResponseEntity.ok(ApiResponse.of(propertyService.getAll(entityType)));
    }

    /** POST /api/v1/admin/properties — create a new custom property */
    @PostMapping
    public ResponseEntity<ApiResponse<CustomPropertyResponse>> create(
            @RequestBody @Valid CreatePropertyRequest req,
            @CurrentUser User currentUser) {
        rbacService.requirePermission(currentUser, "property.manage");
        return ResponseEntity.status(201)
                .body(ApiResponse.of(propertyService.create(req, currentUser)));
    }

    /** PATCH /api/v1/admin/properties/{id} — update label, options, active status, etc. */
    @PatchMapping("/{id}")
    public ResponseEntity<ApiResponse<CustomPropertyResponse>> update(
            @PathVariable UUID id,
            @RequestBody @Valid UpdatePropertyRequest req,
            @CurrentUser User currentUser) {
        rbacService.requirePermission(currentUser, "property.manage");
        return ResponseEntity.ok(ApiResponse.of(propertyService.update(id, req, currentUser)));
    }

    /** DELETE /api/v1/admin/properties/{id} — delete property definition and associated values */
    @DeleteMapping("/{id}")
    public ResponseEntity<ApiResponse<Void>> delete(
            @PathVariable UUID id,
            @CurrentUser User currentUser) {
        rbacService.requirePermission(currentUser, "property.manage");
        propertyService.delete(id, currentUser);
        return ResponseEntity.ok(ApiResponse.of(null));
    }
}

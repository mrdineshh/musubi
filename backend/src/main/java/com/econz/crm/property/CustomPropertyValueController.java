package com.econz.crm.property;

import com.econz.crm.auth.CurrentUser;
import com.econz.crm.common.response.ApiResponse;
import com.econz.crm.property.dto.CustomPropertyValueResponse;
import com.econz.crm.property.dto.SetPropertyValuesRequest;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

/**
 * Endpoints for reading and writing custom property values on entity records.
 *
 * Routes follow the entity hierarchy:
 *   GET  /api/v1/companies/{id}/properties   → all active properties + current values
 *   PATCH /api/v1/companies/{id}/properties  → batch upsert values
 *   (same pattern for /contacts and /deals)
 */
@RestController
@RequiredArgsConstructor
public class CustomPropertyValueController {

    private final CustomPropertyValueService valueService;
    private final RbacService rbacService;
    private final com.econz.crm.audit.AuditLogService auditLogService;

    /** Saves values and records who changed which properties on which record. */
    private List<CustomPropertyValueResponse> saveAudited(EntityType type, UUID id, SetPropertyValuesRequest req, User user) {
        List<CustomPropertyValueResponse> result = valueService.setValues(type, id, req);
        java.util.Set<String> keys = req.values() != null ? req.values().keySet() : java.util.Set.of();
        auditLogService.log(user, type.name() + "_CUSTOM_PROPERTIES_UPDATED", type.name(), id,
                type.name().charAt(0) + type.name().substring(1).toLowerCase() + " custom properties updated: " + String.join(", ", keys),
                null, req.values(), null);
        return result;
    }

    // ─── Companies ────────────────────────────────────────────────────────────

    @GetMapping("/api/v1/companies/{id}/properties")
    public ResponseEntity<ApiResponse<List<CustomPropertyValueResponse>>> getCompanyProperties(
            @PathVariable UUID id, @CurrentUser User user) {
        rbacService.requirePermission(user, "company.view");
        return ResponseEntity.ok(ApiResponse.of(valueService.getValues(EntityType.COMPANY, id)));
    }

    @PatchMapping("/api/v1/companies/{id}/properties")
    public ResponseEntity<ApiResponse<List<CustomPropertyValueResponse>>> setCompanyProperties(
            @PathVariable UUID id,
            @RequestBody SetPropertyValuesRequest req,
            @CurrentUser User user) {
        rbacService.requirePermission(user, "company.edit");
        return ResponseEntity.ok(ApiResponse.of(saveAudited(EntityType.COMPANY, id, req, user)));
    }

    // ─── Contacts ─────────────────────────────────────────────────────────────

    @GetMapping("/api/v1/contacts/{id}/properties")
    public ResponseEntity<ApiResponse<List<CustomPropertyValueResponse>>> getContactProperties(
            @PathVariable UUID id, @CurrentUser User user) {
        rbacService.requirePermission(user, "contact.view");
        return ResponseEntity.ok(ApiResponse.of(valueService.getValues(EntityType.CONTACT, id)));
    }

    @PatchMapping("/api/v1/contacts/{id}/properties")
    public ResponseEntity<ApiResponse<List<CustomPropertyValueResponse>>> setContactProperties(
            @PathVariable UUID id,
            @RequestBody SetPropertyValuesRequest req,
            @CurrentUser User user) {
        rbacService.requirePermission(user, "contact.edit");
        return ResponseEntity.ok(ApiResponse.of(saveAudited(EntityType.CONTACT, id, req, user)));
    }

    // ─── Deals ────────────────────────────────────────────────────────────────

    @GetMapping("/api/v1/deals/{id}/properties")
    public ResponseEntity<ApiResponse<List<CustomPropertyValueResponse>>> getDealProperties(
            @PathVariable UUID id, @CurrentUser User user) {
        rbacService.requirePermission(user, "deal.view");
        return ResponseEntity.ok(ApiResponse.of(valueService.getValues(EntityType.DEAL, id)));
    }

    @PatchMapping("/api/v1/deals/{id}/properties")
    public ResponseEntity<ApiResponse<List<CustomPropertyValueResponse>>> setDealProperties(
            @PathVariable UUID id,
            @RequestBody SetPropertyValuesRequest req,
            @CurrentUser User user) {
        rbacService.requirePermission(user, "deal.edit");
        return ResponseEntity.ok(ApiResponse.of(saveAudited(EntityType.DEAL, id, req, user)));
    }
}

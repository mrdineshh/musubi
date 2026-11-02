package com.econz.crm.property;

import com.econz.crm.auth.CurrentUser;
import com.econz.crm.common.exception.ForbiddenException;
import com.econz.crm.common.exception.ResourceNotFoundException;
import com.econz.crm.common.response.ApiResponse;
import com.econz.crm.access.RecordAccessService;
import com.econz.crm.company.CompanyRepository;
import com.econz.crm.contact.ContactRepository;
import com.econz.crm.deal.DealRepository;
import com.econz.crm.property.dto.PropertyValuesBatchRequest;
import com.econz.crm.property.dto.CustomPropertyValueResponse;
import com.econz.crm.property.dto.SetPropertyValuesRequest;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;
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
    private final RecordAccessService recordAccessService;
    private final CompanyRepository companyRepository;
    private final ContactRepository contactRepository;
    private final DealRepository dealRepository;

    private static final int MAX_BATCH = 200;

    /**
     * The permission alone says "may use this kind of record"; the record itself must also be one this user may see
     * (or edit). Without this, any id could be read or overwritten by a user who cannot open that record.
     */
    private void requireRecordAccess(EntityType type, UUID id, User user, boolean edit) {
        boolean admin = rbacService.isAdmin(user);
        boolean ok = switch (type) {
            case COMPANY -> companyRepository.findById(id)
                    .map(c -> admin || (edit ? recordAccessService.canEditCompany(user, c) : recordAccessService.canViewCompany(user, c)))
                    .orElseThrow(() -> ResourceNotFoundException.of("Company", "id", id));
            case CONTACT -> contactRepository.findById(id)
                    .map(c -> admin || (edit ? recordAccessService.canEditContact(user, c) : recordAccessService.canViewContact(user, c)))
                    .orElseThrow(() -> ResourceNotFoundException.of("Contact", "id", id));
            case DEAL -> dealRepository.findById(id)
                    .map(d -> admin || (edit ? recordAccessService.canEditDeal(user, d) : recordAccessService.canViewDeal(user, d)))
                    .orElseThrow(() -> ResourceNotFoundException.of("Deal", "id", id));
        };
        if (!ok) throw new ForbiddenException("You do not have access to this record.");
    }

    /** The ids of the requested records this user may view; the rest are left out. */
    private List<UUID> viewableIds(EntityType type, List<UUID> ids, User user) {
        boolean admin = rbacService.isAdmin(user);
        return switch (type) {
            case COMPANY -> companyRepository.findAllById(ids).stream()
                    .filter(c -> admin || recordAccessService.canViewCompany(user, c)).map(c -> c.getId()).toList();
            case CONTACT -> contactRepository.findAllById(ids).stream()
                    .filter(c -> admin || recordAccessService.canViewContact(user, c)).map(c -> c.getId()).toList();
            case DEAL -> dealRepository.findAllById(ids).stream()
                    .filter(d -> admin || recordAccessService.canViewDeal(user, d)).map(d -> d.getId()).toList();
        };
    }

    /**
     * POST /api/v1/properties/values/batch - the custom property values of many records in one call, so a list page
     * does not make one request per row. Records the caller may not view are left out of the result.
     */
    @PostMapping("/api/v1/properties/values/batch")
    public ResponseEntity<ApiResponse<Map<UUID, List<CustomPropertyValueResponse>>>> getValuesBatch(
            @RequestBody PropertyValuesBatchRequest req, @CurrentUser User user) {
        if (req == null || req.entityType() == null || req.ids() == null) {
            throw new IllegalArgumentException("entityType and ids are required.");
        }
        if (req.ids().size() > MAX_BATCH) {
            throw new IllegalArgumentException("At most " + MAX_BATCH + " records per request.");
        }
        rbacService.requirePermission(user, switch (req.entityType()) {
            case COMPANY -> "company.view";
            case CONTACT -> "contact.view";
            case DEAL -> "deal.view";
        });
        List<UUID> allowed = viewableIds(req.entityType(), req.ids().stream().distinct().toList(), user);
        return ResponseEntity.ok(ApiResponse.of(valueService.getValuesBatch(req.entityType(), allowed)));
    }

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
        requireRecordAccess(EntityType.COMPANY, id, user, false);
        return ResponseEntity.ok(ApiResponse.of(valueService.getValues(EntityType.COMPANY, id)));
    }

    @PatchMapping("/api/v1/companies/{id}/properties")
    public ResponseEntity<ApiResponse<List<CustomPropertyValueResponse>>> setCompanyProperties(
            @PathVariable UUID id,
            @RequestBody SetPropertyValuesRequest req,
            @CurrentUser User user) {
        rbacService.requirePermission(user, "company.edit");
        requireRecordAccess(EntityType.COMPANY, id, user, true);
        return ResponseEntity.ok(ApiResponse.of(saveAudited(EntityType.COMPANY, id, req, user)));
    }

    // ─── Contacts ─────────────────────────────────────────────────────────────

    @GetMapping("/api/v1/contacts/{id}/properties")
    public ResponseEntity<ApiResponse<List<CustomPropertyValueResponse>>> getContactProperties(
            @PathVariable UUID id, @CurrentUser User user) {
        rbacService.requirePermission(user, "contact.view");
        requireRecordAccess(EntityType.CONTACT, id, user, false);
        return ResponseEntity.ok(ApiResponse.of(valueService.getValues(EntityType.CONTACT, id)));
    }

    @PatchMapping("/api/v1/contacts/{id}/properties")
    public ResponseEntity<ApiResponse<List<CustomPropertyValueResponse>>> setContactProperties(
            @PathVariable UUID id,
            @RequestBody SetPropertyValuesRequest req,
            @CurrentUser User user) {
        rbacService.requirePermission(user, "contact.edit");
        requireRecordAccess(EntityType.CONTACT, id, user, true);
        return ResponseEntity.ok(ApiResponse.of(saveAudited(EntityType.CONTACT, id, req, user)));
    }

    // ─── Deals ────────────────────────────────────────────────────────────────

    @GetMapping("/api/v1/deals/{id}/properties")
    public ResponseEntity<ApiResponse<List<CustomPropertyValueResponse>>> getDealProperties(
            @PathVariable UUID id, @CurrentUser User user) {
        rbacService.requirePermission(user, "deal.view");
        requireRecordAccess(EntityType.DEAL, id, user, false);
        return ResponseEntity.ok(ApiResponse.of(valueService.getValues(EntityType.DEAL, id)));
    }

    @PatchMapping("/api/v1/deals/{id}/properties")
    public ResponseEntity<ApiResponse<List<CustomPropertyValueResponse>>> setDealProperties(
            @PathVariable UUID id,
            @RequestBody SetPropertyValuesRequest req,
            @CurrentUser User user) {
        rbacService.requirePermission(user, "deal.edit");
        requireRecordAccess(EntityType.DEAL, id, user, true);
        return ResponseEntity.ok(ApiResponse.of(saveAudited(EntityType.DEAL, id, req, user)));
    }
}

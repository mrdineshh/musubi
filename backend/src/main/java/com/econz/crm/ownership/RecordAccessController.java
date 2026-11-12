package com.econz.crm.ownership;

import com.econz.crm.auth.CurrentUser;
import com.econz.crm.common.response.ApiResponse;
import com.econz.crm.ownership.dto.*;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

/**
 * REST controller for CRM record primary ownership and reassignment.
 *
 * URL pattern: /api/v1/{objectType}/{id}/...
 * Supported objectType values: companies, contacts, deals, campaigns, contracts
 * (mapped to canonical types: COMPANY, CONTACT, DEAL, CAMPAIGN, CONTRACT in services)
 */
@RestController
@RequiredArgsConstructor
public class RecordAccessController {

    private final OwnershipService ownershipService;
    private final RbacService rbacService;

    // ─── Owner ────────────────────────────────────────────────────────────────

    @GetMapping("/api/v1/{objectType}/{id}/owner")
    public ResponseEntity<ApiResponse<OwnerSummary>> getOwner(
            @PathVariable String objectType,
            @PathVariable UUID id,
            @CurrentUser User actor) {
        rbacService.requirePermission(actor, resolveViewPermission(objectType));
        return ResponseEntity.ok(ApiResponse.of(ownershipService.getOwner(objectType, id)));
    }

    @PatchMapping("/api/v1/{objectType}/{id}/owner")
    public ResponseEntity<ApiResponse<OwnerSummary>> assignOwner(
            @PathVariable String objectType,
            @PathVariable UUID id,
            @RequestBody AssignOwnerRequest req,
            @CurrentUser User actor) {
        return ResponseEntity.ok(ApiResponse.of(ownershipService.assignOwner(objectType, id, req, actor)));
    }

    @GetMapping("/api/v1/{objectType}/{id}/ownership-history")
    public ResponseEntity<ApiResponse<List<RecordOwnerHistoryDto>>> getOwnershipHistory(
            @PathVariable String objectType,
            @PathVariable UUID id,
            @CurrentUser User actor) {
        rbacService.requirePermission(actor, resolveViewPermission(objectType));
        return ResponseEntity.ok(ApiResponse.of(ownershipService.getOwnershipHistory(objectType, id)));
    }

    @PostMapping("/api/v1/admin/ownership/bulk-reassign")
    public ResponseEntity<ApiResponse<BulkReassignResponse>> bulkReassign(
            @RequestBody BulkReassignRequest req,
            @CurrentUser User actor) {
        rbacService.requirePermission(actor, resolveAssignOwnerPermission(req.objectType()));
        return ResponseEntity.ok(ApiResponse.of(ownershipService.bulkReassign(req, actor)));
    }

    @PostMapping("/api/v1/admin/users/{userId}/ownership-transfer")
    public ResponseEntity<ApiResponse<BulkReassignResponse>> transferUserOwnership(
            @PathVariable UUID userId,
            @RequestBody OwnershipTransferRequest req,
            @CurrentUser User actor) {
        rbacService.requirePermission(actor, "user.deactivate");
        return ResponseEntity.ok(ApiResponse.of(ownershipService.transferUserOwnership(userId, req, actor)));
    }

    // ─── Permission name resolution ───────────────────────────────────────────

    private String resolveViewPermission(String objectType) {
        return switch (OwnershipService.validateObjectType(objectType)) {
            case "COMPANY" -> "company.view";
            case "CONTACT" -> "contact.view";
            case "DEAL"    -> "deal.view";
            case "CAMPAIGN" -> "campaign.view";
            case "CONTRACT" -> "contract.view";
            default -> throw new IllegalArgumentException("Unsupported object type: " + objectType);
        };
    }

    private String resolveAssignOwnerPermission(String objectType) {
        return switch (OwnershipService.validateObjectType(objectType)) {
            case "COMPANY" -> "company.assign_owner";
            case "CONTACT" -> "contact.assign_owner";
            case "DEAL"    -> "deal.assign_owner";
            case "CAMPAIGN" -> "campaign.manage"; // handing a campaign to someone else
            case "CONTRACT" -> "contract.manage"; // handing contracts on in bulk
            default -> throw new IllegalArgumentException("Unsupported object type: " + objectType);
        };
    }
}

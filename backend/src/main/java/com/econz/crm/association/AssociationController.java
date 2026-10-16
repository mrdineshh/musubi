package com.econz.crm.association;

import com.econz.crm.association.dto.AssociationResponse;
import com.econz.crm.association.dto.CreateAssociationRequest;
import com.econz.crm.auth.CurrentUser;
import com.econz.crm.common.response.ApiResponse;
import com.econz.crm.user.User;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/associations")
@RequiredArgsConstructor
public class AssociationController {

    private final AssociationService associationService;

    /**
     * GET /api/v1/associations/types
     * List all standard association types.
     */
    @GetMapping("/types")
    public ResponseEntity<ApiResponse<List<String>>> listTypes(@CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(associationService.listStandardTypes()));
    }

    /**
     * GET /api/v1/associations/{objectType}/{recordId}
     * Get all associations involving this record (either as from or to).
     */
    @GetMapping("/{objectType}/{recordId}")
    public ResponseEntity<ApiResponse<List<AssociationResponse>>> getAssociations(
            @PathVariable ObjectType objectType,
            @PathVariable UUID recordId,
            @CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(associationService.getAssociationsForRecord(objectType, recordId, user)));
    }

    /**
     * POST /api/v1/associations
     * Create a new association.
     */
    @PostMapping
    public ResponseEntity<ApiResponse<AssociationResponse>> createAssociation(
            @Valid @RequestBody CreateAssociationRequest req,
            @CurrentUser User user) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.of(associationService.create(req, user)));
    }

    /**
     * DELETE /api/v1/associations/{id}
     * Delete an existing association.
     */
    @DeleteMapping("/{id}")
    public ResponseEntity<ApiResponse<Void>> deleteAssociation(
            @PathVariable UUID id,
            @CurrentUser User user) {
        associationService.delete(id, user);
        return ResponseEntity.ok(ApiResponse.of(null));
    }
}

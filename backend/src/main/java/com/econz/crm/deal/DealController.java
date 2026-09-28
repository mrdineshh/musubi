package com.econz.crm.deal;

import com.econz.crm.auth.CurrentUser;
import com.econz.crm.common.pagination.PageableUtils;
import com.econz.crm.common.response.ApiResponse;
import com.econz.crm.common.response.PagedApiResponse;
import com.econz.crm.company.dto.CompanyResponse;
import com.econz.crm.contact.dto.ContactResponse;
import com.econz.crm.deal.dto.DealCreateRequest;
import com.econz.crm.deal.dto.DealResponse;
import com.econz.crm.deal.dto.DealUpdateRequest;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Pageable;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/deals")
@RequiredArgsConstructor
public class DealController {

    private final DealService dealService;
    private final DealExportService exportService;
    private final RbacService rbacService;
    private final com.econz.crm.access.RecordAccessService recordAccessService;

    // ─── GET /api/v1/deals ────────────────────────────────────────────────────
    @GetMapping
    public ResponseEntity<PagedApiResponse<DealResponse>> list(
            @CurrentUser User user,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "25") int size,
            @RequestParam(required = false) String search,
            @RequestParam(required = false) String sort,
            @RequestParam(defaultValue = "desc") String direction,
            @RequestParam(required = false) UUID companyId,
            @RequestParam(required = false) UUID contactId,
            @RequestParam(required = false) String pipeline,
            @RequestParam(required = false) String dealStage,
            @RequestParam(required = false) String dealType,
            @RequestParam(required = false) UUID ownerId,
            @RequestParam(required = false) String teamId,
            @RequestParam(required = false) UUID viewId) {

        rbacService.requirePermission(user, "deal.view");
        Pageable pageable = PageableUtils.build(page, size, sort, direction);
        return ResponseEntity.ok(PagedApiResponse.of(
            dealService.getAll(search, companyId, contactId, pipeline, dealStage, dealType, ownerId, teamId, viewId, user, pageable)
        ));
    }

    // ─── POST /api/v1/deals/export/google-sheets ─────────────────────────────
    @PostMapping("/export/google-sheets")
    public ResponseEntity<ApiResponse<String>> exportToGoogleSheets(
            @CurrentUser User user,
            @RequestHeader("Google-Access-Token") String googleToken,
            @RequestParam(required = false) String search,
            @RequestParam(required = false) String sort,
            @RequestParam(defaultValue = "desc") String direction,
            @RequestParam(required = false) UUID companyId,
            @RequestParam(required = false) UUID contactId,
            @RequestParam(required = false) String pipeline,
            @RequestParam(required = false) String dealStage,
            @RequestParam(required = false) String dealType,
            @RequestParam(required = false) UUID ownerId,
            @RequestParam(required = false) String teamId,
            @RequestParam(required = false) UUID viewId) {

        rbacService.requirePermission(user, "deal.export");
        String url = exportService.exportToGoogleSheets(
            search, sort, direction, companyId, contactId, pipeline, dealStage, dealType, ownerId, teamId, viewId, googleToken, user
        );
        return ResponseEntity.ok(ApiResponse.of(url));
    }

    // ─── GET /api/v1/deals/{id} ───────────────────────────────────────────────
    @GetMapping("/{id}")
    public ResponseEntity<ApiResponse<DealResponse>> getOne(
            @PathVariable UUID id, @CurrentUser User user) {
        rbacService.requirePermission(user, "deal.view");
        return ResponseEntity.ok(ApiResponse.of(dealService.getById(id, user)));
    }

    // ─── POST /api/v1/deals ───────────────────────────────────────────────────
    @PostMapping
    public ResponseEntity<ApiResponse<DealResponse>> create(
            @RequestBody @Valid DealCreateRequest req,
            @CurrentUser User user) {
        rbacService.requirePermission(user, "deal.create");
        return ResponseEntity.status(201).body(ApiResponse.of(dealService.create(req, user)));
    }

    // ─── PATCH /api/v1/deals/{id} ─────────────────────────────────────────────
    @PatchMapping("/{id}")
    public ResponseEntity<ApiResponse<DealResponse>> update(
            @PathVariable UUID id,
            @RequestBody @Valid DealUpdateRequest req,
            @CurrentUser User user) {
        rbacService.requirePermission(user, "deal.edit");
        return ResponseEntity.ok(ApiResponse.of(dealService.update(id, req, user)));
    }

    // ─── DELETE /api/v1/deals/{id} ────────────────────────────────────────────
    @DeleteMapping("/{id}")
    public ResponseEntity<ApiResponse<Void>> delete(@PathVariable UUID id, @CurrentUser User user) {
        rbacService.requirePermission(user, "deal.delete");
        dealService.delete(id, user);
        return ResponseEntity.ok(ApiResponse.of(null));
    }

    // ─── GET /api/v1/deals/{id}/company ───────────────────────────────────────
    @GetMapping("/{id}/company")
    public ResponseEntity<ApiResponse<CompanyResponse>> getCompany(
            @PathVariable UUID id, @CurrentUser User user) {
        rbacService.requirePermission(user, "deal.view");
        Deal deal = dealService.findOrThrow(id);
        if (deal.getCompany() == null) {
            return ResponseEntity.ok(ApiResponse.of(null));
        }
        CompanyResponse company = CompanyResponse.from(deal.getCompany(), user, recordAccessService, rbacService);
        return ResponseEntity.ok(ApiResponse.of(company));
    }

    // ─── GET /api/v1/deals/{id}/contacts ──────────────────────────────────────
    @GetMapping("/{id}/contacts")
    public ResponseEntity<ApiResponse<List<ContactResponse>>> getContacts(
            @PathVariable UUID id, @CurrentUser User user) {
        rbacService.requirePermission(user, "deal.view");
        Deal deal = dealService.findOrThrow(id);
        List<ContactResponse> contacts = deal.getDealContacts().stream()
                .map(dc -> ContactResponse.from(dc.getContact(), user, recordAccessService, rbacService))
                .toList();
        return ResponseEntity.ok(ApiResponse.of(contacts));
    }
}

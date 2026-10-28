package com.econz.crm.contact;

import com.econz.crm.auth.CurrentUser;
import com.econz.crm.common.pagination.PageableUtils;
import com.econz.crm.common.response.ApiResponse;
import com.econz.crm.common.response.PagedApiResponse;
import com.econz.crm.company.dto.CompanyResponse;
import com.econz.crm.contact.dto.ContactCreateRequest;
import com.econz.crm.contact.dto.ContactResponse;
import com.econz.crm.contact.dto.ContactUpdateRequest;
import com.econz.crm.deal.DealService;
import com.econz.crm.deal.dto.DealResponse;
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
@RequestMapping("/api/v1/contacts")
@RequiredArgsConstructor
public class ContactController {

    private final ContactService contactService;
    private final ContactExportService exportService;
    private final DealService dealService;
    private final RbacService rbacService;
    private final com.econz.crm.access.RecordAccessService recordAccessService;

    // ─── GET /api/v1/contacts ────────────────────────────────────────────────
    @GetMapping
    public ResponseEntity<PagedApiResponse<ContactResponse>> list(
            @CurrentUser User user,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "25") int size,
            @RequestParam(required = false) String search,
            @RequestParam(required = false) String sort,
            @RequestParam(defaultValue = "desc") String direction,
            @RequestParam(required = false) UUID companyId,
            @RequestParam(required = false) String lifecycleStage,
            @RequestParam(required = false) String leadStatus,
            @RequestParam(required = false) String ownerId,
            @RequestParam(required = false) String teamId,
            @RequestParam(required = false) UUID viewId) {

        rbacService.requirePermission(user, "contact.view");
        Pageable pageable = PageableUtils.build(page, size, sort, direction);
        return ResponseEntity.ok(
            PagedApiResponse.of(contactService.getAll(search, companyId, lifecycleStage, leadStatus, ownerId, teamId, viewId, user, pageable))
        );
    }

    // ─── POST /api/v1/contacts/export/google-sheets ──────────────────────────
    @PostMapping("/export/google-sheets")
    public ResponseEntity<ApiResponse<String>> exportToGoogleSheets(
            @CurrentUser User user,
            @RequestHeader("Google-Access-Token") String googleToken,
            @RequestParam(required = false) String search,
            @RequestParam(required = false) String sort,
            @RequestParam(defaultValue = "desc") String direction,
            @RequestParam(required = false) UUID companyId,
            @RequestParam(required = false) String lifecycleStage,
            @RequestParam(required = false) String leadStatus,
            @RequestParam(required = false) String ownerId,
            @RequestParam(required = false) String teamId,
            @RequestParam(required = false) UUID viewId) {

        rbacService.requirePermission(user, "contact.export");
        String url = exportService.exportToGoogleSheets(
            search, sort, direction, companyId, lifecycleStage, leadStatus, ownerId, teamId, viewId, googleToken, user
        );
        return ResponseEntity.ok(ApiResponse.of(url));
    }

    // ─── GET /api/v1/contacts/{id} ────────────────────────────────────────────
    @GetMapping("/{id}")
    public ResponseEntity<ApiResponse<ContactResponse>> getOne(
            @PathVariable UUID id, @CurrentUser User user) {
        rbacService.requirePermission(user, "contact.view");
        return ResponseEntity.ok(ApiResponse.of(contactService.getById(id, user)));
    }

    // ─── POST /api/v1/contacts ────────────────────────────────────────────────
    @PostMapping
    public ResponseEntity<ApiResponse<ContactResponse>> create(
            @RequestBody @Valid ContactCreateRequest req,
            @CurrentUser User user) {
        rbacService.requirePermission(user, "contact.create");
        return ResponseEntity.status(201).body(ApiResponse.of(contactService.create(req, user)));
    }

    // ─── PATCH /api/v1/contacts/{id} ──────────────────────────────────────────
    @PatchMapping("/{id}")
    public ResponseEntity<ApiResponse<ContactResponse>> update(
            @PathVariable UUID id,
            @RequestBody @Valid ContactUpdateRequest req,
            @CurrentUser User user) {
        rbacService.requirePermission(user, "contact.edit");
        return ResponseEntity.ok(ApiResponse.of(contactService.update(id, req, user)));
    }

    // ─── DELETE /api/v1/contacts/{id} ─────────────────────────────────────────
    @DeleteMapping("/{id}")
    public ResponseEntity<ApiResponse<Void>> delete(@PathVariable UUID id, @CurrentUser User user) {
        rbacService.requirePermission(user, "contact.delete");
        contactService.delete(id, user);
        return ResponseEntity.ok(ApiResponse.of(null));
    }

    // ─── GET /api/v1/contacts/{id}/campaign-impact ────────────────────────────
    /** The campaigns that deleting this contact would remove them from, so the screen can warn first. */
    @GetMapping("/{id}/campaign-impact")
    public ResponseEntity<ApiResponse<ContactService.CampaignImpact>> campaignImpact(
            @PathVariable UUID id, @CurrentUser User user) {
        rbacService.requirePermission(user, "contact.delete");
        return ResponseEntity.ok(ApiResponse.of(contactService.campaignImpact(id, user)));
    }

    // ─── GET /api/v1/contacts/{id}/company ────────────────────────────────────
    @GetMapping("/{id}/company")
    public ResponseEntity<ApiResponse<CompanyResponse>> getCompany(
            @PathVariable UUID id, @CurrentUser User user) {
        rbacService.requirePermission(user, "contact.view");
        Contact contact = contactService.findOrThrow(id);
        if (contact.getCompany() == null) {
            return ResponseEntity.ok(ApiResponse.of(null));
        }
        CompanyResponse companyResponse = CompanyResponse.from(contact.getCompany(), user, recordAccessService, rbacService);
        return ResponseEntity.ok(ApiResponse.of(companyResponse));
    }

    // ─── GET /api/v1/contacts/{id}/deals ─────────────────────────────────────
    @GetMapping("/{id}/deals")
    public ResponseEntity<ApiResponse<List<DealResponse>>> getDeals(
            @PathVariable UUID id, @CurrentUser User user) {
        rbacService.requirePermission(user, "deal.view");
        return ResponseEntity.ok(ApiResponse.of(dealService.getByContactId(id, user)));
    }
}

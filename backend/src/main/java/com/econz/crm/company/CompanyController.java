package com.econz.crm.company;

import com.econz.crm.auth.CurrentUser;
import com.econz.crm.common.pagination.PageableUtils;
import com.econz.crm.common.response.ApiResponse;
import com.econz.crm.common.response.PagedApiResponse;
import com.econz.crm.company.dto.CompanyCreateRequest;
import com.econz.crm.company.dto.CompanyResponse;
import com.econz.crm.company.dto.CompanyUpdateRequest;
import com.econz.crm.contact.ContactService;
import com.econz.crm.contact.dto.ContactResponse;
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
@RequestMapping("/api/v1/companies")
@RequiredArgsConstructor
public class CompanyController {

    private final CompanyService companyService;
    private final CompanyExportService exportService;
    private final ContactService contactService;
    private final DealService dealService;
    private final RbacService rbacService;

    // ─── GET /api/v1/companies ────────────────────────────────────────────────
    @GetMapping
    public ResponseEntity<PagedApiResponse<CompanyResponse>> list(
            @CurrentUser User user,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "25") int size,
            @RequestParam(required = false) String search,
            @RequestParam(required = false) String sort,
            @RequestParam(defaultValue = "desc") String direction,
            @RequestParam(required = false) String industry,
            @RequestParam(required = false) String companyType,
            @RequestParam(required = false) String lifecycleStage,
            @RequestParam(required = false) String ownerId,
            @RequestParam(required = false) String teamId,
            @RequestParam(required = false) UUID viewId) {

        rbacService.requirePermission(user, "company.view");
        Pageable pageable = PageableUtils.build(page, size, sort, direction);
        return ResponseEntity.ok(
            PagedApiResponse.of(companyService.getAll(search, industry, companyType, lifecycleStage, ownerId, teamId, viewId, user, pageable))
        );
    }

    // ─── POST /api/v1/companies/export/google-sheets ─────────────────────────
    @PostMapping("/export/google-sheets")
    public ResponseEntity<ApiResponse<String>> exportToGoogleSheets(
            @CurrentUser User user,
            @RequestHeader("Google-Access-Token") String googleToken,
            @RequestParam(required = false) String search,
            @RequestParam(required = false) String sort,
            @RequestParam(defaultValue = "desc") String direction,
            @RequestParam(required = false) String industry,
            @RequestParam(required = false) String companyType,
            @RequestParam(required = false) String lifecycleStage,
            @RequestParam(required = false) String ownerId,
            @RequestParam(required = false) String teamId,
            @RequestParam(required = false) UUID viewId) {

        rbacService.requirePermission(user, "company.export");
        String url = exportService.exportToGoogleSheets(
            search, sort, direction, industry, companyType, lifecycleStage, ownerId, teamId, viewId, googleToken, user
        );
        return ResponseEntity.ok(ApiResponse.of(url));
    }

    // ─── GET /api/v1/companies/{id} ───────────────────────────────────────────
    @GetMapping("/{id}")
    public ResponseEntity<ApiResponse<CompanyResponse>> getOne(
            @PathVariable UUID id, @CurrentUser User user) {
        rbacService.requirePermission(user, "company.view");
        return ResponseEntity.ok(ApiResponse.of(companyService.getById(id, user)));
    }

    // ─── POST /api/v1/companies ───────────────────────────────────────────────
    @PostMapping
    public ResponseEntity<ApiResponse<CompanyResponse>> create(
            @RequestBody @Valid CompanyCreateRequest req,
            @CurrentUser User user) {
        rbacService.requirePermission(user, "company.create");
        return ResponseEntity.status(201).body(ApiResponse.of(companyService.create(req, user)));
    }

    // ─── PATCH /api/v1/companies/{id} ─────────────────────────────────────────
    @PatchMapping("/{id}")
    public ResponseEntity<ApiResponse<CompanyResponse>> update(
            @PathVariable UUID id,
            @RequestBody @Valid CompanyUpdateRequest req,
            @CurrentUser User user) {
        rbacService.requirePermission(user, "company.edit");
        return ResponseEntity.ok(ApiResponse.of(companyService.update(id, req, user)));
    }

    // ─── DELETE /api/v1/companies/{id} ────────────────────────────────────────
    @DeleteMapping("/{id}")
    public ResponseEntity<ApiResponse<Void>> delete(@PathVariable UUID id, @CurrentUser User user) {
        rbacService.requirePermission(user, "company.delete");
        companyService.delete(id, user);
        return ResponseEntity.ok(ApiResponse.of(null));
    }

    // ─── GET /api/v1/companies/{id}/contacts ──────────────────────────────────
    @GetMapping("/{id}/contacts")
    public ResponseEntity<ApiResponse<List<ContactResponse>>> getContacts(
            @PathVariable UUID id, @CurrentUser User user) {
        rbacService.requirePermission(user, "contact.view");
        return ResponseEntity.ok(ApiResponse.of(contactService.getByCompanyId(id, user)));
    }

    // ─── GET /api/v1/companies/{id}/deals ─────────────────────────────────────
    @GetMapping("/{id}/deals")
    public ResponseEntity<ApiResponse<List<DealResponse>>> getDeals(
            @PathVariable UUID id, @CurrentUser User user) {
        rbacService.requirePermission(user, "deal.view");
        return ResponseEntity.ok(ApiResponse.of(dealService.getByCompanyId(id, user)));
    }

    // ─── GET /api/v1/companies/by-domain?domain=acme.com ──────────────────────
    /**
     * Used by the Chrome extension to match an attendee's email domain to a CRM Company.
     * Returns the matching Company (if any) — used for domain-based suggestion only.
     * The user must still explicitly confirm the selection; the extension never auto-assigns.
     */
    @GetMapping("/by-domain")
    public ResponseEntity<ApiResponse<java.util.Map<String, Object>>> getByDomain(
            @RequestParam String domain,
            @CurrentUser User user) {
        rbacService.requirePermission(user, "company.view");
        String normalizedDomain = domain.trim().toLowerCase().replaceAll("^www\\.", "");
        return companyService.findByDomain(normalizedDomain, user)
                .map(c -> {
                    java.util.Map<String, Object> result = new java.util.LinkedHashMap<>();
                    result.put("id", c.getId());
                    result.put("companyName", c.getCompanyName());
                    result.put("domain", c.getDomain());
                    return ResponseEntity.ok(ApiResponse.of(result));
                })
                .orElseGet(() -> ResponseEntity.ok(ApiResponse.of(null)));
    }
}

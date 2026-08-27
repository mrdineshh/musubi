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
import com.econz.crm.user.User;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Pageable;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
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
            @RequestParam(required = false) String lifecycleStage) {

        Pageable pageable = PageableUtils.build(page, size, sort, direction);
        return ResponseEntity.ok(
            PagedApiResponse.of(companyService.getAll(search, industry, companyType, lifecycleStage, pageable))
        );
    }

    // ─── GET /api/v1/companies/export ─────────────────────────────────────────
    // NOTE: must be declared before /{id} so Spring resolves "export" as a
    // literal path, not a UUID path variable.
    @GetMapping("/export")
    public ResponseEntity<byte[]> export(
            @CurrentUser User user,
            @RequestParam(required = false) String search,
            @RequestParam(required = false) String industry,
            @RequestParam(required = false) String companyType,
            @RequestParam(required = false) String lifecycleStage) {

        byte[] content = exportService.export(search, industry, companyType, lifecycleStage);
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"companies.xlsx\"")
                .contentType(MediaType.parseMediaType(
                    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"))
                .body(content);
    }

    // ─── GET /api/v1/companies/{id} ───────────────────────────────────────────
    @GetMapping("/{id}")
    public ResponseEntity<ApiResponse<CompanyResponse>> getOne(
            @PathVariable UUID id, @CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(companyService.getById(id)));
    }

    // ─── POST /api/v1/companies ───────────────────────────────────────────────
    @PostMapping
    public ResponseEntity<ApiResponse<CompanyResponse>> create(
            @RequestBody @Valid CompanyCreateRequest req,
            @CurrentUser User user) {
        return ResponseEntity.status(201).body(ApiResponse.of(companyService.create(req, user)));
    }

    // ─── PATCH /api/v1/companies/{id} ─────────────────────────────────────────
    @PatchMapping("/{id}")
    public ResponseEntity<ApiResponse<CompanyResponse>> update(
            @PathVariable UUID id,
            @RequestBody @Valid CompanyUpdateRequest req,
            @CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(companyService.update(id, req, user)));
    }

    // ─── DELETE /api/v1/companies/{id} ────────────────────────────────────────
    @DeleteMapping("/{id}")
    public ResponseEntity<ApiResponse<Void>> delete(@PathVariable UUID id, @CurrentUser User user) {
        companyService.delete(id);
        return ResponseEntity.ok(ApiResponse.of(null));
    }

    // ─── GET /api/v1/companies/{id}/contacts ──────────────────────────────────
    @GetMapping("/{id}/contacts")
    public ResponseEntity<ApiResponse<List<ContactResponse>>> getContacts(
            @PathVariable UUID id, @CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(contactService.getByCompanyId(id)));
    }

    // ─── GET /api/v1/companies/{id}/deals ─────────────────────────────────────
    @GetMapping("/{id}/deals")
    public ResponseEntity<ApiResponse<List<DealResponse>>> getDeals(
            @PathVariable UUID id, @CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(dealService.getByCompanyId(id)));
    }
}

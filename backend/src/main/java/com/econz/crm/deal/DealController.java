package com.econz.crm.deal;

import com.econz.crm.auth.CurrentUser;
import com.econz.crm.common.pagination.PageableUtils;
import com.econz.crm.common.response.ApiResponse;
import com.econz.crm.common.response.PagedApiResponse;
import com.econz.crm.company.CompanyService;
import com.econz.crm.company.dto.CompanyResponse;
import com.econz.crm.contact.ContactService;
import com.econz.crm.contact.dto.ContactResponse;
import com.econz.crm.deal.dto.DealCreateRequest;
import com.econz.crm.deal.dto.DealResponse;
import com.econz.crm.deal.dto.DealUpdateRequest;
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
@RequestMapping("/api/v1/deals")
@RequiredArgsConstructor
public class DealController {

    private final DealService dealService;
    private final DealExportService exportService;
    private final CompanyService companyService;
    private final ContactService contactService;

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
            @RequestParam(required = false) UUID ownerId) {

        Pageable pageable = PageableUtils.build(page, size, sort, direction);
        return ResponseEntity.ok(PagedApiResponse.of(
            dealService.getAll(search, companyId, contactId, pipeline, dealStage, dealType, ownerId, pageable)
        ));
    }

    // ─── GET /api/v1/deals/export ─────────────────────────────────────────────
    @GetMapping("/export")
    public ResponseEntity<byte[]> export(
            @CurrentUser User user,
            @RequestParam(required = false) String search,
            @RequestParam(required = false) UUID companyId,
            @RequestParam(required = false) UUID contactId,
            @RequestParam(required = false) String pipeline,
            @RequestParam(required = false) String dealStage,
            @RequestParam(required = false) String dealType,
            @RequestParam(required = false) UUID ownerId) {

        byte[] content = exportService.export(search, companyId, contactId, pipeline, dealStage, dealType, ownerId);
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"deals.xlsx\"")
                .contentType(MediaType.parseMediaType(
                    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"))
                .body(content);
    }

    // ─── GET /api/v1/deals/{id} ───────────────────────────────────────────────
    @GetMapping("/{id}")
    public ResponseEntity<ApiResponse<DealResponse>> getOne(
            @PathVariable UUID id, @CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(dealService.getById(id)));
    }

    // ─── POST /api/v1/deals ───────────────────────────────────────────────────
    @PostMapping
    public ResponseEntity<ApiResponse<DealResponse>> create(
            @RequestBody @Valid DealCreateRequest req,
            @CurrentUser User user) {
        return ResponseEntity.status(201).body(ApiResponse.of(dealService.create(req, user)));
    }

    // ─── PATCH /api/v1/deals/{id} ─────────────────────────────────────────────
    @PatchMapping("/{id}")
    public ResponseEntity<ApiResponse<DealResponse>> update(
            @PathVariable UUID id,
            @RequestBody @Valid DealUpdateRequest req,
            @CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(dealService.update(id, req, user)));
    }

    // ─── DELETE /api/v1/deals/{id} ────────────────────────────────────────────
    @DeleteMapping("/{id}")
    public ResponseEntity<ApiResponse<Void>> delete(@PathVariable UUID id, @CurrentUser User user) {
        dealService.delete(id);
        return ResponseEntity.ok(ApiResponse.of(null));
    }

    // ─── GET /api/v1/deals/{id}/company ───────────────────────────────────────
    @GetMapping("/{id}/company")
    public ResponseEntity<ApiResponse<CompanyResponse>> getCompany(
            @PathVariable UUID id, @CurrentUser User user) {
        Deal deal = dealService.findOrThrow(id);
        CompanyResponse company = companyService.getById(deal.getCompany().getId());
        return ResponseEntity.ok(ApiResponse.of(company));
    }

    // ─── GET /api/v1/deals/{id}/contacts ──────────────────────────────────────
    @GetMapping("/{id}/contacts")
    public ResponseEntity<ApiResponse<List<ContactResponse>>> getContacts(
            @PathVariable UUID id, @CurrentUser User user) {
        Deal deal = dealService.findOrThrow(id);
        List<ContactResponse> contacts = deal.getDealContacts().stream()
                .map(dc -> contactService.getById(dc.getContact().getId()))
                .toList();
        return ResponseEntity.ok(ApiResponse.of(contacts));
    }
}

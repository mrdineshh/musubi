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
@RequestMapping("/api/v1/contacts")
@RequiredArgsConstructor
public class ContactController {

    private final ContactService contactService;
    private final ContactExportService exportService;
    private final DealService dealService;
    private final com.econz.crm.company.CompanyService companyService;

    // ─── GET /api/v1/contacts ─────────────────────────────────────────────────
    @GetMapping
    public ResponseEntity<PagedApiResponse<ContactResponse>> list(
            @CurrentUser User user,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "25") int size,
            @RequestParam(required = false) String search,
            @RequestParam(required = false) String sort,
            @RequestParam(defaultValue = "desc") String direction,
            @RequestParam(required = false) UUID companyId,
            @RequestParam(required = false) String lifecycleStage) {

        Pageable pageable = PageableUtils.build(page, size, sort, direction);
        return ResponseEntity.ok(
            PagedApiResponse.of(contactService.getAll(search, companyId, lifecycleStage, pageable))
        );
    }

    // ─── GET /api/v1/contacts/export ──────────────────────────────────────────
    @GetMapping("/export")
    public ResponseEntity<byte[]> export(
            @CurrentUser User user,
            @RequestParam(required = false) String search,
            @RequestParam(required = false) UUID companyId,
            @RequestParam(required = false) String lifecycleStage) {

        byte[] content = exportService.export(search, companyId, lifecycleStage);
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"contacts.xlsx\"")
                .contentType(MediaType.parseMediaType(
                    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"))
                .body(content);
    }

    // ─── GET /api/v1/contacts/{id} ────────────────────────────────────────────
    @GetMapping("/{id}")
    public ResponseEntity<ApiResponse<ContactResponse>> getOne(
            @PathVariable UUID id, @CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(contactService.getById(id)));
    }

    // ─── POST /api/v1/contacts ────────────────────────────────────────────────
    @PostMapping
    public ResponseEntity<ApiResponse<ContactResponse>> create(
            @RequestBody @Valid ContactCreateRequest req,
            @CurrentUser User user) {
        return ResponseEntity.status(201).body(ApiResponse.of(contactService.create(req, user)));
    }

    // ─── PATCH /api/v1/contacts/{id} ──────────────────────────────────────────
    @PatchMapping("/{id}")
    public ResponseEntity<ApiResponse<ContactResponse>> update(
            @PathVariable UUID id,
            @RequestBody @Valid ContactUpdateRequest req,
            @CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(contactService.update(id, req, user)));
    }

    // ─── DELETE /api/v1/contacts/{id} ─────────────────────────────────────────
    @DeleteMapping("/{id}")
    public ResponseEntity<ApiResponse<Void>> delete(@PathVariable UUID id, @CurrentUser User user) {
        contactService.delete(id);
        return ResponseEntity.ok(ApiResponse.of(null));
    }

    // ─── GET /api/v1/contacts/{id}/company ────────────────────────────────────
    @GetMapping("/{id}/company")
    public ResponseEntity<ApiResponse<CompanyResponse>> getCompany(
            @PathVariable UUID id, @CurrentUser User user) {
        Contact contact = contactService.findOrThrow(id);
        CompanyResponse companyResponse = companyService.getById(contact.getCompany().getId());
        return ResponseEntity.ok(ApiResponse.of(companyResponse));
    }

    // ─── GET /api/v1/contacts/{id}/deals ─────────────────────────────────────
    @GetMapping("/{id}/deals")
    public ResponseEntity<ApiResponse<List<DealResponse>>> getDeals(
            @PathVariable UUID id, @CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(dealService.getByContactId(id)));
    }
}

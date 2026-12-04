package com.econz.crm.contract;

import com.econz.crm.auth.CurrentUser;
import com.econz.crm.common.pagination.PageableUtils;
import com.econz.crm.common.response.ApiResponse;
import com.econz.crm.common.response.PagedApiResponse;
import com.econz.crm.contract.dto.ContractDtos.*;
import com.econz.crm.user.User;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Pageable;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

/**
 * Contracts API. Permissions and record visibility are checked in {@link ContractService}.
 *
 * <ul>
 *   <li>GET / (list), GET /overview, GET /by-company/{companyId}, GET /by-deal/{dealId}, GET /by-contact/{contactId}, GET /catalog</li>
 *   <li>GET|PUT|DELETE /{id}, POST /</li>
 *   <li>POST /{id}/submit, /approve, /reject, /reopen, /cancel</li>
 *   <li>GET /dashboard; GET /fx-rates; PUT /fx-rates/{currency}; POST /fx-rates/{currency}/auto, /fx-rates/refresh</li>
 *   <li>POST /{id}/sign (Econz), /send, /remind, /own-tool, /signed-copy, /customer-declined, /documents; GET /{id}/documents/{documentId}/download, GET /documents</li>
 *   <li>PUT /catalog/deal-types/{code}; POST|PUT /catalog/categories, /catalog/families, /catalog/skus</li>
 * </ul>
 */
@RestController
@RequestMapping("/api/v1/contracts")
@RequiredArgsConstructor
public class ContractController {

    private final ContractService service;
    private final ContractCatalogService catalog;
    private final ContractSigningService signing;
    private final ContractDocumentService documentService;
    private final ContractDashboardService dashboard;
    private final ContractFxService fx;
    private final DealDraftCreator dealDrafts;

    @GetMapping
    public ResponseEntity<PagedApiResponse<ContractSummary>> list(
            @CurrentUser User user,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "25") int size,
            @RequestParam(required = false) String search,
            @RequestParam(required = false) String sort,
            @RequestParam(defaultValue = "desc") String direction,
            @RequestParam(required = false) ContractKind kind,
            @RequestParam(required = false) ContractStatus status,
            @RequestParam(required = false) ContractRegion region,
            @RequestParam(required = false) UUID companyId,
            @RequestParam(required = false) UUID ownerId,
            @RequestParam(defaultValue = "false") boolean open,
            @RequestParam(defaultValue = "false") boolean autoCreated) {
        Pageable pageable = PageableUtils.build(page, size, sort, direction);
        return ResponseEntity.ok(PagedApiResponse.of(
                service.list(search, kind, status, region, companyId, ownerId, open, autoCreated, pageable, user)));
    }

    @GetMapping("/overview")
    public ResponseEntity<ApiResponse<Overview>> overview(@CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(service.overview(user)));
    }

    @GetMapping("/dashboard")
    public ResponseEntity<ApiResponse<Dashboard>> dashboard(@RequestParam(required = false) ContractRegion region, @CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(dashboard.dashboard(region, user)));
    }

    @GetMapping("/fx-rates")
    public ResponseEntity<ApiResponse<List<FxRateView>>> fxRates(@CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(fx.list(user)));
    }

    @PutMapping("/fx-rates/{currency}")
    public ResponseEntity<ApiResponse<FxRateView>> setFxRate(@PathVariable ContractCurrency currency,
                                                             @RequestBody @Valid FxRateRequest req, @CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(fx.setManual(currency, req.rateToInr(), user)));
    }

    @PostMapping("/fx-rates/{currency}/auto")
    public ResponseEntity<ApiResponse<List<FxRateView>>> fxRateAutomatic(@PathVariable ContractCurrency currency, @CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(fx.useAutomatic(currency, user)));
    }

    @PostMapping("/fx-rates/refresh")
    public ResponseEntity<ApiResponse<List<FxRateView>>> refreshFxRates(@CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(fx.refreshNow(user)));
    }

    @GetMapping("/by-company/{companyId}")
    public ResponseEntity<ApiResponse<List<ContractSummary>>> byCompany(@PathVariable UUID companyId, @CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(service.forCompany(companyId, user)));
    }

    @GetMapping("/by-deal/{dealId}")
    public ResponseEntity<ApiResponse<List<ContractSummary>>> byDeal(@PathVariable UUID dealId, @CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(service.forDeal(dealId, user)));
    }

    @GetMapping("/by-contact/{contactId}")
    public ResponseEntity<ApiResponse<List<ContractSummary>>> byContact(@PathVariable UUID contactId, @CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(service.forContact(contactId, user)));
    }

    /** The customer will not renew one product of a completed order. */
    @PostMapping("/{id}/lines/{lineId}/stop-renewal")
    public ResponseEntity<ApiResponse<ContractView>> stopRenewal(@PathVariable UUID id, @PathVariable UUID lineId, @CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(service.stopRenewal(id, lineId, user)));
    }

    /** The "Create contract" button on a deal that has no contract: a draft made from the deal. */
    @PostMapping("/from-deal/{dealId}")
    public ResponseEntity<ApiResponse<ContractView>> fromDeal(@PathVariable UUID dealId, @CurrentUser User user) {
        Contract draft = dealDrafts.createNow(dealId, user);
        return ResponseEntity.status(201).body(ApiResponse.of(service.get(draft.getId(), user)));
    }

    @GetMapping("/awaiting-manager")
    public ResponseEntity<ApiResponse<List<ContractSummary>>> awaitingManager(@CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(service.awaitingManager(user)));
    }

    @GetMapping("/{id}")
    public ResponseEntity<ApiResponse<ContractView>> get(@PathVariable UUID id, @CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(service.get(id, user)));
    }

    @PostMapping
    public ResponseEntity<ApiResponse<ContractView>> create(@RequestBody @Valid ContractRequest req, @CurrentUser User user) {
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.of(service.create(req, user)));
    }

    @PutMapping("/{id}")
    public ResponseEntity<ApiResponse<ContractView>> update(@PathVariable UUID id, @RequestBody @Valid ContractRequest req,
                                                            @CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(service.update(id, req, user)));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(@PathVariable UUID id, @CurrentUser User user) {
        service.delete(id, user);
        return ResponseEntity.noContent().build();
    }

    // ─── Workflow ──────────────────────────────────────────────────────────────

    @PostMapping("/{id}/submit")
    public ResponseEntity<ApiResponse<ContractView>> submit(@PathVariable UUID id, @CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(service.submit(id, user)));
    }

    @PostMapping("/{id}/approve")
    public ResponseEntity<ApiResponse<ContractView>> approve(@PathVariable UUID id, @CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(service.approve(id, user)));
    }

    @PostMapping("/{id}/reject")
    public ResponseEntity<ApiResponse<ContractView>> reject(@PathVariable UUID id, @RequestBody @Valid RejectRequest req,
                                                            @CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(service.reject(id, req.reason(), user)));
    }

    // ─── Signing, sending and documents ────────────────────────────────────────

    /** The Head of RevOps signs for Econz. */
    @PostMapping("/{id}/sign")
    public ResponseEntity<ApiResponse<ContractView>> sign(@PathVariable UUID id, @RequestBody @Valid SignatureRequest req,
                                                          @CurrentUser User user, HttpServletRequest http) {
        return ResponseEntity.ok(ApiResponse.of(signing.signInternal(id, req, user, clientIp(http), http.getHeader("User-Agent"))));
    }

    /** Sends the signed-by-Econz contract to the customer for signature. */
    @PostMapping("/{id}/send")
    public ResponseEntity<ApiResponse<ContractView>> send(@PathVariable UUID id, @CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(signing.send(id, user)));
    }

    /** The customer will sign in their own tool: switches the contract and (optionally) emails them the clean document. */
    @PostMapping("/{id}/own-tool")
    public ResponseEntity<ApiResponse<ContractView>> ownTool(@PathVariable UUID id, @RequestBody @Valid OwnToolRequest req,
                                                             @CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(signing.switchToOwnTool(id, req.emailCustomer(), user)));
    }

    /** The customer's signed copy (PDF). Completes the contract. */
    @PostMapping(value = "/{id}/signed-copy", consumes = org.springframework.http.MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<ApiResponse<ContractView>> signedCopy(@PathVariable UUID id,
                                                                @RequestParam("file") org.springframework.web.multipart.MultipartFile file,
                                                                @CurrentUser User user, HttpServletRequest http) throws java.io.IOException {
        return ResponseEntity.ok(ApiResponse.of(signing.uploadSignedCopy(id, file.getOriginalFilename(), file.getBytes(), user, clientIp(http))));
    }

    @PostMapping("/{id}/customer-declined")
    public ResponseEntity<ApiResponse<ContractView>> customerDeclined(@PathVariable UUID id, @RequestBody @Valid CustomerDeclinedRequest req,
                                                                      @CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(signing.recordCustomerDeclined(id, req.reason(), user)));
    }

    @PostMapping("/{id}/remind")
    public ResponseEntity<ApiResponse<ContractView>> remind(@PathVariable UUID id, @CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(signing.remind(id, user)));
    }

    @PostMapping("/{id}/documents")
    public ResponseEntity<ApiResponse<DocumentView>> preview(@PathVariable UUID id, @CurrentUser User user) {
        ContractDocument d = signing.preview(id, user);
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.of(
                new DocumentView(d.getId(), d.getLabel(), d.getStage(), d.getSizeBytes(), d.getCreatedAt())));
    }

    @GetMapping("/{id}/documents/{documentId}/download")
    public ResponseEntity<byte[]> download(@PathVariable UUID id, @PathVariable UUID documentId, @CurrentUser User user) {
        ContractSigningService.Download d = signing.download(id, documentId, user);
        return ResponseEntity.ok()
                .contentType(org.springframework.http.MediaType.APPLICATION_PDF)
                .header(org.springframework.http.HttpHeaders.CONTENT_DISPOSITION, "inline; filename=\"" + d.fileName() + "\"")
                .body(d.data());
    }

    /** The agreement as a Word document, made from the contract as it stands. */
    @GetMapping("/{id}/agreement.docx")
    public ResponseEntity<byte[]> wordCopy(@PathVariable UUID id, @CurrentUser User user) {
        byte[] docx = service.wordCopy(id, user);
        return ResponseEntity.ok()
                .contentType(org.springframework.http.MediaType.parseMediaType("application/vnd.openxmlformats-officedocument.wordprocessingml.document"))
                .header(org.springframework.http.HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + service.numberOf(id, user) + ".docx\"")
                .body(docx);
    }

    /** Documents of all contracts the user can see (the Documents page). */
    @GetMapping("/documents")
    public ResponseEntity<PagedApiResponse<DocumentRow>> documents(
            @CurrentUser User user,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "25") int size,
            @RequestParam(required = false) String search,
            @RequestParam(required = false) ContractKind kind) {
        Pageable pageable = PageableUtils.build(page, size, "createdAt", "desc");
        return ResponseEntity.ok(PagedApiResponse.of(documentService.search(search, kind, pageable, user)));
    }

    @PostMapping("/{id}/reopen")
    public ResponseEntity<ApiResponse<ContractView>> reopen(@PathVariable UUID id, @CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(service.reopen(id, user)));
    }

    @PostMapping("/{id}/cancel")
    public ResponseEntity<ApiResponse<ContractView>> cancel(@PathVariable UUID id,
                                                            @RequestBody(required = false) @Valid NoteRequest req,
                                                            @CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(service.cancel(id, req == null ? null : req.note(), user)));
    }

    private static String clientIp(HttpServletRequest http) {
        String forwarded = http.getHeader("X-Forwarded-For");
        if (forwarded != null && !forwarded.isBlank()) {
            String[] parts = forwarded.split(","); // the last entry is the one the platform added; earlier ones can be forged
            return parts[parts.length - 1].trim();
        }
        return http.getRemoteAddr();
    }

    // ─── Catalogue ─────────────────────────────────────────────────────────────

    @GetMapping("/catalog")
    public ResponseEntity<ApiResponse<Catalog>> catalog(@CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(catalog.catalog(user)));
    }

    /** Switches the "prices need updating" notice on or off (contract.manage). */
    @PutMapping("/catalog/price-notice")
    public ResponseEntity<ApiResponse<PriceNotice>> setPriceNotice(@Valid @RequestBody PriceNoticeRequest req, @CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(catalog.setPriceNotice(req.needsUpdate(), user)));
    }

    @DeleteMapping("/catalog/skus/{id}")
    public ResponseEntity<Void> deleteSku(@PathVariable UUID id, @CurrentUser User user) {
        catalog.deleteSku(id, user);
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/catalog/families/{id}")
    public ResponseEntity<Void> deleteFamily(@PathVariable UUID id, @CurrentUser User user) {
        catalog.deleteFamily(id, user);
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/catalog/categories/{id}")
    public ResponseEntity<Void> deleteCategory(@PathVariable UUID id, @CurrentUser User user) {
        catalog.deleteCategory(id, user);
        return ResponseEntity.noContent().build();
    }

    @PutMapping("/catalog/deal-types/{code}")
    public ResponseEntity<ApiResponse<DealTypeView>> updateDealType(@PathVariable String code,
                                                                    @RequestBody @Valid DealTypeRequest req,
                                                                    @CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(catalog.updateDealType(code, req, user)));
    }

    @PostMapping("/catalog/categories")
    public ResponseEntity<ApiResponse<CategoryView>> createCategory(@RequestBody @Valid CategoryRequest req, @CurrentUser User user) {
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.of(catalog.saveCategory(null, req, user)));
    }

    @PutMapping("/catalog/categories/{id}")
    public ResponseEntity<ApiResponse<CategoryView>> updateCategory(@PathVariable UUID id, @RequestBody @Valid CategoryRequest req,
                                                                    @CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(catalog.saveCategory(id, req, user)));
    }

    @PostMapping("/catalog/families")
    public ResponseEntity<ApiResponse<FamilyView>> createFamily(@RequestBody @Valid FamilyRequest req, @CurrentUser User user) {
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.of(catalog.saveFamily(null, req, user)));
    }

    @PutMapping("/catalog/families/{id}")
    public ResponseEntity<ApiResponse<FamilyView>> updateFamily(@PathVariable UUID id, @RequestBody @Valid FamilyRequest req,
                                                                @CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(catalog.saveFamily(id, req, user)));
    }

    @PostMapping("/catalog/skus")
    public ResponseEntity<ApiResponse<SkuView>> createSku(@RequestBody @Valid SkuRequest req, @CurrentUser User user) {
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.of(catalog.saveSku(null, req, user)));
    }

    @PutMapping("/catalog/skus/{id}")
    public ResponseEntity<ApiResponse<SkuView>> updateSku(@PathVariable UUID id, @RequestBody @Valid SkuRequest req,
                                                          @CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(catalog.saveSku(id, req, user)));
    }
}

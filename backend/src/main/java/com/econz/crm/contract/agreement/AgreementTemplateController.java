package com.econz.crm.contract.agreement;

import com.econz.crm.auth.CurrentUser;
import com.econz.crm.common.response.ApiResponse;
import com.econz.crm.contract.ContractKind;
import com.econz.crm.user.User;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

/**
 * Contracts > Templates. People who manage contracts: GET / (all templates), POST / (create), PUT /{id}, POST /{id}/default,
 * POST /{id}/archive, GET /{id}/versions, POST /{id}/versions (save), GET /versions/{versionId}, POST /{id}/preview (PDF),
 * GET /reference. Anyone who can see contracts: GET /options?kind= (the templates a new order or NDA can use).
 */
@RestController
@RequestMapping("/api/v1/contract-templates")
@RequiredArgsConstructor
public class AgreementTemplateController {

    private final AgreementTemplateService service;

    public record CreateRequest(@NotNull ContractKind kind, @Size(max = 200) String name, @Size(max = 1000) String description, UUID copyFrom) {}

    public record UpdateRequest(@Size(max = 200) String name, @Size(max = 1000) String description) {}

    public record ArchiveRequest(boolean archived) {}

    public record SaveRequest(@Size(max = 200_000) String body, @Size(max = 500) String note) {}

    public record PreviewRequest(@Size(max = 200_000) String body) {}

    @GetMapping("/reference")
    public ResponseEntity<ApiResponse<AgreementTemplateService.Reference>> reference(@CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(service.reference()));
    }

    @GetMapping
    public ResponseEntity<ApiResponse<List<AgreementTemplateService.TemplateDoc>>> list(@CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(service.list(user)));
    }

    @GetMapping("/options")
    public ResponseEntity<ApiResponse<List<AgreementTemplateService.TemplateOption>>> options(@RequestParam ContractKind kind, @CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(service.options(kind, user)));
    }

    @PostMapping
    public ResponseEntity<ApiResponse<AgreementTemplateService.TemplateDoc>> create(@RequestBody CreateRequest req, @CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(service.create(req.kind(), req.name(), req.description(), req.copyFrom(), user)));
    }

    @PutMapping("/{id}")
    public ResponseEntity<ApiResponse<AgreementTemplateService.TemplateDoc>> update(@PathVariable UUID id, @RequestBody UpdateRequest req,
                                                                                  @CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(service.update(id, req.name(), req.description(), user)));
    }

    @PostMapping("/{id}/default")
    public ResponseEntity<ApiResponse<AgreementTemplateService.TemplateDoc>> makeDefault(@PathVariable UUID id, @CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(service.makeDefault(id, user)));
    }

    @PostMapping("/{id}/archive")
    public ResponseEntity<ApiResponse<AgreementTemplateService.TemplateDoc>> archive(@PathVariable UUID id, @RequestBody ArchiveRequest req,
                                                                                   @CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(service.archive(id, req.archived(), user)));
    }

    @GetMapping("/{id}/versions")
    public ResponseEntity<ApiResponse<List<AgreementTemplateService.TemplateVersion>>> versions(@PathVariable UUID id, @CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(service.versions(id, user)));
    }

    @PostMapping("/{id}/versions")
    public ResponseEntity<ApiResponse<AgreementTemplateService.TemplateVersion>> save(@PathVariable UUID id, @RequestBody SaveRequest req,
                                                                                    @CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(service.save(id, req.body(), req.note(), user)));
    }

    @GetMapping("/versions/{versionId}")
    public ResponseEntity<ApiResponse<AgreementTemplateService.TemplateVersion>> version(@PathVariable UUID versionId, @CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(service.version(versionId, user)));
    }

    @PostMapping("/{id}/preview")
    public ResponseEntity<byte[]> preview(@PathVariable UUID id, @RequestBody(required = false) PreviewRequest req, @CurrentUser User user) {
        byte[] pdf = service.preview(id, req == null ? null : req.body(), user);
        return ResponseEntity.ok().contentType(MediaType.APPLICATION_PDF)
                .header(HttpHeaders.CONTENT_DISPOSITION, "inline; filename=\"template-preview.pdf\"")
                .body(pdf);
    }
}

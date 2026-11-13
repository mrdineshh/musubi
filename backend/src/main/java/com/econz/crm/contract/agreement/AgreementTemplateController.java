package com.econz.crm.contract.agreement;

import com.econz.crm.common.response.ApiResponse;
import com.econz.crm.contract.ContractKind;
import com.econz.crm.auth.CurrentUser;
import com.econz.crm.user.User;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

/**
 * Contracts > Templates (people who manage contracts):
 * GET /reference, GET ?kind= (versions), GET /{id}, POST ?kind= (save a new version), POST /preview?kind= (PDF),
 * GET /annexures, PUT /annexures/{categoryId}.
 */
@RestController
@RequestMapping("/api/v1/contract-templates")
@RequiredArgsConstructor
public class AgreementTemplateController {

    private final AgreementTemplateService service;

    public record SaveRequest(@Size(max = 200_000) String body, @Size(max = 500) String note) {}

    public record PreviewRequest(@Size(max = 200_000) String body) {}

    public record AnnexureRequest(@Size(max = 100_000) String text) {}

    @GetMapping("/reference")
    public ResponseEntity<ApiResponse<AgreementTemplateService.Reference>> reference(@CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(service.reference()));
    }

    @GetMapping
    public ResponseEntity<ApiResponse<List<AgreementTemplateService.TemplateVersion>>> versions(@RequestParam ContractKind kind, @CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(service.versions(kind, user)));
    }

    @GetMapping("/{id}")
    public ResponseEntity<ApiResponse<AgreementTemplateService.TemplateVersion>> version(@PathVariable UUID id, @CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(service.version(id, user)));
    }

    @PostMapping
    public ResponseEntity<ApiResponse<AgreementTemplateService.TemplateVersion>> save(@RequestParam ContractKind kind,
                                                                                      @RequestBody SaveRequest req, @CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(service.save(kind, req.body(), req.note(), user)));
    }

    @PostMapping("/preview")
    public ResponseEntity<byte[]> preview(@RequestParam ContractKind kind, @RequestBody(required = false) PreviewRequest req,
                                          @CurrentUser User user) {
        byte[] pdf = service.preview(kind, req == null ? null : req.body(), user);
        return ResponseEntity.ok().contentType(MediaType.APPLICATION_PDF)
                .header(HttpHeaders.CONTENT_DISPOSITION, "inline; filename=\"" + kind.name().toLowerCase() + "-template-preview.pdf\"")
                .body(pdf);
    }

    @GetMapping("/annexures")
    public ResponseEntity<ApiResponse<List<AgreementTemplateService.Annexure>>> annexures(@CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(service.annexures(user)));
    }

    @PutMapping("/annexures/{categoryId}")
    public ResponseEntity<ApiResponse<AgreementTemplateService.Annexure>> saveAnnexure(@PathVariable UUID categoryId,
                                                                                       @RequestBody AnnexureRequest req, @CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(service.saveAnnexure(categoryId, req.text(), user)));
    }
}

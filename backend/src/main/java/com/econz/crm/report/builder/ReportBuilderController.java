package com.econz.crm.report.builder;

import com.econz.crm.auth.CurrentUser;
import com.econz.crm.common.export.GoogleSheetsExportService;
import com.econz.crm.common.response.ApiResponse;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.report.dto.ReportExportData;
import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

/**
 * Report Builder API.
 *
 * <ul>
 *   <li>GET  /metadata        - objects, fields, operators and calculations the builder can offer</li>
 *   <li>GET  /options         - distinct values of a field, for filter pickers</li>
 *   <li>POST /run             - execute a report definition</li>
 *   <li>POST /export/google-sheets - export the complete result</li>
 *   <li>/saved                - save, list, open, update and delete report definitions</li>
 * </ul>
 * Viewing requires report.view, exporting requires report.export.
 */
@RestController
@RequestMapping("/api/v1/report-builder")
@RequiredArgsConstructor
public class ReportBuilderController {

    private final ReportBuilderEngine engine;
    private final SavedReportService savedReportService;
    private final GoogleSheetsExportService googleSheetsExportService;
    private final RbacService rbacService;

    @GetMapping("/metadata")
    public ResponseEntity<ApiResponse<BuilderMetadata>> metadata(@CurrentUser User user) {
        rbacService.requirePermission(user, "report.view");
        return ResponseEntity.ok(ApiResponse.of(engine.metadata(user)));
    }

    @GetMapping("/options")
    public ResponseEntity<ApiResponse<List<String>>> options(
            @CurrentUser User user,
            @RequestParam String object,
            @RequestParam String field) {
        rbacService.requirePermission(user, "report.view");
        return ResponseEntity.ok(ApiResponse.of(engine.distinctValues(object, field, user)));
    }

    @PostMapping("/run")
    public ResponseEntity<ApiResponse<BuilderResult>> run(
            @CurrentUser User user,
            @RequestBody ReportDefinition definition) {
        rbacService.requirePermission(user, "report.view");
        return ResponseEntity.ok(ApiResponse.of(engine.run(definition, user)));
    }

    @PostMapping("/export/google-sheets")
    public ResponseEntity<ApiResponse<String>> exportToSheets(
            @CurrentUser User user,
            @RequestHeader("Google-Access-Token") String googleToken,
            @RequestBody ReportDefinition definition) {
        rbacService.requirePermission(user, "report.export");
        ReportExportData data = engine.export(definition, user);
        String url = googleSheetsExportService.exportToSheets(googleToken, data.getTitle(), data.getHeaders(), data.getData());
        return ResponseEntity.ok(ApiResponse.of(url));
    }

    // ─── Saved reports ─────────────────────────────────────────────────────────

    @GetMapping("/saved")
    public ResponseEntity<ApiResponse<List<SavedReportService.SavedReportView>>> listSaved(@CurrentUser User user) {
        rbacService.requirePermission(user, "report.view");
        return ResponseEntity.ok(ApiResponse.of(savedReportService.list(user)));
    }

    @GetMapping("/saved/{id}")
    public ResponseEntity<ApiResponse<SavedReportService.SavedReportView>> getSaved(
            @CurrentUser User user, @PathVariable UUID id) {
        rbacService.requirePermission(user, "report.view");
        return ResponseEntity.ok(ApiResponse.of(savedReportService.get(id, user)));
    }

    @PostMapping("/saved")
    public ResponseEntity<ApiResponse<SavedReportService.SavedReportView>> createSaved(
            @CurrentUser User user, @RequestBody SavedReportService.SavedReportRequest request) {
        rbacService.requirePermission(user, "report.view");
        return ResponseEntity.ok(ApiResponse.of(savedReportService.create(request, user)));
    }

    @PutMapping("/saved/{id}")
    public ResponseEntity<ApiResponse<SavedReportService.SavedReportView>> updateSaved(
            @CurrentUser User user, @PathVariable UUID id, @RequestBody SavedReportService.SavedReportRequest request) {
        rbacService.requirePermission(user, "report.view");
        return ResponseEntity.ok(ApiResponse.of(savedReportService.update(id, request, user)));
    }

    @DeleteMapping("/saved/{id}")
    public ResponseEntity<Void> deleteSaved(@CurrentUser User user, @PathVariable UUID id) {
        rbacService.requirePermission(user, "report.view");
        savedReportService.delete(id, user);
        return ResponseEntity.noContent().build();
    }
}

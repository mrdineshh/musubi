package com.econz.crm.report;

import com.econz.crm.auth.CurrentUser;
import com.econz.crm.common.export.GoogleSheetsExportService;
import com.econz.crm.common.pagination.PageableUtils;
import com.econz.crm.common.response.ApiResponse;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.report.dto.*;
import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;
import java.util.UUID;

/**
 * Phase 8 — Reports Controller.
 *
 * Provides REST endpoints for:
 * 1. 27 Predefined CRM Reports (/execute, /{reportKey})
 * 2. Controlled Custom Report Builder (/custom)
 * 3. Full Dataset Export to Google Sheets (/export/google-sheets, /custom/export/google-sheets)
 *
 * Security:
 * - All view endpoints require: report.view
 * - All export endpoints require: report.export
 */
@RestController
@RequestMapping("/api/v1/reports")
@RequiredArgsConstructor
public class ReportController {

    private final ReportService reportService;
    private final GoogleSheetsExportService googleSheetsExportService;
    private final RbacService rbacService;

    // ─────────────────────────────────────────────────────────────────────────
    // Predefined Reports (Unified Endpoints)
    // ─────────────────────────────────────────────────────────────────────────

    @GetMapping("/execute")
    public ResponseEntity<ApiResponse<ReportResponse>> executePredefinedReport(
            @CurrentUser User user,
            @ModelAttribute ReportFilterRequest filterRequest) {

        rbacService.requirePermission(user, "report.view");
        ReportResponse response = reportService.getPredefinedReport(filterRequest, user);
        return ResponseEntity.ok(ApiResponse.of(response));
    }

    @GetMapping("/{reportKey}")
    public ResponseEntity<ApiResponse<ReportResponse>> getReportByKey(
            @CurrentUser User user,
            @PathVariable String reportKey,
            @ModelAttribute ReportFilterRequest filterRequest) {

        rbacService.requirePermission(user, "report.view");
        filterRequest.setReportKey(reportKey);
        ReportResponse response = reportService.getPredefinedReport(filterRequest, user);
        return ResponseEntity.ok(ApiResponse.of(response));
    }

    @PostMapping("/export/google-sheets")
    public ResponseEntity<ApiResponse<String>> exportPredefinedToSheets(
            @CurrentUser User user,
            @RequestHeader("Google-Access-Token") String googleToken,
            @ModelAttribute ReportFilterRequest filterRequest) {

        rbacService.requirePermission(user, "report.export");
        ReportExportData exportData = reportService.getPredefinedExportData(filterRequest, user);
        String url = googleSheetsExportService.exportToSheets(
                googleToken, exportData.getTitle(), exportData.getHeaders(), exportData.getData());
        return ResponseEntity.ok(ApiResponse.of(url));
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Controlled Report Builder Endpoints
    // ─────────────────────────────────────────────────────────────────────────

    @PostMapping("/custom")
    public ResponseEntity<ApiResponse<ReportResponse>> executeCustomReport(
            @CurrentUser User user,
            @RequestBody CustomReportRequestDto customRequest) {

        rbacService.requirePermission(user, "report.view");
        ReportResponse response = reportService.getCustomReport(customRequest, user);
        return ResponseEntity.ok(ApiResponse.of(response));
    }

    @PostMapping("/custom/export/google-sheets")
    public ResponseEntity<ApiResponse<String>> exportCustomToSheets(
            @CurrentUser User user,
            @RequestHeader("Google-Access-Token") String googleToken,
            @RequestBody CustomReportRequestDto customRequest) {

        rbacService.requirePermission(user, "report.export");
        ReportExportData exportData = reportService.getCustomExportData(customRequest, user);
        String url = googleSheetsExportService.exportToSheets(
                googleToken, exportData.getTitle(), exportData.getHeaders(), exportData.getData());
        return ResponseEntity.ok(ApiResponse.of(url));
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Universal Drill-Down Endpoints
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Accepts a clicked row’s column map plus the active page-level filters
     * and returns the individual underlying records that formed that aggregate.
     */
    @PostMapping("/drilldown")
    public ResponseEntity<ApiResponse<ReportResponse>> executeDrilldown(
            @CurrentUser User user,
            @RequestBody DrilldownRequestDto drilldownRequest) {

        rbacService.requirePermission(user, "report.view");
        ReportResponse response = reportService.getDrilldownReport(drilldownRequest, user);
        return ResponseEntity.ok(ApiResponse.of(response));
    }

    @PostMapping("/drilldown/export/google-sheets")
    public ResponseEntity<ApiResponse<String>> exportDrilldownToSheets(
            @CurrentUser User user,
            @RequestHeader("Google-Access-Token") String googleToken,
            @RequestBody DrilldownRequestDto drilldownRequest) {

        rbacService.requirePermission(user, "report.export");
        ReportExportData exportData = reportService.getDrilldownExportData(drilldownRequest, user);
        String url = googleSheetsExportService.exportToSheets(
                googleToken, exportData.getTitle(), exportData.getHeaders(), exportData.getData());
        return ResponseEntity.ok(ApiResponse.of(url));
    }



    @GetMapping("/deals")
    public ResponseEntity<ApiResponse<ReportResponse>> getDealPipelineReport(
            @CurrentUser User user,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "25") int size,
            @RequestParam(defaultValue = "createdAt") String sort,
            @RequestParam(defaultValue = "desc") String direction,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate dateFrom,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate dateTo,
            @RequestParam(required = false) String pipeline,
            @RequestParam(required = false) String dealStage,
            @RequestParam(required = false) String dealType,
            @RequestParam(required = false) UUID ownerId,
            @RequestParam(required = false) UUID companyId) {

        rbacService.requirePermission(user, "report.view");
        Pageable pageable = PageableUtils.build(page, size, sort, direction);
        ReportResponse report = reportService.getDealPipelineReport(
                dateFrom, dateTo, pipeline, dealStage, dealType, ownerId, companyId, pageable);
        return ResponseEntity.ok(ApiResponse.of(report));
    }

    @PostMapping("/deals/export/google-sheets")
    public ResponseEntity<ApiResponse<String>> exportDealPipelineToSheets(
            @CurrentUser User user,
            @RequestHeader("Google-Access-Token") String googleToken,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate dateFrom,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate dateTo,
            @RequestParam(required = false) String pipeline,
            @RequestParam(required = false) String dealStage,
            @RequestParam(required = false) String dealType,
            @RequestParam(required = false) UUID ownerId,
            @RequestParam(required = false) UUID companyId) {

        rbacService.requirePermission(user, "report.export");
        ReportExportData exportData = reportService.getDealPipelineExportData(
                dateFrom, dateTo, pipeline, dealStage, dealType, ownerId, companyId);
        String url = googleSheetsExportService.exportToSheets(
                googleToken, exportData.getTitle(), exportData.getHeaders(), exportData.getData());
        return ResponseEntity.ok(ApiResponse.of(url));
    }

    @GetMapping("/activities")
    public ResponseEntity<ApiResponse<ReportResponse>> getActivitySummaryReport(
            @CurrentUser User user,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "25") int size,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate dateFrom,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate dateTo,
            @RequestParam(required = false) String activityType,
            @RequestParam(required = false) UUID ownerId) {

        rbacService.requirePermission(user, "report.view");
        Pageable pageable = PageRequest.of(Math.max(0, page), Math.min(size, 100));
        ReportResponse report = reportService.getActivitySummaryReport(
                dateFrom, dateTo, activityType, ownerId, pageable);
        return ResponseEntity.ok(ApiResponse.of(report));
    }

    @PostMapping("/activities/export/google-sheets")
    public ResponseEntity<ApiResponse<String>> exportActivitySummaryToSheets(
            @CurrentUser User user,
            @RequestHeader("Google-Access-Token") String googleToken,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate dateFrom,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate dateTo,
            @RequestParam(required = false) String activityType,
            @RequestParam(required = false) UUID ownerId) {

        rbacService.requirePermission(user, "report.export");
        ReportExportData exportData = reportService.getActivitySummaryExportData(
                dateFrom, dateTo, activityType, ownerId);
        String url = googleSheetsExportService.exportToSheets(
                googleToken, exportData.getTitle(), exportData.getHeaders(), exportData.getData());
        return ResponseEntity.ok(ApiResponse.of(url));
    }

    @GetMapping("/contacts")
    public ResponseEntity<ApiResponse<ReportResponse>> getContactLifecycleReport(
            @CurrentUser User user,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "25") int size,
            @RequestParam(required = false) String lifecycleStage,
            @RequestParam(required = false) UUID companyId) {

        rbacService.requirePermission(user, "report.view");
        Pageable pageable = PageableUtils.build(page, size, "createdAt", "desc");
        ReportResponse report = reportService.getContactLifecycleReport(
                lifecycleStage, companyId, pageable);
        return ResponseEntity.ok(ApiResponse.of(report));
    }

    @PostMapping("/contacts/export/google-sheets")
    public ResponseEntity<ApiResponse<String>> exportContactLifecycleToSheets(
            @CurrentUser User user,
            @RequestHeader("Google-Access-Token") String googleToken,
            @RequestParam(required = false) String lifecycleStage,
            @RequestParam(required = false) UUID companyId) {

        rbacService.requirePermission(user, "report.export");
        ReportExportData exportData = reportService.getContactLifecycleExportData(lifecycleStage, companyId);
        String url = googleSheetsExportService.exportToSheets(
                googleToken, exportData.getTitle(), exportData.getHeaders(), exportData.getData());
        return ResponseEntity.ok(ApiResponse.of(url));
    }

    @GetMapping("/companies")
    public ResponseEntity<ApiResponse<ReportResponse>> getCompanyOverviewReport(
            @CurrentUser User user,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "25") int size,
            @RequestParam(required = false) String industry,
            @RequestParam(required = false) String lifecycleStage) {

        rbacService.requirePermission(user, "report.view");
        Pageable pageable = PageableUtils.build(page, size, "createdAt", "desc");
        ReportResponse report = reportService.getCompanyOverviewReport(industry, lifecycleStage, pageable);
        return ResponseEntity.ok(ApiResponse.of(report));
    }

    @PostMapping("/companies/export/google-sheets")
    public ResponseEntity<ApiResponse<String>> exportCompanyOverviewToSheets(
            @CurrentUser User user,
            @RequestHeader("Google-Access-Token") String googleToken,
            @RequestParam(required = false) String industry,
            @RequestParam(required = false) String lifecycleStage) {

        rbacService.requirePermission(user, "report.export");
        ReportExportData exportData = reportService.getCompanyOverviewExportData(industry, lifecycleStage);
        String url = googleSheetsExportService.exportToSheets(
                googleToken, exportData.getTitle(), exportData.getHeaders(), exportData.getData());
        return ResponseEntity.ok(ApiResponse.of(url));
    }
}

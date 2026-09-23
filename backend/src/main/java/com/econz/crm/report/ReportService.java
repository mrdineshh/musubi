package com.econz.crm.report;

import com.econz.crm.report.dto.*;
import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.*;

/**
 * Phase 8 — Report Service.
 *
 * Coordinates execution of predefined reports, the custom Report Builder,
 * and builds full-dataset export payloads for Google Sheets.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class ReportService {

    private final ReportQueryService queryService;

    // ─────────────────────────────────────────────────────────────────────────
    // Predefined & Custom Report Execution
    // ─────────────────────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public ReportResponse getPredefinedReport(ReportFilterRequest req, User currentUser) {
        return queryService.executePredefinedReport(req, currentUser);
    }

    @Transactional(readOnly = true)
    public ReportResponse getCustomReport(CustomReportRequestDto req, User currentUser) {
        return queryService.executeCustomReport(req, currentUser);
    }

    @Transactional(readOnly = true)
    public ReportResponse getDrilldownReport(DrilldownRequestDto req, User currentUser) {
        return queryService.executeDrilldown(req, currentUser);
    }

    @Transactional(readOnly = true)
    public ReportExportData getDrilldownExportData(DrilldownRequestDto req, User currentUser) {
        // Run at large page size to capture the full underlying record set
        DrilldownRequestDto exportReq = DrilldownRequestDto.builder()
                .reportKey(req.getReportKey())
                .rowContext(req.getRowContext())
                .dateFrom(req.getDateFrom())
                .dateTo(req.getDateTo())
                .stage(req.getStage())
                .dealStage(req.getDealStage())
                .ownerId(req.getOwnerId())
                .companyId(req.getCompanyId())
                .industry(req.getIndustry())
                .lifecycleStage(req.getLifecycleStage())
                .leadStatus(req.getLeadStatus())
                .companyType(req.getCompanyType())
                .activityType(req.getActivityType())
                .status(req.getStatus())
                .direction(req.getDirection())
                .recordType(req.getRecordType())
                .userId(req.getUserId())
                .page(0)
                .size(10000)
                .build();

        ReportResponse report = queryService.executeDrilldown(exportReq, currentUser);

        String title = req.getReportKey() != null
                ? formatReportTitle(req.getReportKey()) + " — Drill-Down"
                : "Drill-Down Report";
        List<String> headers = report.getHeaders();
        List<List<Object>> data = report.getRows().stream()
                .map(row -> headers.stream().map(h -> row.getColumns().getOrDefault(h, "")).toList())
                .toList();

        return new ReportExportData(title, headers, data);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Google Sheets Export Data Builders (Full Filtered Dataset)
    // ─────────────────────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public ReportExportData getPredefinedExportData(ReportFilterRequest req, User currentUser) {
        // Run with large page size to retrieve the complete filtered dataset
        ReportFilterRequest exportReq = ReportFilterRequest.builder()
                .reportKey(req.getReportKey())
                .page(0)
                .size(10000)
                .dateFrom(req.getDateFrom())
                .dateTo(req.getDateTo())
                .stage(req.getStage())
                .dealStage(req.getDealStage())
                .ownerId(req.getOwnerId())
                .companyId(req.getCompanyId())
                .industry(req.getIndustry())
                .lifecycleStage(req.getLifecycleStage())
                .companyType(req.getCompanyType())
                .activityType(req.getActivityType())
                .status(req.getStatus())
                .direction(req.getDirection())
                .recordType(req.getRecordType())
                .userId(req.getUserId())
                .unassignedOnly(req.getUnassignedOnly())
                .build();

        ReportResponse report = queryService.executePredefinedReport(exportReq, currentUser);

        String title = req.getTitle() != null && !req.getTitle().isBlank()
                ? req.getTitle().trim()
                : formatReportTitle(req.getReportKey());
        List<String> headers = report.getHeaders();
        List<List<Object>> data = report.getRows().stream()
                .map(row -> headers.stream().map(h -> row.getColumns().getOrDefault(h, "")).toList())
                .toList();

        return new ReportExportData(title, headers, data);
    }

    @Transactional(readOnly = true)
    public ReportExportData getCustomExportData(CustomReportRequestDto req, User currentUser) {
        CustomReportRequestDto exportReq = CustomReportRequestDto.builder()
                .objectType(req.getObjectType())
                .title(req.getTitle())
                .fields(req.getFields())
                .dateFrom(req.getDateFrom())
                .dateTo(req.getDateTo())
                .stage(req.getStage())
                .industry(req.getIndustry())
                .lifecycleStage(req.getLifecycleStage())
                .companyType(req.getCompanyType())
                .activityType(req.getActivityType())
                .status(req.getStatus())
                .direction(req.getDirection())
                .ownerId(req.getOwnerId())
                .companyId(req.getCompanyId())
                .groupBy(req.getGroupBy())
                .calculation(req.getCalculation())
                .calculationField(req.getCalculationField())
                .sortField(req.getSortField())
                .sortDirection(req.getSortDirection())
                .page(0)
                .size(10000)
                .build();

        ReportResponse report = queryService.executeCustomReport(exportReq, currentUser);

        String title = req.getTitle() != null && !req.getTitle().isBlank()
                ? req.getTitle().trim()
                : ("Custom " + (req.getObjectType() != null ? req.getObjectType() : "CRM") + " Report");
        List<String> headers = report.getHeaders();
        List<List<Object>> data = report.getRows().stream()
                .map(row -> headers.stream().map(h -> row.getColumns().getOrDefault(h, "")).toList())
                .toList();

        return new ReportExportData(title, headers, data);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Backward Compatibility Helpers
    // ─────────────────────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public ReportResponse getDealPipelineReport(
            LocalDate dateFrom, LocalDate dateTo, String pipeline, String dealStage,
            String dealType, UUID ownerId, UUID companyId, Pageable pageable) {

        ReportFilterRequest req = ReportFilterRequest.builder()
                .reportKey("deal-pipeline")
                .dateFrom(dateFrom)
                .dateTo(dateTo)
                .dealStage(dealStage)
                .ownerId(ownerId)
                .companyId(companyId)
                .page(pageable.getPageNumber())
                .size(pageable.getPageSize())
                .build();

        return queryService.executePredefinedReport(req, null);
    }

    @Transactional(readOnly = true)
    public ReportExportData getDealPipelineExportData(
            LocalDate dateFrom, LocalDate dateTo, String pipeline, String dealStage,
            String dealType, UUID ownerId, UUID companyId) {

        ReportFilterRequest req = ReportFilterRequest.builder()
                .reportKey("deal-pipeline")
                .dateFrom(dateFrom)
                .dateTo(dateTo)
                .dealStage(dealStage)
                .ownerId(ownerId)
                .companyId(companyId)
                .build();

        return getPredefinedExportData(req, null);
    }

    @Transactional(readOnly = true)
    public ReportResponse getActivitySummaryReport(
            LocalDate dateFrom, LocalDate dateTo, String activityType, UUID ownerId, Pageable pageable) {

        ReportFilterRequest req = ReportFilterRequest.builder()
                .reportKey("activities-by-type")
                .dateFrom(dateFrom)
                .dateTo(dateTo)
                .activityType(activityType)
                .ownerId(ownerId)
                .page(pageable.getPageNumber())
                .size(pageable.getPageSize())
                .build();

        return queryService.executePredefinedReport(req, null);
    }

    @Transactional(readOnly = true)
    public ReportExportData getActivitySummaryExportData(
            LocalDate dateFrom, LocalDate dateTo, String activityType, UUID ownerId) {

        ReportFilterRequest req = ReportFilterRequest.builder()
                .reportKey("activities-by-type")
                .dateFrom(dateFrom)
                .dateTo(dateTo)
                .activityType(activityType)
                .ownerId(ownerId)
                .build();

        return getPredefinedExportData(req, null);
    }

    @Transactional(readOnly = true)
    public ReportResponse getContactLifecycleReport(
            String lifecycleStage, UUID companyId, Pageable pageable) {

        ReportFilterRequest req = ReportFilterRequest.builder()
                .reportKey("contacts-by-lifecycle-stage")
                .lifecycleStage(lifecycleStage)
                .companyId(companyId)
                .page(pageable.getPageNumber())
                .size(pageable.getPageSize())
                .build();

        return queryService.executePredefinedReport(req, null);
    }

    @Transactional(readOnly = true)
    public ReportExportData getContactLifecycleExportData(String lifecycleStage, UUID companyId) {
        ReportFilterRequest req = ReportFilterRequest.builder()
                .reportKey("contacts-by-lifecycle-stage")
                .lifecycleStage(lifecycleStage)
                .companyId(companyId)
                .build();

        return getPredefinedExportData(req, null);
    }

    @Transactional(readOnly = true)
    public ReportResponse getCompanyOverviewReport(
            String industry, String lifecycleStage, Pageable pageable) {

        ReportFilterRequest req = ReportFilterRequest.builder()
                .reportKey("companies-by-industry")
                .industry(industry)
                .lifecycleStage(lifecycleStage)
                .page(pageable.getPageNumber())
                .size(pageable.getPageSize())
                .build();

        return queryService.executePredefinedReport(req, null);
    }

    @Transactional(readOnly = true)
    public ReportExportData getCompanyOverviewExportData(String industry, String lifecycleStage) {
        ReportFilterRequest req = ReportFilterRequest.builder()
                .reportKey("companies-by-industry")
                .industry(industry)
                .lifecycleStage(lifecycleStage)
                .build();

        return getPredefinedExportData(req, null);
    }

    private String formatReportTitle(String reportKey) {
        if (reportKey == null) return "CRM Report";
        return Arrays.stream(reportKey.split("-"))
                .map(word -> word.substring(0, 1).toUpperCase() + word.substring(1))
                .reduce((a, b) -> a + " " + b)
                .orElse("CRM Report");
    }
}

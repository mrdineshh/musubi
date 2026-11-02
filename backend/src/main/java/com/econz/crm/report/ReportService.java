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
 * Coordinates execution of predefined reports.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class ReportService {

    private final ReportQueryService queryService;

    // ─────────────────────────────────────────────────────────────────────────
    // Predefined Report Execution
    // ─────────────────────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public ReportResponse getPredefinedReport(ReportFilterRequest req, User currentUser) {
        return queryService.executePredefinedReport(req, currentUser);
    }


    @Transactional(readOnly = true)
    public ReportResponse getDrilldownReport(DrilldownRequestDto req, User currentUser) {
        return queryService.executeDrilldown(req, currentUser);
    }


    // ─────────────────────────────────────────────────────────────────────────
    // Backward Compatibility Helpers
    // ─────────────────────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public ReportResponse getDealPipelineReport(
            LocalDate dateFrom, LocalDate dateTo, String pipeline, String dealStage,
            String dealType, UUID ownerId, UUID companyId, Pageable pageable, User currentUser) {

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

        return queryService.executePredefinedReport(req, currentUser);
    }

    @Transactional(readOnly = true)
    public ReportResponse getActivitySummaryReport(
            LocalDate dateFrom, LocalDate dateTo, String activityType, UUID ownerId, Pageable pageable,
            User currentUser) {

        ReportFilterRequest req = ReportFilterRequest.builder()
                .reportKey("activities-by-type")
                .dateFrom(dateFrom)
                .dateTo(dateTo)
                .activityType(activityType)
                .ownerId(ownerId)
                .page(pageable.getPageNumber())
                .size(pageable.getPageSize())
                .build();

        return queryService.executePredefinedReport(req, currentUser);
    }

    @Transactional(readOnly = true)
    public ReportResponse getContactLifecycleReport(
            String lifecycleStage, UUID companyId, Pageable pageable, User currentUser) {

        ReportFilterRequest req = ReportFilterRequest.builder()
                .reportKey("contacts-by-lifecycle-stage")
                .lifecycleStage(lifecycleStage)
                .companyId(companyId)
                .page(pageable.getPageNumber())
                .size(pageable.getPageSize())
                .build();

        return queryService.executePredefinedReport(req, currentUser);
    }

    @Transactional(readOnly = true)
    public ReportResponse getCompanyOverviewReport(
            String industry, String lifecycleStage, Pageable pageable, User currentUser) {

        ReportFilterRequest req = ReportFilterRequest.builder()
                .reportKey("companies-by-industry")
                .industry(industry)
                .lifecycleStage(lifecycleStage)
                .page(pageable.getPageNumber())
                .size(pageable.getPageSize())
                .build();

        return queryService.executePredefinedReport(req, currentUser);
    }

    private String formatReportTitle(String reportKey) {
        if (reportKey == null) return "CRM Report";
        return Arrays.stream(reportKey.split("-"))
                .map(word -> word.substring(0, 1).toUpperCase() + word.substring(1))
                .reduce((a, b) -> a + " " + b)
                .orElse("CRM Report");
    }
}

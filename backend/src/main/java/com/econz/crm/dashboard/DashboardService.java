package com.econz.crm.dashboard;

import com.econz.crm.dashboard.dto.*;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.List;

@Service
@RequiredArgsConstructor
@Slf4j
public class DashboardService {

    private final DashboardQueryService queryService;
    private final RbacService rbacService;

    private static final DateTimeFormatter ISO_FMT = DateTimeFormatter.ISO_LOCAL_DATE;
    private static final DateTimeFormatter AS_OF_FMT = DateTimeFormatter.ofPattern("dd MMM yyyy, HH:mm:ss");

    public DashboardResponse getDashboardData(LocalDate from, LocalDate to, User currentUser) {
        rbacService.requirePermission(currentUser, "dashboard.view");

        // Default to last 30 days if date range not specified
        LocalDate effectiveTo = to != null ? to : LocalDate.now();
        LocalDate effectiveFrom = from != null ? from : effectiveTo.minusDays(29);

        if (effectiveFrom.isAfter(effectiveTo)) {
            LocalDate temp = effectiveFrom;
            effectiveFrom = effectiveTo;
            effectiveTo = temp;
        }

        String userRole = currentUser.getRole() != null ? currentUser.getRole().getName() : "UNKNOWN";

        log.info("Loading dashboard metrics: user={} role={} from={} to={}",
                currentUser.getEmail(), userRole, effectiveFrom, effectiveTo);

        // ── Common: KPIs (always present, always visibility-scoped) ──────────
        DashboardKpisDto kpis = queryService.computeKpis(currentUser);

        // ── Common: Deals by Stage & Deal Value by Stage ──────────────────────
        List<StageMetricDto> stageMetrics = queryService.computeDealsByStage(effectiveFrom, effectiveTo, currentUser);

        // ── Common: Time-Series Growth ────────────────────────────────────────
        List<TimeSeriesPointDto> compOverTime  = queryService.computeCompaniesOverTime(effectiveFrom, effectiveTo, currentUser);
        List<TimeSeriesPointDto> contOverTime  = queryService.computeContactsOverTime(effectiveFrom, effectiveTo, currentUser);
        List<TimeSeriesPointDto> dealsOverTime = queryService.computeDealsOverTime(effectiveFrom, effectiveTo, currentUser);

        // ── Common: Activities ────────────────────────────────────────────────
        List<TypeCountDto> actByType      = queryService.computeActivitiesByType(effectiveFrom, effectiveTo, currentUser);
        List<TimeSeriesPointDto> actOverTime = queryService.computeActivitiesOverTime(effectiveFrom, effectiveTo, currentUser);

        // ── Common: Emails ────────────────────────────────────────────────────
        List<DirectionCountDto> emailsByDir          = queryService.computeSentVsReceivedEmails(effectiveFrom, effectiveTo, currentUser);
        List<EmailTimeSeriesPointDto> emailOverTime  = queryService.computeEmailActivityOverTime(effectiveFrom, effectiveTo, currentUser);

        // ── Role-specific: Breakdowns ─────────────────────────────────────────
        // Included for: SALES_MANAGER, ADMIN, SUPER_ADMIN (by owner/rep)
        boolean isAdminLike = rbacService.isAdmin(currentUser);
        boolean isSalesManager = rbacService.isSalesManager(currentUser);
        boolean isSuperAdmin = rbacService.isSuperAdmin(currentUser);

        List<BreakdownMetricDto> dealsByOwner        = null;
        List<BreakdownMetricDto> dealValueByOwner    = null;
        List<BreakdownMetricDto> activitiesByOwner   = null;
        List<BreakdownMetricDto> dealValueByTeam     = null;
        List<BreakdownMetricDto> usersByRole         = null;
        List<BreakdownMetricDto> activitiesByRole    = null;
        List<BreakdownMetricDto> recordsCreatedByRole = null;

        if (isAdminLike || isSalesManager) {
            dealsByOwner      = queryService.computeDealsByOwner(effectiveFrom, effectiveTo, currentUser);
            dealValueByOwner  = dealsByOwner; // dealsByOwner DTO carries both count and value
            activitiesByOwner = queryService.computeActivitiesByOwner(effectiveFrom, effectiveTo, currentUser);
            dealValueByTeam   = queryService.computeDealValueByTeam(effectiveFrom, effectiveTo, currentUser);
        }

        if (isSuperAdmin) {
            usersByRole          = queryService.computeUsersByRole();
            activitiesByRole     = queryService.computeActivitiesByRole(effectiveFrom, effectiveTo);
            recordsCreatedByRole = queryService.computeRecordsCreatedByRole(effectiveFrom, effectiveTo);
        }

        // ── Scope notice (role-aware) ─────────────────────────────────────────
        String scopeNotice = buildScopeNotice(userRole);

        return DashboardResponse.builder()
                .kpis(kpis)
                .dealsByStage(stageMetrics)
                .dealValueByStage(stageMetrics)
                .companiesCreatedOverTime(compOverTime)
                .contactsCreatedOverTime(contOverTime)
                .dealsCreatedOverTime(dealsOverTime)
                .activitiesByType(actByType)
                .activitiesOverTime(actOverTime)
                .sentVsReceivedEmails(emailsByDir)
                .emailActivityOverTime(emailOverTime)
                // Role-specific breakdowns
                .dealsByOwner(dealsByOwner)
                .dealValueByOwner(dealValueByOwner)
                .activitiesByOwner(activitiesByOwner)
                .dealValueByTeam(dealValueByTeam)
                .usersByRole(usersByRole)
                .activitiesByRole(activitiesByRole)
                .recordsCreatedByRole(recordsCreatedByRole)
                // Metadata
                .dateFrom(effectiveFrom.format(ISO_FMT))
                .dateTo(effectiveTo.format(ISO_FMT))
                .asOf(LocalDateTime.now().format(AS_OF_FMT))
                .userRole(userRole)
                .dataScopeNotice(scopeNotice)
                .build();
    }

    private String buildScopeNotice(String roleName) {
        if (roleName == null) return "Dashboard data is based on the records you have access to.";
        return switch (roleName.toUpperCase()) {
            case "SUPER_ADMIN" ->
                "You have organization-wide system access. Metrics reflect the complete CRM dataset available to your role.";
            case "ADMIN" ->
                "You have organization-wide access. Dashboard metrics and visualizations reflect all accessible CRM records and activities.";
            default ->
                "Dashboard data is based on your role, permissions, and record visibility settings. Only records you are authorized to access are included in these metrics and visualizations.";
        };
    }
}

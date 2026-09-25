package com.econz.crm.dashboard.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.List;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class DashboardResponse {

    // ── Common: KPIs (all roles, visibility-scoped) ───────────────────────────
    private DashboardKpisDto kpis;

    // ── Common: Always-present charts ────────────────────────────────────────
    private List<StageMetricDto> dealsByStage;
    private List<StageMetricDto> dealValueByStage;
    private List<TypeCountDto> activitiesByType;

    // ── Time-series charts (shown based on role) ──────────────────────────────
    private List<TimeSeriesPointDto> companiesCreatedOverTime;
    private List<TimeSeriesPointDto> contactsCreatedOverTime;
    private List<TimeSeriesPointDto> dealsCreatedOverTime;
    private List<TimeSeriesPointDto> activitiesOverTime;

    // ── Email charts ──────────────────────────────────────────────────────────
    private List<DirectionCountDto> sentVsReceivedEmails;
    private List<EmailTimeSeriesPointDto> emailActivityOverTime;

    // ── Role-specific: Breakdowns by owner/rep (SALES_MANAGER, ADMIN, SUPER_ADMIN) ─
    /** Number of deals per owner/rep (visibility-scoped). */
    private List<BreakdownMetricDto> dealsByOwner;
    /** Deal value per owner/rep (visibility-scoped). */
    private List<BreakdownMetricDto> dealValueByOwner;
    /** Activity counts per owner/rep (visibility-scoped). */
    private List<BreakdownMetricDto> activitiesByOwner;

    // ── Role-specific: Team breakdowns (ADMIN, SUPER_ADMIN, SALES_MANAGER) ────
    /** Record counts grouped by team (visibility-scoped). */
    private List<BreakdownMetricDto> recordsByTeam;
    /** Deal value grouped by team (visibility-scoped). */
    private List<BreakdownMetricDto> dealValueByTeam;

    // ── Role-specific: User distribution (SUPER_ADMIN only) ──────────────────
    /** User count by role. */
    private List<BreakdownMetricDto> usersByRole;
    /** Activity count by role. */
    private List<BreakdownMetricDto> activitiesByRole;
    /** Record creation counts by role. */
    private List<BreakdownMetricDto> recordsCreatedByRole;

    // ── Metadata ──────────────────────────────────────────────────────────────
    private String dateFrom;
    private String dateTo;
    private String asOf;

    /** Current user's role name — used by frontend to render role-specific sections. */
    private String userRole;

    /** Human-readable scope explanation shown in the dashboard banner. */
    private String dataScopeNotice;
}

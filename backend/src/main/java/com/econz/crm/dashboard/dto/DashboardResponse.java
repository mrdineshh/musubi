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

    // ── Campaigns (only for users who may view campaigns) ─────────────────────
    private CampaignStatsDto campaigns;

    // ── Common: Pipeline & Activity ──────────────────────────────────────────
    private List<StageMetricDto> dealsByStage;
    private List<StageMetricDto> dealValueByStage;
    private List<TypeCountDto> activitiesByType;
    private List<TimeSeriesPointDto> activitiesOverTime;

    // ── Email charts (Super Admin) ────────────────────────────────────────────
    private List<DirectionCountDto> sentVsReceivedEmails;
    private List<EmailTimeSeriesPointDto> emailActivityOverTime;

    // ── Organization Record Creation (Admin, Super Admin) ─────────────────────
    private List<TimeSeriesPointDto> companiesCreatedOverTime;
    private List<TimeSeriesPointDto> contactsCreatedOverTime;
    private List<TimeSeriesPointDto> dealsCreatedOverTime;

    // ── Personal Record Creation: "Created by Me" (Sales Rep, Sales Manager) ──
    private List<TimeSeriesPointDto> companiesCreatedByMeOverTime;
    private List<TimeSeriesPointDto> contactsCreatedByMeOverTime;
    private List<TimeSeriesPointDto> dealsCreatedByMeOverTime;

    // ── Viewer Specific Visualizations ───────────────────────────────────────
    private List<BreakdownMetricDto> contactsByLifecycleStage;
    private List<BreakdownMetricDto> companiesByIndustry;

    // ── Role Breakdowns (Admin, Super Admin) ──────────────────────────────────
    private List<BreakdownMetricDto> usersByRole;
    private List<BreakdownMetricDto> activitiesByRole;
    private List<BreakdownMetricDto> companiesCreatedByRole;
    private List<BreakdownMetricDto> contactsCreatedByRole;
    private List<BreakdownMetricDto> dealsCreatedByRole;
    private List<BreakdownMetricDto> recordsCreatedByRole;

    // ── Owner / Rep & Team Breakdowns (Super Admin, Admin) ────────────────────
    private List<BreakdownMetricDto> dealsByOwner;
    private List<BreakdownMetricDto> dealValueByOwner;
    private List<BreakdownMetricDto> activitiesByOwner;
    private List<BreakdownMetricDto> recordsByTeam;
    private List<BreakdownMetricDto> dealValueByTeam;

    // ── Interactive Team Analytics (Sales Manager, Admin, Super Admin) ────────
    private List<TeamAnalyticsDto> teamAnalytics;

    // ── Metadata ──────────────────────────────────────────────────────────────
    private String dateFrom;
    private String dateTo;
    private String asOf;

    /** Current user's role name — used by frontend to render role-specific sections. */
    private String userRole;

    /** Human-readable scope explanation shown in the dashboard banner. */
    private String dataScopeNotice;
}

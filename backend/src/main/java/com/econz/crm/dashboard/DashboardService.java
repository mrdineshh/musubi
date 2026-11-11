package com.econz.crm.dashboard;

import com.econz.crm.campaign.CampaignReportService;
import com.econz.crm.campaign.CampaignStatus;
import com.econz.crm.dashboard.dto.*;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.team.Team;
import com.econz.crm.team.TeamRepository;
import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.Collections;
import java.util.List;

@Service
@RequiredArgsConstructor
@Slf4j
public class DashboardService {

    private final DashboardQueryService queryService;
    private final RbacService rbacService;
    private final TeamRepository teamRepository;
    private final CampaignReportService campaignReportService;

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

        String userRole = currentUser.getRole() != null ? currentUser.getRole().getName().toUpperCase() : "UNKNOWN";

        log.info("Loading role-based dashboard: user={} role={} from={} to={}",
                currentUser.getEmail(), userRole, effectiveFrom, effectiveTo);

        // ── 1. Common KPIs (All 5 Roles, Visibility-Scoped) ───────────────────
        // Deal figures are only for people who may see deals; a Marketing user gets companies and contacts only.
        boolean seesDeals = rbacService.hasPermission(currentUser, "deal.view");
        DashboardKpisDto kpis = queryService.computeKpis(currentUser);
        if (!seesDeals) {
            kpis = DashboardKpisDto.builder()
                    .totalCompanies(kpis.getTotalCompanies())
                    .totalContacts(kpis.getTotalContacts())
                    .totalDealValue(java.math.BigDecimal.ZERO).totalTopLine(java.math.BigDecimal.ZERO)
                    .totalBottomLine(java.math.BigDecimal.ZERO).averageDealValue(java.math.BigDecimal.ZERO)
                    .build();
        }

        // ── 2. Common Pipeline Charts ─────────────────────────────────────────
        List<StageMetricDto> stageMetrics = seesDeals
                ? queryService.computeDealsByStage(effectiveFrom, effectiveTo, currentUser) : List.of();

        // ── 3. Common Activity Over Time ──────────────────────────────────────
        List<TimeSeriesPointDto> actOverTime = queryService.computeActivitiesOverTime(effectiveFrom, effectiveTo, currentUser);

        // Initialize role-specific fields
        List<TypeCountDto> actByType = null;
        List<DirectionCountDto> emailsByDir = null;
        List<EmailTimeSeriesPointDto> emailOverTime = null;

        List<TimeSeriesPointDto> compOverTime = null;
        List<TimeSeriesPointDto> contOverTime = null;
        List<TimeSeriesPointDto> dealsOverTime = null;

        List<TimeSeriesPointDto> compCreatedByMe = null;
        List<TimeSeriesPointDto> contCreatedByMe = null;
        List<TimeSeriesPointDto> dealsCreatedByMe = null;

        List<BreakdownMetricDto> contactsByLifecycleStage = null;
        List<BreakdownMetricDto> companiesByIndustry = null;

        List<BreakdownMetricDto> dealsByOwner = null;
        List<BreakdownMetricDto> dealValueByOwner = null;
        List<BreakdownMetricDto> activitiesByOwner = null;
        List<BreakdownMetricDto> dealValueByTeam = null;

        List<BreakdownMetricDto> usersByRole = null;
        List<BreakdownMetricDto> activitiesByRole = null;
        List<BreakdownMetricDto> compByRole = null;
        List<BreakdownMetricDto> contByRole = null;
        List<BreakdownMetricDto> dealsByRole = null;
        List<BreakdownMetricDto> recordsCreatedByRole = null;

        List<TeamAnalyticsDto> teamAnalytics = null;

        switch (userRole) {
            case "SUPER_ADMIN" -> {
                // Activity & Email
                actByType = queryService.computeActivitiesByType(effectiveFrom, effectiveTo, currentUser);
                emailOverTime = queryService.computeEmailActivityOverTime(effectiveFrom, effectiveTo, currentUser);

                // Org Record Creation Over Time
                compOverTime = queryService.computeCompaniesOverTime(effectiveFrom, effectiveTo, currentUser);
                contOverTime = queryService.computeContactsOverTime(effectiveFrom, effectiveTo, currentUser);
                dealsOverTime = queryService.computeDealsOverTime(effectiveFrom, effectiveTo, currentUser);

                // Owner & Team Breakdowns
                dealsByOwner = queryService.computeDealsByOwner(effectiveFrom, effectiveTo, currentUser);
                dealValueByOwner = dealsByOwner;
                dealValueByTeam = queryService.computeDealValueByTeam(effectiveFrom, effectiveTo, currentUser);

                // Role Analytics
                usersByRole = queryService.computeUsersByRole();
                activitiesByRole = queryService.computeActivitiesByRole(effectiveFrom, effectiveTo);
                compByRole = queryService.computeCompaniesCreatedByRole(effectiveFrom, effectiveTo);
                contByRole = queryService.computeContactsCreatedByRole(effectiveFrom, effectiveTo);
                dealsByRole = queryService.computeDealsCreatedByRole(effectiveFrom, effectiveTo);
                recordsCreatedByRole = queryService.computeRecordsCreatedByRole(effectiveFrom, effectiveTo);

                // Interactive Team Creation Analytics (all active teams)
                List<Team> allActiveTeams = teamRepository.findAllActive();
                teamAnalytics = queryService.computeTeamAnalytics(allActiveTeams, effectiveFrom, effectiveTo, currentUser);
            }

            case "ADMIN" -> {
                // Activity & Email
                actByType = queryService.computeActivitiesByType(effectiveFrom, effectiveTo, currentUser);
                emailOverTime = queryService.computeEmailActivityOverTime(effectiveFrom, effectiveTo, currentUser);

                // Org Record Creation Over Time
                compOverTime = queryService.computeCompaniesOverTime(effectiveFrom, effectiveTo, currentUser);
                contOverTime = queryService.computeContactsOverTime(effectiveFrom, effectiveTo, currentUser);
                dealsOverTime = queryService.computeDealsOverTime(effectiveFrom, effectiveTo, currentUser);

                // Owner & Team Breakdowns
                dealsByOwner = queryService.computeDealsByOwner(effectiveFrom, effectiveTo, currentUser);
                dealValueByOwner = dealsByOwner;
                dealValueByTeam = queryService.computeDealValueByTeam(effectiveFrom, effectiveTo, currentUser);

                // Role Analytics
                usersByRole = queryService.computeUsersByRole();
                compByRole = queryService.computeCompaniesCreatedByRole(effectiveFrom, effectiveTo);
                contByRole = queryService.computeContactsCreatedByRole(effectiveFrom, effectiveTo);
                dealsByRole = queryService.computeDealsCreatedByRole(effectiveFrom, effectiveTo);
                recordsCreatedByRole = queryService.computeRecordsCreatedByRole(effectiveFrom, effectiveTo);

                // Interactive Team Creation Analytics (all active teams)
                List<Team> allActiveTeams = teamRepository.findAllActive();
                teamAnalytics = queryService.computeTeamAnalytics(allActiveTeams, effectiveFrom, effectiveTo, currentUser);
            }

            case "SALES_MANAGER" -> {
                // Personal Record Creation ("Created by Me")
                compCreatedByMe = queryService.computeCompaniesCreatedByMeOverTime(effectiveFrom, effectiveTo, currentUser);
                contCreatedByMe = queryService.computeContactsCreatedByMeOverTime(effectiveFrom, effectiveTo, currentUser);
                dealsCreatedByMe = queryService.computeDealsCreatedByMeOverTime(effectiveFrom, effectiveTo, currentUser);

                // Team Performance Analytics (Active teams where this manager is manager OR member)
                List<Team> managedTeams = teamRepository.findActiveByManagerId(currentUser.getId(), null);
                List<Team> memberTeams = teamRepository.findActiveTeamsForUser(currentUser.getId(), null);
                java.util.Set<java.util.UUID> seenTeamIds = new java.util.HashSet<>();
                List<Team> distinctTeams = new java.util.ArrayList<>();
                for (Team t : managedTeams) {
                    if (seenTeamIds.add(t.getId())) {
                        distinctTeams.add(t);
                    }
                }
                for (Team t : memberTeams) {
                    if (seenTeamIds.add(t.getId())) {
                        distinctTeams.add(t);
                    }
                }
                teamAnalytics = queryService.computeTeamAnalytics(distinctTeams, effectiveFrom, effectiveTo, currentUser);
            }

            case "SALES_REPRESENTATIVE" -> {
                // Personal Record Creation ("Created by Me")
                compCreatedByMe = queryService.computeCompaniesCreatedByMeOverTime(effectiveFrom, effectiveTo, currentUser);
                contCreatedByMe = queryService.computeContactsCreatedByMeOverTime(effectiveFrom, effectiveTo, currentUser);
                dealsCreatedByMe = queryService.computeDealsCreatedByMeOverTime(effectiveFrom, effectiveTo, currentUser);
            }

            case "MARKETING" -> {
                // Contacts and companies only (what they created, lifecycle, industry); the rest of their page is campaigns.
                compCreatedByMe = queryService.computeCompaniesCreatedByMeOverTime(effectiveFrom, effectiveTo, currentUser);
                contCreatedByMe = queryService.computeContactsCreatedByMeOverTime(effectiveFrom, effectiveTo, currentUser);
                contactsByLifecycleStage = queryService.computeContactsByLifecycleStage(effectiveFrom, effectiveTo, currentUser);
                companiesByIndustry = queryService.computeCompaniesByIndustry(effectiveFrom, effectiveTo, currentUser);
            }

            case "REVOPS", "REVOPS_ADMIN" -> {
                // Companies, contacts and deals: what they created, lifecycle and industry.
                compCreatedByMe = queryService.computeCompaniesCreatedByMeOverTime(effectiveFrom, effectiveTo, currentUser);
                contCreatedByMe = queryService.computeContactsCreatedByMeOverTime(effectiveFrom, effectiveTo, currentUser);
                dealsCreatedByMe = queryService.computeDealsCreatedByMeOverTime(effectiveFrom, effectiveTo, currentUser);
                contactsByLifecycleStage = queryService.computeContactsByLifecycleStage(effectiveFrom, effectiveTo, currentUser);
                companiesByIndustry = queryService.computeCompaniesByIndustry(effectiveFrom, effectiveTo, currentUser);
            }

            case "VIEWER" -> {
                // Viewer General Visualizations
                actByType = queryService.computeActivitiesByType(effectiveFrom, effectiveTo, currentUser);
                contactsByLifecycleStage = queryService.computeContactsByLifecycleStage(effectiveFrom, effectiveTo, currentUser);
                companiesByIndustry = queryService.computeCompaniesByIndustry(effectiveFrom, effectiveTo, currentUser);
            }

            default -> {
                log.warn("Unrecognized role: {}", userRole);
            }
        }

        String scopeNotice = buildScopeNotice(userRole);
        CampaignStatsDto campaignStats = campaignStats(currentUser);

        return DashboardResponse.builder()
                .kpis(kpis)
                .campaigns(campaignStats)
                .dealsByStage(stageMetrics)
                .dealValueByStage(stageMetrics)
                .activitiesOverTime(actOverTime)
                .activitiesByType(actByType)
                .sentVsReceivedEmails(emailsByDir)
                .emailActivityOverTime(emailOverTime)
                // Org Record Creation
                .companiesCreatedOverTime(compOverTime)
                .contactsCreatedOverTime(contOverTime)
                .dealsCreatedOverTime(dealsOverTime)
                // Personal Record Creation ("Created by Me")
                .companiesCreatedByMeOverTime(compCreatedByMe)
                .contactsCreatedByMeOverTime(contCreatedByMe)
                .dealsCreatedByMeOverTime(dealsCreatedByMe)
                // Viewer Specific
                .contactsByLifecycleStage(contactsByLifecycleStage)
                .companiesByIndustry(companiesByIndustry)
                // Role Analytics
                .usersByRole(usersByRole)
                .activitiesByRole(activitiesByRole)
                .companiesCreatedByRole(compByRole)
                .contactsCreatedByRole(contByRole)
                .dealsCreatedByRole(dealsByRole)
                .recordsCreatedByRole(recordsCreatedByRole)
                // Owner & Team
                .dealsByOwner(dealsByOwner)
                .dealValueByOwner(dealValueByOwner)
                .activitiesByOwner(activitiesByOwner)
                .dealValueByTeam(dealValueByTeam)
                // Team Analytics
                .teamAnalytics(teamAnalytics)
                // Metadata
                .dateFrom(effectiveFrom.format(ISO_FMT))
                .dateTo(effectiveTo.format(ISO_FMT))
                .asOf(LocalDateTime.now().format(AS_OF_FMT))
                .userRole(userRole)
                .dataScopeNotice(scopeNotice)
                .build();
    }

    /** Campaign totals for people who may view campaigns; null for everyone else, so the dashboard hides the section. */
    private CampaignStatsDto campaignStats(User user) {
        if (!rbacService.hasPermission(user, "campaign.view")) return null;
        List<CampaignReportService.Row> rows = campaignReportService.rows(user);
        long active = rows.stream().filter(r -> r.campaign().getStatus() == CampaignStatus.ACTIVE).count();
        long sent = rows.stream().mapToLong(CampaignReportService.Row::sent).sum();
        long opened = rows.stream().mapToLong(CampaignReportService.Row::opened).sum();
        long clicked = rows.stream().mapToLong(CampaignReportService.Row::clicked).sum();
        long replied = rows.stream().mapToLong(CampaignReportService.Row::replied).sum();
        long unsubscribed = rows.stream().mapToLong(CampaignReportService.Row::unsubscribed).sum();
        List<CampaignStatsDto.Item> top = rows.stream()
                .filter(r -> r.sent() > 0)
                .sorted(java.util.Comparator.comparingLong(CampaignReportService.Row::sent).reversed())
                .limit(6)
                .map(r -> new CampaignStatsDto.Item(r.campaign().getId().toString(), r.campaign().getName(),
                        r.campaign().getStatus().name(), r.sent(), r.opened(), r.replied(),
                        r.sent() == 0 ? null : (double) r.opened() / r.sent()))
                .toList();
        return new CampaignStatsDto(rows.size(), active, sent, opened, clicked, replied, unsubscribed,
                sent == 0 ? null : (double) opened / sent, sent == 0 ? null : (double) replied / sent, top);
    }

    private String buildScopeNotice(String roleName) {
        if (roleName == null) return "Dashboard data is based on the records you have access to.";
        return switch (roleName.toUpperCase()) {
            case "SUPER_ADMIN" ->
                "You have organization-wide system access. Metrics reflect the complete CRM dataset available to your role.";
            case "ADMIN" ->
                "You have organization-wide operational access. Dashboard metrics and visualizations reflect all accessible CRM records and activities.";
            case "SALES_MANAGER" ->
                "Manager Dashboard. Metrics reflect records within your visibility scope and active managed teams.";
            case "SALES_REPRESENTATIVE" ->
                "Sales Representative Dashboard. Metrics and personal creation analytics reflect your assigned pipeline and activity.";
            case "MARKETING" ->
                "Marketing Dashboard. Metrics reflect all companies and contacts, and campaign results.";
            case "REVOPS", "REVOPS_ADMIN" ->
                "RevOps Dashboard. Metrics reflect all companies, contacts and deals.";
            case "VIEWER" ->
                "Viewer Dashboard. Metrics and distribution analytics reflect read-only records within your visibility scope.";
            default ->
                "Dashboard data is based on your role, permissions, and record visibility settings. Only records you are authorized to access are included in these metrics and visualizations.";
        };
    }
}

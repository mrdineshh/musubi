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

        log.info("Loading dashboard metrics: user={} from={} to={}",
                currentUser.getEmail(), effectiveFrom, effectiveTo);

        // 1. Current-State KPIs (Accessible CRM data)
        DashboardKpisDto kpis = queryService.computeKpis(currentUser);

        // 2. Deals by Stage & Deal Value by Stage
        List<StageMetricDto> stageMetrics = queryService.computeDealsByStage(effectiveFrom, effectiveTo, currentUser);

        // 3. Time Series Growth (Companies, Contacts, Deals)
        List<TimeSeriesPointDto> compOverTime = queryService.computeCompaniesOverTime(effectiveFrom, effectiveTo, currentUser);
        List<TimeSeriesPointDto> contOverTime = queryService.computeContactsOverTime(effectiveFrom, effectiveTo, currentUser);
        List<TimeSeriesPointDto> dealsOverTime = queryService.computeDealsOverTime(effectiveFrom, effectiveTo, currentUser);

        // 4. Activities by Type & Activities Over Time
        List<TypeCountDto> actByType = queryService.computeActivitiesByType(effectiveFrom, effectiveTo, currentUser);
        List<TimeSeriesPointDto> actOverTime = queryService.computeActivitiesOverTime(effectiveFrom, effectiveTo, currentUser);

        // 5. Emails (Sent vs Received & Email Activity Over Time)
        List<DirectionCountDto> emailsByDir = queryService.computeSentVsReceivedEmails(effectiveFrom, effectiveTo, currentUser);
        List<EmailTimeSeriesPointDto> emailOverTime = queryService.computeEmailActivityOverTime(effectiveFrom, effectiveTo, currentUser);

        return DashboardResponse.builder()
                .kpis(kpis)
                .dealsByStage(stageMetrics)
                .dealValueByStage(stageMetrics) // stageMetrics contains both count and totalAmount
                .companiesCreatedOverTime(compOverTime)
                .contactsCreatedOverTime(contOverTime)
                .dealsCreatedOverTime(dealsOverTime)
                .activitiesByType(actByType)
                .activitiesOverTime(actOverTime)
                .sentVsReceivedEmails(emailsByDir)
                .emailActivityOverTime(emailOverTime)
                .dateFrom(effectiveFrom.format(ISO_FMT))
                .dateTo(effectiveTo.format(ISO_FMT))
                .asOf(LocalDateTime.now().format(AS_OF_FMT))
                .dataScopeNotice("Dashboard data is based on the records you have access to.")
                .build();
    }
}

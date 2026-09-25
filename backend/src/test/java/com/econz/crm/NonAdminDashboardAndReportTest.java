package com.econz.crm;

import com.econz.crm.dashboard.DashboardService;
import com.econz.crm.dashboard.dto.DashboardResponse;
import com.econz.crm.report.ReportService;
import com.econz.crm.report.dto.ReportFilterRequest;
import com.econz.crm.report.dto.ReportResponse;
import com.econz.crm.user.User;
import com.econz.crm.user.UserRepository;
import com.econz.crm.user.UserVisibilityConfig;
import com.econz.crm.user.UserVisibilityConfigRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ContextConfiguration;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
@ContextConfiguration(initializers = CrmApplicationTests.EnvInitializer.class)
public class NonAdminDashboardAndReportTest {

    @Autowired
    private DashboardService dashboardService;

    @Autowired
    private ReportService reportService;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private UserVisibilityConfigRepository visibilityConfigRepository;

    @Test
    @DisplayName("Non-admin user (Vaishnavi / SALES_REP) can load dashboard without errors")
    @Transactional
    void testNonAdminUserDashboard() {
        // Find Vaishnavi or any non-admin user
        User user = userRepository.findByEmail("vaishnavi.n@econz.net")
                .orElseGet(() -> userRepository.findAll().stream()
                        .filter(u -> u.getRole() != null && "SALES_REPRESENTATIVE".equalsIgnoreCase(u.getRole().getName()))
                        .findFirst()
                        .orElseThrow(() -> new IllegalStateException("No SALES_REP user found")));

        assertNotNull(user, "Test user must exist");

        // Ensure visibility config has canSeeAll=false, canSeeTeam=true
        UserVisibilityConfig cfg = visibilityConfigRepository.findByUserId(user.getId())
                .orElseGet(() -> UserVisibilityConfig.builder()
                        .userId(user.getId())
                        .canSeeAll(false)
                        .canSeeOwned(true)
                        .canSeeCreated(true)
                        .canSeeShared(true)
                        .canSeeTeam(true)
                        .build());
        cfg.setCanSeeAll(false);
        cfg.setCanSeeTeam(true);
        visibilityConfigRepository.save(cfg);

        // Execute Dashboard
        DashboardResponse response = dashboardService.getDashboardData(
                LocalDate.now().minusDays(30), LocalDate.now(), user);

        assertNotNull(response, "Dashboard response must not be null");
        assertNotNull(response.getKpis(), "KPIs must not be null");
        assertNotNull(response.getDealsByStage(), "Deals by stage must not be null");
        assertNotNull(response.getCompaniesCreatedOverTime(), "Companies over time must not be null");
        assertNotNull(response.getContactsCreatedOverTime(), "Contacts over time must not be null");
        assertNotNull(response.getDealsCreatedOverTime(), "Deals over time must not be null");
        assertNotNull(response.getActivitiesByType(), "Activities by type must not be null");
        assertNotNull(response.getActivitiesOverTime(), "Activities over time must not be null");
        assertNotNull(response.getSentVsReceivedEmails(), "Emails sent/received must not be null");
        assertNotNull(response.getEmailActivityOverTime(), "Email over time must not be null");

        // Execute Reports
        ReportResponse dealPipeline = reportService.getPredefinedReport(
                ReportFilterRequest.builder().reportKey("deal-pipeline").build(), user);
        assertNotNull(dealPipeline, "Deal pipeline report must not be null");

        ReportResponse compIndustry = reportService.getPredefinedReport(
                ReportFilterRequest.builder().reportKey("companies-by-industry").build(), user);
        assertNotNull(compIndustry, "Companies by industry report must not be null");

        ReportResponse contLifecycle = reportService.getPredefinedReport(
                ReportFilterRequest.builder().reportKey("contacts-by-lifecycle-stage").build(), user);
        assertNotNull(contLifecycle, "Contacts by lifecycle report must not be null");

        ReportResponse actType = reportService.getPredefinedReport(
                ReportFilterRequest.builder().reportKey("activities-by-type").build(), user);
        assertNotNull(actType, "Activities by type report must not be null");
    }
}

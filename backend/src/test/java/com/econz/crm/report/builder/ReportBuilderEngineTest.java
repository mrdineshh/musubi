package com.econz.crm.report.builder;

import com.econz.crm.campaign.Campaign;
import com.econz.crm.campaign.CampaignReportService;
import com.econz.crm.campaign.CampaignStatus;
import com.econz.crm.common.exception.ForbiddenException;
import com.econz.crm.deal.Deal;
import com.econz.crm.property.CustomPropertyRepository;
import com.econz.crm.property.CustomPropertyValueRepository;
import com.econz.crm.report.ReportQueryService;
import com.econz.crm.report.dto.ReportExportData;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class ReportBuilderEngineTest {

    private ReportBuilderEngine engine;
    private CampaignReportService campaignReports;
    private RbacService rbac;
    private final User admin = User.builder().id(UUID.randomUUID()).name("Admin").email("a@x.com").build();

    @BeforeEach
    void setUp() {
        CustomPropertyRepository cpRepo = mock(CustomPropertyRepository.class);
        when(cpRepo.findByEntityTypeAndIsActiveTrueOrderByCreatedAtAsc(any())).thenReturn(List.of());
        ReportQueryService query = mock(ReportQueryService.class);
        when(query.queryDeals(any(), any())).thenReturn(List.of(
                deal("Alpha", "Lead", "100", LocalDateTime.of(2026, 1, 10, 9, 0)),
                deal("Beta", "Lead", "300", LocalDateTime.of(2026, 1, 20, 9, 0)),
                deal("Gamma", "Closed Won", "600", LocalDateTime.of(2026, 2, 5, 9, 0)),
                deal("Delta", null, null, LocalDateTime.of(2026, 3, 1, 9, 0))));
        campaignReports = mock(CampaignReportService.class);
        rbac = mock(RbacService.class);
        when(rbac.hasPermission(any(), eq("deal.view"))).thenReturn(true);
        engine = new ReportBuilderEngine(query, new ReportFieldCatalog(cpRepo), cpRepo, mock(CustomPropertyValueRepository.class),
                campaignReports, rbac);
    }

    private static Deal deal(String name, String stage, String amount, LocalDateTime created) {
        Deal d = new Deal();
        d.setDealName(name);
        d.setDealStage(stage);
        d.setAmount(amount == null ? null : new BigDecimal(amount));
        d.setCreatedAt(created);
        d.setId(UUID.randomUUID());
        return d;
    }

    private ReportDefinition def() {
        ReportDefinition d = new ReportDefinition();
        d.setObject("DEALS");
        return d;
    }

    private static ReportDefinition.Metric metric(String field, String agg) {
        ReportDefinition.Metric m = new ReportDefinition.Metric();
        m.setField(field);
        m.setAgg(agg);
        return m;
    }

    private static ReportDefinition.GroupBy group(String field, String granularity) {
        ReportDefinition.GroupBy g = new ReportDefinition.GroupBy();
        g.setField(field);
        g.setGranularity(granularity);
        return g;
    }

    private static ReportDefinition.FilterGroup filter(String field, String op, String value) {
        ReportDefinition.Condition c = new ReportDefinition.Condition();
        c.setField(field);
        c.setOp(op);
        c.setValue(value);
        ReportDefinition.FilterGroup g = new ReportDefinition.FilterGroup();
        g.setConditions(List.of(c));
        return g;
    }

    @Test
    void detailReportUsesRequestedColumnsAndTotals() {
        ReportDefinition d = def();
        d.setColumns(List.of("dealName", "amount"));
        d.setSortKey("amount");
        d.setSortDirection("desc");

        BuilderResult r = engine.run(d, admin);

        assertEquals("DETAIL", r.mode());
        assertEquals(2, r.columns().size());
        assertEquals(4, r.totalRows());
        assertEquals("Gamma", r.rows().get(0).get("dealName"));
        assertEquals("Delta", r.rows().get(3).get("dealName"), "empty values stay last");
        assertEquals(new BigDecimal("1000"), r.totals().get("amount"));
    }

    @Test
    void summaryGroupsByStageWithSeveralMetrics() {
        ReportDefinition d = def();
        d.setGroupBy(List.of(group("dealStage", null)));
        d.setMetrics(List.of(metric(null, "COUNT"), metric("amount", "SUM"), metric("amount", "AVG")));

        BuilderResult r = engine.run(d, admin);

        assertEquals("SUMMARY", r.mode());
        assertEquals(3, r.rows().size());
        Map<String, Object> top = r.rows().get(0);
        assertEquals("Lead", top.get("group_0"), "largest group first by default");
        Map<String, Object> lead = r.rows().stream().filter(x -> "Lead".equals(x.get("group_0"))).findFirst().orElseThrow();
        assertEquals(2L, lead.get("metric_0"));
        assertEquals(new BigDecimal("400"), lead.get("metric_1"));
        assertEquals(new BigDecimal("200.00"), lead.get("metric_2"));
        assertNotNull(r.chart());
        assertEquals(3, r.chart().series().size());
        assertEquals(4L, r.totals().get("metric_0"));
    }

    @Test
    void timeBucketsAreOrderedChronologically() {
        ReportDefinition d = def();
        d.setGroupBy(List.of(group("createdAt", "MONTH")));
        d.setMetrics(List.of(metric("amount", "SUM")));

        BuilderResult r = engine.run(d, admin);

        assertEquals(List.of("Jan 2026", "Feb 2026", "Mar 2026"),
                r.rows().stream().map(x -> (String) x.get("group_0")).toList());
    }

    @Test
    void filtersCombineAndOrOr() {
        ReportDefinition d = def();
        d.setColumns(List.of("dealName"));
        ReportDefinition.FilterGroup g1 = filter("amount", "GTE", "500");
        ReportDefinition.FilterGroup g2 = filter("dealName", "STARTS_WITH", "alp");
        d.setFilters(List.of(g1, g2));

        BuilderResult r = engine.run(d, admin);

        assertEquals(List.of("Alpha", "Gamma"),
                r.rows().stream().map(x -> (String) x.get("dealName")).sorted().toList());
        assertEquals(2, r.recordCount());
    }

    @Test
    void emptyChecksAndDateRangeApply() {
        ReportDefinition d = def();
        d.setColumns(List.of("dealName"));
        d.setFilters(List.of(filter("dealStage", "IS_EMPTY", null)));
        assertEquals(1, engine.run(d, admin).totalRows());

        ReportDefinition range = def();
        range.setColumns(List.of("dealName"));
        range.setDatePreset("CUSTOM");
        range.setDateFrom("2026-01-15");
        range.setDateTo("2026-02-28");
        assertEquals(2, engine.run(range, admin).totalRows());
    }

    @Test
    void rejectsUnknownFieldsAndBadCalculations() {
        ReportDefinition unknown = def();
        unknown.setColumns(List.of("nope"));
        assertThrows(IllegalArgumentException.class, () -> engine.run(unknown, admin));

        ReportDefinition badAgg = def();
        badAgg.setMetrics(List.of(metric("dealName", "SUM")));
        assertThrows(IllegalArgumentException.class, () -> engine.run(badAgg, admin));

        ReportDefinition badOp = def();
        badOp.setFilters(List.of(filter("amount", "CONTAINS", "1")));
        assertThrows(IllegalArgumentException.class, () -> engine.run(badOp, admin));
    }

    @Test
    void exportFormatsValuesAndAppendsTotalsRow() {
        ReportDefinition d = def();
        d.setGroupBy(List.of(group("dealStage", null)));
        d.setMetrics(List.of(metric("amount", "SUM")));

        ReportExportData out = engine.export(d, admin);

        assertEquals(List.of("Deal Stage", "Total Amount"), out.getHeaders());
        List<Object> totals = out.getData().get(out.getData().size() - 1);
        assertEquals("Total", totals.get(0));
        assertTrue(String.valueOf(totals.get(1)).contains("1,000"));
    }

    // ─── Campaigns ─────────────────────────────────────────────────────────────

    private CampaignReportService.Row campaignRow(String name, long sent, long opened, long replied) {
        Campaign c = new Campaign();
        c.setId(UUID.randomUUID());
        c.setName(name);
        c.setStatus(CampaignStatus.ACTIVE);
        c.setOwner(admin);
        return new CampaignReportService.Row(c, 10, 2, sent, opened, 0, replied, 1);
    }

    @Test
    void campaignReportListsCampaignsWithRatesAndLeavesTheRateEmptyWhenNothingWasSent() {
        when(rbac.hasPermission(any(), eq("campaign.view"))).thenReturn(true);
        when(campaignReports.rows(any())).thenReturn(List.of(campaignRow("Launch", 8, 4, 2), campaignRow("Draft", 0, 0, 0)));
        ReportDefinition d = new ReportDefinition();
        d.setObject("CAMPAIGNS");
        d.setColumns(List.of("name", "sent", "openRate", "replyRate"));
        d.setSortKey("sent");
        d.setSortDirection("desc");

        BuilderResult r = engine.run(d, admin);

        assertEquals(2, r.totalRows());
        Map<String, Object> launch = r.rows().get(0);
        assertEquals("Launch", launch.get("name"));
        assertEquals(0, new BigDecimal("50.0").compareTo((BigDecimal) launch.get("openRate")));
        assertEquals(0, new BigDecimal("25.0").compareTo((BigDecimal) launch.get("replyRate")));
        assertNull(r.rows().get(1).get("openRate"), "no emails sent: the rate is empty, not 0%");
        assertEquals("campaign", launch.get("_kind"));
        assertEquals(0, new BigDecimal("8").compareTo((BigDecimal) r.totals().get("sent")));
        assertNull(r.totals().get("openRate"), "percentages are not added up in the total row");
    }

    @Test
    void campaignSummaryProducesAChart() {
        when(rbac.hasPermission(any(), eq("campaign.view"))).thenReturn(true);
        when(campaignReports.rows(any())).thenReturn(List.of(campaignRow("Launch", 8, 4, 2), campaignRow("Promo", 5, 1, 0)));
        ReportDefinition d = new ReportDefinition();
        d.setObject("CAMPAIGNS");
        d.setGroupBy(List.of(group("name", null)));
        d.setMetrics(List.of(metric("sent", "SUM"), metric("opened", "SUM")));

        BuilderResult r = engine.run(d, admin);

        assertNotNull(r.chart());
        assertEquals(List.of("Launch", "Promo"), r.chart().labels());
        assertEquals(2, r.chart().series().size());
    }

    @Test
    void campaignReportsNeedThePermissionToViewCampaigns() {
        when(rbac.hasPermission(any(), eq("campaign.view"))).thenReturn(false);
        ReportDefinition d = new ReportDefinition();
        d.setObject("CAMPAIGNS");

        assertThrows(ForbiddenException.class, () -> engine.run(d, admin));
        assertTrue(engine.metadata(admin).objects().stream().noneMatch(o -> o.key().equals("CAMPAIGNS")));

        when(rbac.hasPermission(any(), eq("campaign.view"))).thenReturn(true);
        assertTrue(engine.metadata(admin).objects().stream().anyMatch(o -> o.key().equals("CAMPAIGNS")));
    }
}

package com.econz.crm.home;

import com.econz.crm.contract.ContractCurrency;
import com.econz.crm.home.HomeFigures.DealRow;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

class HomeFiguresTest {

    private static final LocalDate TODAY = LocalDate.of(2026, 12, 8);
    private static final LocalDateTime NOW = LocalDateTime.of(2026, 12, 8, 6, 0);
    private static final Map<ContractCurrency, BigDecimal> RATES = Map.of(ContractCurrency.USD, new BigDecimal("85"));
    private static final UUID OWNER = UUID.randomUUID();

    private static DealRow deal(String stage, String amount, String currency, LocalDate close, LocalDateTime created) {
        return new DealRow(UUID.randomUUID(), "Deal", amount == null ? null : new BigDecimal(amount), currency, stage, close,
                OWNER, "Ravi", created, null, null, "Acme");
    }

    private static DealRow open(String amount, LocalDate close) {
        return deal("Proposal", amount, "INR", close, NOW.minusDays(60));
    }

    @Test
    void stalledNeedsAnOldOpenDealWithNothingRecent() {
        DealRow d = open("100", TODAY.plusDays(10));
        assertThat(HomeFigures.isStalled(d, null, 14, NOW)).isTrue();
        assertThat(HomeFigures.isStalled(d, NOW.minusDays(15), 14, NOW)).isTrue();
        assertThat(HomeFigures.isStalled(d, NOW.minusDays(3), 14, NOW)).isFalse();

        DealRow fresh = deal("Lead", "100", "INR", null, NOW.minusDays(5));
        assertThat(HomeFigures.isStalled(fresh, null, 14, NOW)).as("created 5 days ago").isFalse();

        DealRow won = deal("Closed Won", "100", "INR", TODAY, NOW.minusDays(90));
        assertThat(HomeFigures.isStalled(won, null, 14, NOW)).as("closed deals never stall").isFalse();
    }

    @Test
    void pastDueIsOpenAndBeforeToday() {
        assertThat(HomeFigures.isPastDue(open("1", TODAY.minusDays(1)), TODAY)).isTrue();
        assertThat(HomeFigures.isPastDue(open("1", TODAY), TODAY)).isFalse();
        assertThat(HomeFigures.isPastDue(open("1", null), TODAY)).isFalse();
        assertThat(HomeFigures.isPastDue(deal("Closed Lost", "1", "INR", TODAY.minusDays(9), NOW), TODAY)).isFalse();
    }

    @Test
    void currencyWithoutRateIsLeftOutAndReported() {
        Set<String> missing = new HashSet<>();
        assertThat(HomeFigures.inr(deal("Lead", "10", "USD", null, NOW), RATES, missing)).isEqualByComparingTo("850");
        assertThat(HomeFigures.inr(deal("Lead", "10", "AED", null, NOW), RATES, missing)).isNull();
        assertThat(HomeFigures.inr(deal("Lead", "10", "XYZ", null, NOW), RATES, missing)).isNull();
        assertThat(HomeFigures.inr(deal("Lead", "10", null, null, NOW), RATES, missing)).isEqualByComparingTo("10");
        assertThat(missing).containsExactlyInAnyOrder("AED", "XYZ");
    }

    @Test
    void summaryCountsThisMonthQuarterAndPastDates() {
        List<DealRow> deals = List.of(
                open("1000", TODAY.plusDays(5)),                                          // closing this month
                open("500", TODAY.minusDays(2)),                                          // closing this month, past date
                open("300", TODAY.plusMonths(2)),                                         // later
                deal("Closed Won", "2000", "INR", TODAY.minusDays(3), NOW.minusDays(50)),  // won this month, this quarter
                deal("Closed Won", "800", "INR", LocalDate.of(2026, 11, 20), NOW.minusDays(80)), // won last month, this quarter
                deal("Closed Lost", "900", "INR", LocalDate.of(2026, 10, 5), NOW.minusDays(90)), // lost this quarter
                deal("Closed Won", "700", "INR", LocalDate.of(2026, 8, 1), NOW.minusDays(200)),  // last quarter
                deal("Closed Lost", "1", "INR", LocalDate.of(2026, 9, 1), NOW.minusDays(200)),
                deal("Closed Lost", "1", "INR", LocalDate.of(2026, 7, 1), NOW.minusDays(200)));
        HomeFigures.Summary s = HomeFigures.summarise(deals, TODAY, RATES, Map.of(), 14, NOW);

        assertThat(s.openCount()).isEqualTo(3);
        assertThat(s.openValue()).isEqualByComparingTo("1800");
        assertThat(s.closingCount()).isEqualTo(2);
        assertThat(s.closingValue()).isEqualByComparingTo("1500");
        assertThat(s.closingPastDue()).isEqualTo(1);
        assertThat(s.pastDueCount()).isEqualTo(1);
        assertThat(s.stalledCount()).as("no activity, all older than 14 days").isEqualTo(3);
        assertThat(s.wonThisMonth()).isEqualByComparingTo("2000");
        assertThat(s.wonLastMonth()).isEqualByComparingTo("800");
        assertThat(s.winRateQuarter()).isEqualTo(2.0 / 3);
        assertThat(s.winRateLastQuarter()).isEqualTo(1.0 / 3);
    }

    @Test
    void stagesFollowThePipelineOrder() {
        List<HomeFigures.StageBar> bars = HomeFigures.byStage(List.of(
                deal("Negotiation", "10", "INR", null, NOW), deal("Lead", "5", "INR", null, NOW),
                deal("Lead", "5", "INR", null, NOW), deal("Custom stage", "1", "INR", null, NOW),
                deal("Closed Won", "99", "INR", null, NOW)), RATES);
        assertThat(bars).extracting(HomeFigures.StageBar::stage).containsExactly("Lead", "Negotiation", "Custom stage");
        assertThat(bars.get(0).count()).isEqualTo(2);
        assertThat(bars.get(0).value()).isEqualByComparingTo("10");
    }

    @Test
    void moneyAndChanges() {
        assertThat(HomeFigures.money(new BigDecimal("4500"))).isEqualTo("₹4,500");
        assertThat(HomeFigures.money(new BigDecimal("840000"))).isEqualTo("₹8.4L");
        assertThat(HomeFigures.money(new BigDecimal("18400000"))).isEqualTo("₹1.84Cr");
        assertThat(HomeFigures.money(BigDecimal.ZERO)).isEqualTo("₹0");
        assertThat(HomeFigures.count(123456)).isEqualTo("1,23,456");
        assertThat(HomeFigures.percentChange(new BigDecimal("112"), new BigDecimal("100"))).isEqualTo("+12%");
        assertThat(HomeFigures.percentChange(new BigDecimal("90"), new BigDecimal("100"))).isEqualTo("-10%");
        assertThat(HomeFigures.percentChange(new BigDecimal("90"), BigDecimal.ZERO)).isNull();
        assertThat(HomeFigures.pointsChange(0.34, 0.31)).isEqualTo("+3 pts");
        assertThat(HomeFigures.pointsChange(0.30, 0.31)).isEqualTo("-1 pt");
        assertThat(HomeFigures.pointsChange(null, 0.31)).isNull();
    }
}

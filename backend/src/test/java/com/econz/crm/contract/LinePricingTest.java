package com.econz.crm.contract;

import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;

import static org.junit.jupiter.api.Assertions.*;

/** The price chain of the Orbit order form. Every figure here was read off Orbit's own form or a real Orbit order. */
class LinePricingTest {

    private static BigDecimal d(String v) { return new BigDecimal(v); }

    @Test
    void microsoftBusinessBasicWorksOutAsInOrbit() {
        // list 2,088, PSNB 20% -> 1,670.40; qty 2 sold at 4,000 each
        LinePricing.Result r = LinePricing.compute(d("2088"), SubscriptionPlan.M24, d("2"), d("20"), BigDecimal.ZERO, d("4000"));
        assertEquals(d("2088.00"), r.unitList());
        assertEquals(d("1670.40"), r.unitPartner());
        assertEquals(d("1670.40"), r.unitBuy());
        assertEquals(d("8000.00"), r.sell(), "Total Deal Value");
        assertEquals(d("4659.20"), r.profit());
        assertEquals(d("58.24"), r.marginPercent());
        assertEquals(d("-91.57"), r.customerDiscountPercent());

        // with a 15% Google discount on top
        LinePricing.Result g = LinePricing.compute(d("2088"), SubscriptionPlan.M24, d("2"), d("20"), d("15"), d("4000"));
        assertEquals(d("1419.84"), g.unitBuy());
        assertEquals(d("5160.32"), g.profit());
        assertEquals(d("64.50"), g.marginPercent());
    }

    @Test
    void nothingSoldYetIsALossOfTheBuyPrice() {
        // Orbit: qty 2, no selling price -> total profit -3,340.80, customer discount 100%
        LinePricing.Result r = LinePricing.compute(d("2088"), SubscriptionPlan.M24, d("2"), d("20"), BigDecimal.ZERO, BigDecimal.ZERO);
        assertEquals(d("-3340.80"), r.profit());
        assertNull(r.marginPercent());
        assertEquals(d("100.00"), r.customerDiscountPercent());
    }

    @Test
    void twoLinesFromOneOrbitForm() {
        // Business Starter, 24 months, list 3,240: 2 x 5,000 -> profit 4,816.00, 48.16%, -54.32%
        LinePricing.Result a = LinePricing.compute(d("3240"), SubscriptionPlan.M24, d("2"), d("20"), BigDecimal.ZERO, d("5000"));
        assertEquals(d("2592.00"), a.unitBuy());
        assertEquals(d("4816.00"), a.profit());
        assertEquals(d("48.16"), a.marginPercent());
        assertEquals(d("-54.32"), a.customerDiscountPercent());
        // Microsoft 365 Business Standard on Flex, list 10,440: 1 x 4,000 -> -4,352.00, -108.80%, 61.69%
        LinePricing.Result b = LinePricing.compute(d("10440"), SubscriptionPlan.FLEX, BigDecimal.ONE, d("20"), BigDecimal.ZERO, d("4000"));
        assertEquals(d("8352.00"), b.unitBuy());
        assertEquals(d("-4352.00"), b.profit());
        assertEquals(d("-108.80"), b.marginPercent());
        assertEquals(d("61.69"), b.customerDiscountPercent());
    }

    @Test
    void theAnnualValueIsTheSellOfARecurringLineAndNothingForAOneTimePurchase() {
        assertEquals(d("37680.00"), LinePricing.acv(SubscriptionPlan.M24, d("37680")));
        assertEquals(d("4550.00"), LinePricing.acv(SubscriptionPlan.FLEX, d("4550")));
        assertEquals(d("0.00"), LinePricing.acv(SubscriptionPlan.ONE_TIME, d("29000")));
    }

    @Test
    void sellingBelowTheBuyPriceGivesANegativeMargin() {
        // dpcpallc: unit buy 1,812.07 and unit sell 1,800 for 10 users
        LinePricing.Result r = LinePricing.compute(d("1812.07"), SubscriptionPlan.M12, d("10"), BigDecimal.ZERO, BigDecimal.ZERO, d("1800"));
        assertEquals(d("-120.70"), r.profit());
        assertEquals(d("-0.67"), r.marginPercent());
    }

    @Test
    void everyRecurringLineRenewsOnItsFirstAnniversary() {
        // the first anniversary of the start, the day the next term begins, for 12 and 24 months and for Flex alike
        assertEquals(LocalDate.of(2026, 9, 26), LinePricing.renewalDate(SubscriptionPlan.M24, LocalDate.of(2025, 9, 26)));
        assertEquals(LocalDate.of(2026, 10, 1), LinePricing.renewalDate(SubscriptionPlan.FLEX, LocalDate.of(2025, 10, 1)));
        assertEquals(LocalDate.of(2026, 10, 16), LinePricing.renewalDate(SubscriptionPlan.M12, LocalDate.of(2025, 10, 16)));
        assertNull(LinePricing.renewalDate(SubscriptionPlan.ONE_TIME, LocalDate.of(2025, 10, 16)));
        assertNull(LinePricing.renewalDate(SubscriptionPlan.M12, null));
    }

    @Test
    void theLengthOfALine() {
        assertEquals(36, LinePricing.termMonths(SubscriptionPlan.M36, null, null));
        assertNull(LinePricing.termMonths(SubscriptionPlan.ONE_TIME, LocalDate.of(2026, 4, 1), LocalDate.of(2027, 3, 31)));
        assertNull(LinePricing.termMonths(SubscriptionPlan.FLEX, LocalDate.of(2026, 4, 1), null), "Flex without an end date");
        assertEquals(9, LinePricing.termMonths(SubscriptionPlan.FLEX, LocalDate.of(2026, 4, 15), LocalDate.of(2026, 12, 20)));
    }
}

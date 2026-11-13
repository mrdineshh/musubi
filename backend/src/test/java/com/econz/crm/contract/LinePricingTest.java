package com.econz.crm.contract;

import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;

import static org.junit.jupiter.api.Assertions.*;

/** The price chain of the Orbit order form. The figures come from real Orbit orders. */
class LinePricingTest {

    private static BigDecimal d(String v) { return new BigDecimal(v); }

    @Test
    void aCommittedPlanIsPricedPerYearWhateverThePaymentFrequency() {
        // Samuthkarsh: 24 months paid yearly, 20 x 1,884 = 37,680 (one year)
        LinePricing.Result r = LinePricing.compute(d("2000"), PricePeriod.YEAR, SubscriptionPlan.M24, d("20"), BigDecimal.ZERO,
                BigDecimal.ZERO, d("1884"));
        assertEquals(d("37680.00"), r.sell());
        assertEquals(d("37680.00"), r.acv());
        assertEquals(d("40000.00"), r.listTotal(), "the list price is for a year too");
        // Ceigall: 12 months paid monthly, 234 x 3,180 = 7,44,120 (still the year)
        assertEquals(d("744120.00"), LinePricing.compute(d("3500"), PricePeriod.YEAR, SubscriptionPlan.M12, d("234"),
                BigDecimal.ZERO, BigDecimal.ZERO, d("3180")).sell());
    }

    @Test
    void flexIsPricedPerMonthAndOneTimeOnce() {
        // Nexenstial: Flex, 14 x 325 = 4,550 a month
        LinePricing.Result flex = LinePricing.compute(d("300"), PricePeriod.MONTH, SubscriptionPlan.FLEX, d("14"), BigDecimal.ZERO,
                BigDecimal.ZERO, d("325"));
        assertEquals(d("4550.00"), flex.sell());
        assertEquals(d("54600.00"), flex.acv(), "twelve months of it");
        // Codesmotech: data migration, 20 x 1,450 = 29,000 once
        LinePricing.Result once = LinePricing.compute(d("0"), PricePeriod.ONE_TIME, SubscriptionPlan.ONE_TIME, d("20"), BigDecimal.ZERO,
                BigDecimal.ZERO, d("1450"));
        assertEquals(d("29000.00"), once.sell());
        assertEquals(d("0.00"), once.acv(), "a one-time purchase is not recurring value");
    }

    @Test
    void theCataloguePriceIsBroughtToTheLineBasis() {
        assertEquals(d("1200.00"), LinePricing.unitList(d("100"), PricePeriod.MONTH, SubscriptionPlan.M36).setScale(2), "a monthly price for a year");
        assertEquals(d("100.00"), LinePricing.unitList(d("1200"), PricePeriod.YEAR, SubscriptionPlan.FLEX).setScale(2), "a yearly price for a month");
        assertEquals(d("5000"), LinePricing.unitList(d("5000"), PricePeriod.ONE_TIME, SubscriptionPlan.M24), "a one-time price stays");
        assertEquals(d("1000"), LinePricing.unitList(d("1000"), PricePeriod.YEAR, SubscriptionPlan.ONE_TIME));
    }

    @Test
    void partnerAndGoogleDiscountsGiveTheBuyPriceAndTheUnitBuy() {
        // list 20,400 for one unit, PSNB 20% off, then 5% Google discount, sold at 20,000
        LinePricing.Result r = LinePricing.compute(d("20400"), PricePeriod.YEAR, SubscriptionPlan.M12, BigDecimal.ONE,
                d("20"), d("5"), d("20000"));
        assertEquals(d("16320.00"), r.partnerPrice());
        assertEquals(d("15504.00"), r.buyPrice());
        assertEquals(d("15504.00"), r.unitBuy());
        assertEquals(d("4496.00"), r.profit());
        assertEquals(d("22.48"), r.marginPercent());
        assertEquals(d("1.96"), r.customerDiscountPercent());
    }

    @Test
    void sellingBelowTheBuyPriceGivesANegativeMargin() {
        // dpcpallc: unit buy 1,812.07 and unit sell 1,800 for 10 users
        LinePricing.Result r = LinePricing.compute(d("1812.07"), PricePeriod.YEAR, SubscriptionPlan.M12, d("10"), BigDecimal.ZERO,
                BigDecimal.ZERO, d("1800"));
        assertEquals(d("-120.70"), r.profit());
        assertEquals(d("-0.67"), r.marginPercent());
    }

    @Test
    void nothingSoldMeansNoMarginAndNoListPriceMeansNoDiscount() {
        assertNull(LinePricing.compute(d("1000"), PricePeriod.YEAR, SubscriptionPlan.M12, BigDecimal.ONE, BigDecimal.ZERO, BigDecimal.ZERO,
                BigDecimal.ZERO).marginPercent());
        assertNull(LinePricing.compute(BigDecimal.ZERO, PricePeriod.YEAR, SubscriptionPlan.M12, BigDecimal.ONE, BigDecimal.ZERO, BigDecimal.ZERO,
                d("10")).customerDiscountPercent());
    }

    @Test
    void everyRecurringLineRenewsTheDayBeforeItsFirstAnniversary() {
        // Orbit: start 26-Sep-2025 -> R-date 25-Sep-2026, for 12 and 24 months and for Flex alike
        assertEquals(LocalDate.of(2026, 9, 25), LinePricing.renewalDate(SubscriptionPlan.M24, LocalDate.of(2025, 9, 26)));
        assertEquals(LocalDate.of(2026, 9, 30), LinePricing.renewalDate(SubscriptionPlan.FLEX, LocalDate.of(2025, 10, 1)));
        assertEquals(LocalDate.of(2026, 10, 15), LinePricing.renewalDate(SubscriptionPlan.M12, LocalDate.of(2025, 10, 16)));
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

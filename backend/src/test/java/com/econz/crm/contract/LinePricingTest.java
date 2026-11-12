package com.econz.crm.contract;

import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;

import static org.junit.jupiter.api.Assertions.*;

/** The price chain of the Orbit order form: list, partner, buy, selling, profit, margin, customer discount, ACV. */
class LinePricingTest {

    private static BigDecimal d(String v) { return new BigDecimal(v); }

    @Test
    void theExampleFromTheOrbitFormWorksOutTheSameWay() {
        // Google Workspace Business Plus: list 20,400, PSNB 20% off, sold for 20,000
        LinePricing.Result r = LinePricing.compute(d("20400"), PricePeriod.YEAR, SubscriptionPlan.M12, 12, BigDecimal.ONE,
                d("20"), BigDecimal.ZERO, d("20000"));
        assertEquals(d("20400.00"), r.listTotal());
        assertEquals(d("16320.00"), r.partnerPrice());
        assertEquals(d("16320.00"), r.buyPrice());
        assertEquals(d("3680.00"), r.profit());
        assertEquals(d("18.40"), r.marginPercent());
        assertEquals(d("1.96"), r.customerDiscountPercent());
        assertEquals(d("20000.00"), r.acv());
    }

    @Test
    void theGoogleDiscountComesOffThePartnerPrice() {
        LinePricing.Result r = LinePricing.compute(d("20400"), PricePeriod.YEAR, SubscriptionPlan.M12, 12, BigDecimal.ONE,
                d("20"), d("5"), d("20000"));
        assertEquals(d("15504.00"), r.buyPrice(), "16,320 less 5%");
        assertEquals(d("4496.00"), r.profit());
        assertEquals(d("22.48"), r.marginPercent());
    }

    @Test
    void quantityAndPlanLengthScaleTheListPriceAccordingToWhatTheCataloguePriceCovers() {
        assertEquals(d("6000.00"), LinePricing.compute(d("1000"), PricePeriod.YEAR, SubscriptionPlan.M36, 36, d("2"), BigDecimal.ZERO, BigDecimal.ZERO, d("1")).listTotal());
        assertEquals(d("2400.00"), LinePricing.compute(d("100"), PricePeriod.MONTH, SubscriptionPlan.M12, 12, d("2"), BigDecimal.ZERO, BigDecimal.ZERO, d("1")).listTotal());
        assertEquals(d("500.00"), LinePricing.compute(d("1000"), PricePeriod.YEAR, SubscriptionPlan.FLEX, 6, BigDecimal.ONE, BigDecimal.ZERO, BigDecimal.ZERO, d("1")).listTotal());
        assertEquals(d("5000.00"), LinePricing.compute(d("5000"), PricePeriod.ONE_TIME, SubscriptionPlan.M24, 24, BigDecimal.ONE, BigDecimal.ZERO, BigDecimal.ZERO, d("1")).listTotal());
        assertEquals(d("1000.00"), LinePricing.compute(d("1000"), PricePeriod.YEAR, SubscriptionPlan.ONE_TIME, null, BigDecimal.ONE, BigDecimal.ZERO, BigDecimal.ZERO, d("1")).listTotal(),
                "a one-time purchase is one unit of whatever the price covers");
    }

    @Test
    void annualValueSpreadsTheSellingPriceAndIsNothingForAOneTimePurchase() {
        assertEquals(d("1000.00"), LinePricing.acv(SubscriptionPlan.M24, 24, d("2000")));
        assertEquals(d("6000.00"), LinePricing.acv(SubscriptionPlan.FLEX, 6, d("3000")));
        assertEquals(d("0.00"), LinePricing.acv(SubscriptionPlan.ONE_TIME, null, d("5000")));
    }

    @Test
    void sellingAboveListGivesANegativeDiscountAndBelowBuyGivesALoss() {
        LinePricing.Result up = LinePricing.compute(d("1000"), PricePeriod.YEAR, SubscriptionPlan.M12, 12, BigDecimal.ONE, BigDecimal.ZERO, BigDecimal.ZERO, d("1100"));
        assertEquals(d("-10.00"), up.customerDiscountPercent());
        LinePricing.Result loss = LinePricing.compute(d("1000"), PricePeriod.YEAR, SubscriptionPlan.M12, 12, BigDecimal.ONE, d("20"), BigDecimal.ZERO, d("700"));
        assertEquals(d("-100.00"), loss.profit());
        assertEquals(d("-14.29"), loss.marginPercent());
    }

    @Test
    void nothingSoldMeansNoMarginAndNoListPriceMeansNoDiscount() {
        LinePricing.Result free = LinePricing.compute(d("1000"), PricePeriod.YEAR, SubscriptionPlan.M12, 12, BigDecimal.ONE, BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO);
        assertNull(free.marginPercent());
        LinePricing.Result noList = LinePricing.compute(BigDecimal.ZERO, PricePeriod.YEAR, SubscriptionPlan.M12, 12, BigDecimal.ONE, BigDecimal.ZERO, BigDecimal.ZERO, d("10"));
        assertNull(noList.customerDiscountPercent());
    }

    @Test
    void flexLengthIsTheMonthsBetweenTheDatesRoundedUp() {
        assertEquals(12, LinePricing.termMonths(SubscriptionPlan.M12, null, null));
        assertEquals(36, LinePricing.termMonths(SubscriptionPlan.M36, null, null));
        assertNull(LinePricing.termMonths(SubscriptionPlan.ONE_TIME, LocalDate.of(2026, 4, 1), LocalDate.of(2027, 3, 31)));
        assertEquals(12, LinePricing.termMonths(SubscriptionPlan.FLEX, LocalDate.of(2026, 4, 1), LocalDate.of(2027, 3, 31)));
        assertEquals(9, LinePricing.termMonths(SubscriptionPlan.FLEX, LocalDate.of(2026, 4, 15), LocalDate.of(2026, 12, 20)), "8 months and 6 days");
        assertEquals(1, LinePricing.termMonths(SubscriptionPlan.FLEX, LocalDate.of(2026, 4, 1), LocalDate.of(2026, 4, 5)));
        assertNull(LinePricing.termMonths(SubscriptionPlan.FLEX, null, null));
        assertNull(LinePricing.termMonths(SubscriptionPlan.FLEX, LocalDate.of(2026, 4, 5), LocalDate.of(2026, 4, 1)));
    }
}

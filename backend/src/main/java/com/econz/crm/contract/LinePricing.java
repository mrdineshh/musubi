package com.econz.crm.contract;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.Period;
import java.util.List;

/**
 * The price chain of one product line, as in the Orbit order form:
 *
 * <pre>
 *   list price     = catalogue price per unit x quantity x (the plan's length in price periods)
 *   partner price  = list price less the deal type's percentage (only for SKUs the discount applies to)
 *   buy price      = partner price less the extra Google discount
 *   selling price  = typed in by the seller (the line total)
 *   profit         = selling price - buy price           margin % = profit / selling price
 *   customer discount % = (list price - selling price) / list price
 *   ACV            = selling price spread over a year (none for a one-time purchase)
 * </pre>
 */
public final class LinePricing {

    private LinePricing() {}

    /** Credit periods the form offers. */
    public static final List<Integer> CREDIT_DAYS = List.of(0, 7, 10, 15, 20, 30, 45, 60);

    private static final BigDecimal HUNDRED = BigDecimal.valueOf(100);
    private static final BigDecimal TWELVE = BigDecimal.valueOf(12);

    public record Result(BigDecimal listTotal, BigDecimal partnerPrice, BigDecimal buyPrice, BigDecimal profit,
                         BigDecimal marginPercent, BigDecimal customerDiscountPercent, BigDecimal acv) {}

    /** Months a line runs: the plan's own length, or for Flex the months between the dates (rounded up, at least 1). */
    public static Integer termMonths(SubscriptionPlan plan, LocalDate start, LocalDate end) {
        if (plan == SubscriptionPlan.ONE_TIME) return null;
        if (plan.fixedMonths() != null) return plan.fixedMonths();
        if (start == null || end == null || end.isBefore(start)) return null;
        Period p = Period.between(start, end.plusDays(1));
        int months = p.getYears() * 12 + p.getMonths() + (p.getDays() > 0 ? 1 : 0);
        return Math.max(1, months);
    }

    /** How many price periods the list price covers. A one-time plan or a one-time price is simply one unit. */
    static BigDecimal periods(PricePeriod period, SubscriptionPlan plan, Integer months) {
        if (plan == SubscriptionPlan.ONE_TIME || period == PricePeriod.ONE_TIME || months == null) return BigDecimal.ONE;
        return period == PricePeriod.YEAR
                ? BigDecimal.valueOf(months).divide(TWELVE, 6, RoundingMode.HALF_UP)
                : BigDecimal.valueOf(months);
    }

    public static Result compute(BigDecimal unitListPrice, PricePeriod period, SubscriptionPlan plan, Integer months,
                                 BigDecimal quantity, BigDecimal partnerPercent, BigDecimal googlePercent, BigDecimal sellingPrice) {
        BigDecimal listTotal = unitListPrice.multiply(quantity).multiply(periods(period, plan, months)).setScale(2, RoundingMode.HALF_UP);
        BigDecimal partnerPrice = afterDiscount(listTotal, partnerPercent);
        BigDecimal buyPrice = afterDiscount(partnerPrice, googlePercent);
        BigDecimal selling = sellingPrice.setScale(2, RoundingMode.HALF_UP);
        BigDecimal profit = selling.subtract(buyPrice);
        return new Result(listTotal, partnerPrice, buyPrice, profit, margin(profit, selling),
                customerDiscount(listTotal, selling), acv(plan, months, selling));
    }

    /** Profit as a percentage of the selling price; null when nothing is sold. */
    public static BigDecimal margin(BigDecimal profit, BigDecimal selling) {
        return selling.signum() > 0 ? profit.multiply(HUNDRED).divide(selling, 2, RoundingMode.HALF_UP) : null;
    }

    /** How far below the list price the customer pays, in percent (negative when they pay more); null without a list price. */
    public static BigDecimal customerDiscount(BigDecimal listTotal, BigDecimal selling) {
        return listTotal != null && listTotal.signum() > 0
                ? listTotal.subtract(selling).multiply(HUNDRED).divide(listTotal, 2, RoundingMode.HALF_UP) : null;
    }

    /** The selling price spread over a year; nothing for a one-time purchase. */
    public static BigDecimal acv(SubscriptionPlan plan, Integer months, BigDecimal selling) {
        if (plan == SubscriptionPlan.ONE_TIME) return BigDecimal.ZERO.setScale(2);
        if (months == null || months <= 0) return selling.setScale(2, RoundingMode.HALF_UP);
        return selling.multiply(TWELVE).divide(BigDecimal.valueOf(months), 2, RoundingMode.HALF_UP);
    }

    public static BigDecimal afterDiscount(BigDecimal amount, BigDecimal percent) {
        if (percent == null || percent.signum() == 0) return amount;
        return amount.multiply(HUNDRED.subtract(percent)).divide(HUNDRED, 2, RoundingMode.HALF_UP);
    }
}

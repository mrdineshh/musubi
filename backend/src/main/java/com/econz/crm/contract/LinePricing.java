package com.econz.crm.contract;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.Period;
import java.util.List;

/**
 * The price chain of one product line, as in Orbit. Every amount on a line is for one <em>billing basis</em>:
 * <ul>
 *   <li>a committed plan (12, 24 or 36 months): one year, whatever the payment frequency;</li>
 *   <li>Flex: one month;</li>
 *   <li>One-time: once.</li>
 * </ul>
 * This is how Orbit's agreements read: 20 x 1,884 = 37,680 for a 24-month order paid yearly is one year's fees; the
 * commitment and the payment frequency are printed beside it as labels.
 *
 * <pre>
 *   unit list   = catalogue price brought to the basis (a yearly price is divided by 12 for Flex, a monthly one times 12
 *                 for a committed plan, a one-time price stays as it is)
 *   list price  = unit list x quantity
 *   partner     = list price less the deal type's percentage (only for SKUs the discount applies to)
 *   buy price   = partner price less the extra Google discount            unit buy = buy price / quantity
 *   sell        = unit sell (typed by the seller) x quantity  = the line total
 *   profit      = sell - buy price            margin % = profit / sell
 *   customer discount % = (list price - sell) / list price
 *   ACV         = sell for a committed plan, sell x 12 for Flex, nothing for a one-time purchase
 * </pre>
 */
public final class LinePricing {

    private LinePricing() {}

    /** Credit periods the form offers. */
    public static final List<Integer> CREDIT_DAYS = List.of(0, 7, 10, 15, 20, 30, 45, 60);

    private static final BigDecimal HUNDRED = BigDecimal.valueOf(100);
    private static final BigDecimal TWELVE = BigDecimal.valueOf(12);

    public record Result(BigDecimal unitList, BigDecimal listTotal, BigDecimal partnerPrice, BigDecimal buyPrice, BigDecimal unitBuy,
                         BigDecimal sell, BigDecimal profit, BigDecimal marginPercent, BigDecimal customerDiscountPercent,
                         BigDecimal acv) {}

    /** What one unit price on a line covers: a year, a month, or once. */
    public enum Basis {
        YEAR("per year"), MONTH("per month"), ONCE("once");

        private final String label;

        Basis(String label) { this.label = label; }

        public String label() { return label; }
    }

    public static Basis basis(SubscriptionPlan plan) {
        if (plan == SubscriptionPlan.ONE_TIME) return Basis.ONCE;
        return plan == SubscriptionPlan.FLEX ? Basis.MONTH : Basis.YEAR;
    }

    /** Months a line runs: the plan's own length, or for Flex the months between the dates if an end date is given. */
    public static Integer termMonths(SubscriptionPlan plan, LocalDate start, LocalDate end) {
        if (plan == SubscriptionPlan.ONE_TIME) return null;
        if (plan.fixedMonths() != null) return plan.fixedMonths();
        if (start == null || end == null || end.isBefore(start)) return null;
        Period p = Period.between(start, end.plusDays(1));
        int months = p.getYears() * 12 + p.getMonths() + (p.getDays() > 0 ? 1 : 0);
        return Math.max(1, months);
    }

    /** The day before the first anniversary of the start, as Orbit's renewal date: a yearly renewal for every recurring plan. */
    public static LocalDate renewalDate(SubscriptionPlan plan, LocalDate start) {
        if (!plan.recurring() || start == null) return null;
        return start.plusYears(1).minusDays(1);
    }

    /** The catalogue price of one unit brought to the line's basis. */
    public static BigDecimal unitList(BigDecimal cataloguePrice, PricePeriod period, SubscriptionPlan plan) {
        Basis b = basis(plan);
        if (period == PricePeriod.ONE_TIME || b == Basis.ONCE) return cataloguePrice;
        if (b == Basis.YEAR && period == PricePeriod.MONTH) return cataloguePrice.multiply(TWELVE);
        if (b == Basis.MONTH && period == PricePeriod.YEAR) return cataloguePrice.divide(TWELVE, 6, RoundingMode.HALF_UP);
        return cataloguePrice;
    }

    public static Result compute(BigDecimal cataloguePrice, PricePeriod period, SubscriptionPlan plan, BigDecimal quantity,
                                 BigDecimal partnerPercent, BigDecimal googlePercent, BigDecimal unitSell) {
        BigDecimal unitList = unitList(cataloguePrice, period, plan);
        BigDecimal listTotal = unitList.multiply(quantity).setScale(2, RoundingMode.HALF_UP);
        BigDecimal partnerPrice = afterDiscount(listTotal, partnerPercent);
        BigDecimal buyPrice = afterDiscount(partnerPrice, googlePercent);
        BigDecimal unitBuy = quantity.signum() > 0 ? buyPrice.divide(quantity, 2, RoundingMode.HALF_UP) : BigDecimal.ZERO;
        BigDecimal sell = sell(unitSell, quantity);
        BigDecimal profit = sell.subtract(buyPrice);
        return new Result(unitList.setScale(2, RoundingMode.HALF_UP), listTotal, partnerPrice, buyPrice, unitBuy, sell, profit,
                margin(profit, sell), customerDiscount(listTotal, sell), acv(plan, sell));
    }

    /** The line total: unit sell x quantity, to the paisa. */
    public static BigDecimal sell(BigDecimal unitSell, BigDecimal quantity) {
        return unitSell.multiply(quantity).setScale(2, RoundingMode.HALF_UP);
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

    /** A year of the line: the sell of a committed plan, twelve months of a Flex one, nothing for a one-time purchase. */
    public static BigDecimal acv(SubscriptionPlan plan, BigDecimal sell) {
        if (plan == SubscriptionPlan.ONE_TIME || sell == null) return BigDecimal.ZERO.setScale(2);
        if (plan == SubscriptionPlan.FLEX) return sell.multiply(TWELVE).setScale(2, RoundingMode.HALF_UP);
        return sell.setScale(2, RoundingMode.HALF_UP);
    }

    public static BigDecimal afterDiscount(BigDecimal amount, BigDecimal percent) {
        if (percent == null || percent.signum() == 0) return amount;
        return amount.multiply(HUNDRED.subtract(percent)).divide(HUNDRED, 2, RoundingMode.HALF_UP);
    }
}

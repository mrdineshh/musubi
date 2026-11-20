package com.econz.crm.contract;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.Period;
import java.util.List;

/**
 * The price chain of one product line, worked out exactly as Orbit's order form does. Everything is per unit except the
 * profit and the line total:
 *
 * <pre>
 *   list price     = the catalogue price of the SKU for the chosen plan and currency (used as it is, never converted)
 *   partner price  = list price less the deal type's percentage (for SKUs the discount applies to)
 *   buy price      = partner price less the extra Google discount
 *   sell           = unit sell price (typed by the seller) x quantity          = the line total
 *   profit         = sell - buy price x quantity        margin % = profit / sell
 *   customer discount % = (list price - unit sell) / list price
 *   ACV            = the sell of a recurring line; nothing for a one-time purchase
 * </pre>
 * Checked against Orbit: Microsoft 365 Business Basic, list 2,088, PSNB 20% gives 1,670.40, Google 15% gives 1,419.84;
 * 2 x 4,000 = 8,000 and a profit of 5,160.32 (64.50%), a customer discount of -91.57%.
 */
public final class LinePricing {

    private LinePricing() {}

    /** Credit periods the form offers. */
    public static final List<Integer> CREDIT_DAYS = List.of(0, 7, 10, 15, 20, 30, 45, 60);

    private static final BigDecimal HUNDRED = BigDecimal.valueOf(100);

    /** Per-unit list, partner and buy prices, then the line's sell, profit, margin, discount and ACV. */
    public record Result(BigDecimal unitList, BigDecimal unitPartner, BigDecimal unitBuy, BigDecimal listTotal,
                         BigDecimal partnerPrice, BigDecimal buyPrice, BigDecimal sell, BigDecimal profit,
                         BigDecimal marginPercent, BigDecimal customerDiscountPercent, BigDecimal acv) {}

    /** Months a line runs: the plan's own length, or for Flex the months between the dates if an end date is given. */
    public static Integer termMonths(SubscriptionPlan plan, LocalDate start, LocalDate end) {
        if (plan == SubscriptionPlan.ONE_TIME) return null;
        if (plan.fixedMonths() != null) return plan.fixedMonths();
        if (start == null || end == null || end.isBefore(start)) return null;
        Period p = Period.between(start, end.plusDays(1));
        int months = p.getYears() * 12 + p.getMonths() + (p.getDays() > 0 ? 1 : 0);
        return Math.max(1, months);
    }

    /**
     * The first anniversary of the start: a yearly renewal for every recurring plan. It is the day the next term begins (a
     * 12-month term starting 20 Nov ends 19 Nov and renews 20 Nov), so a renewal made from it starts the day after the old term
     * ended and the two never overlap.
     */
    public static LocalDate renewalDate(SubscriptionPlan plan, LocalDate start) {
        if (!plan.recurring() || start == null) return null;
        return start.plusYears(1);
    }

    public static Result compute(BigDecimal listPrice, SubscriptionPlan plan, BigDecimal quantity,
                                 BigDecimal partnerPercent, BigDecimal googlePercent, BigDecimal unitSell) {
        BigDecimal unitList = listPrice.setScale(2, RoundingMode.HALF_UP);
        BigDecimal unitPartner = afterDiscount(unitList, partnerPercent);
        BigDecimal unitBuy = afterDiscount(unitPartner, googlePercent);
        BigDecimal listTotal = times(unitList, quantity);
        BigDecimal partnerPrice = times(unitPartner, quantity);
        BigDecimal buyPrice = times(unitBuy, quantity);
        BigDecimal unitSellPrice = unitSell.setScale(2, RoundingMode.HALF_UP);
        BigDecimal sell = times(unitSellPrice, quantity);
        BigDecimal profit = sell.subtract(buyPrice);
        return new Result(unitList, unitPartner, unitBuy, listTotal, partnerPrice, buyPrice, sell, profit,
                margin(profit, sell), customerDiscount(unitList, unitSellPrice), acv(plan, sell));
    }

    /** The line total: unit sell x quantity, to the paisa. */
    public static BigDecimal sell(BigDecimal unitSell, BigDecimal quantity) {
        return times(unitSell, quantity);
    }

    private static BigDecimal times(BigDecimal unit, BigDecimal quantity) {
        return unit.multiply(quantity).setScale(2, RoundingMode.HALF_UP);
    }

    /** Profit as a percentage of the selling price; null when nothing is sold. */
    public static BigDecimal margin(BigDecimal profit, BigDecimal selling) {
        return selling.signum() > 0 ? profit.multiply(HUNDRED).divide(selling, 2, RoundingMode.HALF_UP) : null;
    }

    /** How far below the list price the customer pays, in percent (negative when they pay more); null without a list price. */
    public static BigDecimal customerDiscount(BigDecimal list, BigDecimal selling) {
        return list != null && list.signum() > 0
                ? list.subtract(selling).multiply(HUNDRED).divide(list, 2, RoundingMode.HALF_UP) : null;
    }

    /** What a line adds to the annual recurring value: its sell, unless it is a one-time purchase. */
    public static BigDecimal acv(SubscriptionPlan plan, BigDecimal sell) {
        if (plan == SubscriptionPlan.ONE_TIME || sell == null) return BigDecimal.ZERO.setScale(2);
        return sell.setScale(2, RoundingMode.HALF_UP);
    }

    public static BigDecimal afterDiscount(BigDecimal amount, BigDecimal percent) {
        if (percent == null || percent.signum() == 0) return amount;
        return amount.multiply(HUNDRED.subtract(percent)).divide(HUNDRED, 2, RoundingMode.HALF_UP);
    }
}

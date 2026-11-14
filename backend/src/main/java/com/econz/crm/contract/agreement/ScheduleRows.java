package com.econz.crm.contract.agreement;

import com.econz.crm.contract.*;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.List;

/**
 * One schedule of Annexure A (A1 licences, A2 professional services, A3 technical support): its rows as Orbit prints them,
 * unit price x quantity = total, and the subtotal, tax and grand total.
 */
public record ScheduleRows(List<Row> rows, BigDecimal subtotal, String taxLabel, String taxPercent, BigDecimal tax, BigDecimal grandTotal,
                           String currency) {

    /** An amount the way this schedule's currency is written. */
    public String money(BigDecimal v) { return AgreementData.money(v, currency); }

    public record Row(String product, String domain, String quantity, String unitPrice, String commitment, String payment,
                      String credit, String total) {}

    public static ScheduleRows of(Contract c, ProductSchedule which) {
        String cur = c.getCurrency() == null ? "INR" : c.getCurrency().name();
        List<Row> rows = new ArrayList<>();
        BigDecimal subtotal = BigDecimal.ZERO;
        for (ContractLineItem l : c.getLineItems()) {
            if (l.getSchedule() != which) continue;
            BigDecimal unit = l.getUnitSellPrice() != null ? l.getUnitSellPrice()
                    : (l.getQuantity().signum() > 0 ? l.getLineTotal().divide(l.getQuantity(), 2, RoundingMode.HALF_UP) : l.getLineTotal());
            rows.add(new Row(l.getProductName(), l.getDomain() == null ? null : l.getDomain().getDomain(), quantity(l.getQuantity()),
                    AgreementData.money(unit, cur), commitment(l.getSubscriptionPlan()), l.getPaymentPlan().label(),
                    l.getCreditDays() + " Days", AgreementData.money(l.getLineTotal(), cur)));
            subtotal = subtotal.add(l.getLineTotal());
        }
        BigDecimal percent = c.getVatPercent() == null ? BigDecimal.ZERO : c.getVatPercent();
        BigDecimal tax = subtotal.multiply(percent).divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP);
        String label = AgreementData.taxLabel(c.getRegion());
        label = label.substring(0, 1).toUpperCase() + label.substring(1);
        return new ScheduleRows(rows, subtotal.setScale(2, RoundingMode.HALF_UP), label, percent.stripTrailingZeros().toPlainString(),
                tax, subtotal.add(tax).setScale(2, RoundingMode.HALF_UP), cur);
    }

    /** As Orbit writes it: "12 Months", "Flex", "One - time". */
    static String commitment(SubscriptionPlan p) {
        return switch (p) {
            case M12 -> "12 Months";
            case M24 -> "24 Months";
            case M36 -> "36 Months";
            case FLEX -> "Flex";
            case ONE_TIME -> "One - time";
        };
    }

    private static String quantity(BigDecimal q) {
        return q == null ? "" : q.stripTrailingZeros().toPlainString();
    }
}

package com.econz.crm.common.util;

import java.math.BigDecimal;
import java.math.RoundingMode;

/**
 * How amounts are written for people: Indian grouping for rupees (7,44,120.00), the usual thousands grouping for every
 * other currency (744,120.00). The same rule as the web app's formatCrmCurrency.
 */
public final class MoneyFormat {

    private MoneyFormat() {}

    /** "7,44,120.00" for INR, "744,120.00" otherwise; empty for no amount. */
    public static String amount(BigDecimal v, String currency) {
        if (v == null) return "";
        BigDecimal x = v.setScale(2, RoundingMode.HALF_UP);
        boolean negative = x.signum() < 0;
        String plain = x.abs().toPlainString();
        int dot = plain.indexOf('.');
        String whole = plain.substring(0, dot);
        String cents = plain.substring(dot);
        String grouped = "INR".equalsIgnoreCase(currency) ? indian(whole) : western(whole);
        return (negative ? "-" : "") + grouped + cents;
    }

    /** With the currency in front: "INR 7,44,120.00". */
    public static String withCurrency(BigDecimal v, String currency) {
        return v == null ? "" : (currency == null ? "" : currency + " ") + amount(v, currency);
    }

    static String indian(String digits) {
        if (digits.length() <= 3) return digits;
        String last = digits.substring(digits.length() - 3);
        String rest = digits.substring(0, digits.length() - 3);
        StringBuilder b = new StringBuilder();
        int first = rest.length() % 2;
        if (first > 0) b.append(rest, 0, first);
        for (int i = first; i < rest.length(); i += 2) {
            if (b.length() > 0) b.append(',');
            b.append(rest, i, i + 2);
        }
        return b + "," + last;
    }

    static String western(String digits) {
        StringBuilder b = new StringBuilder();
        int lead = digits.length() % 3;
        if (lead > 0) b.append(digits, 0, lead);
        for (int i = lead; i < digits.length(); i += 3) {
            if (b.length() > 0) b.append(',');
            b.append(digits, i, i + 3);
        }
        return b.toString();
    }
}

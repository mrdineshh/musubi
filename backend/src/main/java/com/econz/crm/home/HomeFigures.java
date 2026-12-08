package com.econz.crm.home;

import com.econz.crm.contract.ContractCurrency;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.YearMonth;
import java.time.format.TextStyle;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.UUID;
import java.util.function.Function;

/**
 * The Home page's deal figures, worked out from deals already loaded. Inputs only, no database, so the rules can be
 * tested on their own. Money is converted to INR at today's rates (the same rates the Contracts dashboard uses); a deal in
 * a currency with no rate is left out of the money figures and its currency is reported, never added in unconverted.
 */
public final class HomeFigures {

    private HomeFigures() {}

    public static final String CLOSED_WON = "Closed Won";
    public static final String CLOSED_LOST = "Closed Lost";

    /** The standard pipeline order; stages outside it are listed after, by name. */
    static final List<String> STAGE_ORDER = List.of("Lead", "Appointment Scheduled", "Qualified", "Qualified to Buy",
            "Presentation Scheduled", "Decision Maker Bought-In", "Proposal", "Negotiation", "Contract Sent");

    /** One deal, as much of it as the Home page needs. */
    public record DealRow(UUID id, String name, BigDecimal amount, String currency, String stage, LocalDate closeDate,
                          UUID ownerId, String ownerName, LocalDateTime createdAt, UUID teamId, String teamName,
                          String companyName) {}

    /** The figures for a set of deals. Money is INR; null where nothing could be worked out. */
    public record Summary(BigDecimal openValue, long openCount,
                          long closingCount, BigDecimal closingValue, long closingPastDue,
                          BigDecimal wonThisMonth, BigDecimal wonLastMonth,
                          Double winRateQuarter, Double winRateLastQuarter,
                          long pastDueCount, long stalledCount, Set<String> missingRates) {}

    public record StageBar(String stage, long count, BigDecimal value) {}

    public record GroupRow(String key, String label, BigDecimal openValue, BigDecimal wonThisMonth, long pastDue, long stalled) {}

    public static boolean isWon(DealRow d) { return CLOSED_WON.equalsIgnoreCase(trim(d.stage())); }

    public static boolean isLost(DealRow d) { return CLOSED_LOST.equalsIgnoreCase(trim(d.stage())); }

    public static boolean isOpen(DealRow d) { return !isWon(d) && !isLost(d); }

    /** An open deal whose close date is before today. */
    public static boolean isPastDue(DealRow d, LocalDate today) {
        return isOpen(d) && d.closeDate() != null && d.closeDate().isBefore(today);
    }

    /**
     * An open deal with nothing logged (email, call, meeting or note, on the deal or on its contacts) for {@code days}
     * days. A deal created less than {@code days} days ago is never stalled.
     */
    public static boolean isStalled(DealRow d, LocalDateTime lastActivity, int days, LocalDateTime nowUtc) {
        if (!isOpen(d)) return false;
        LocalDateTime cutoff = nowUtc.minusDays(days);
        if (d.createdAt() != null && d.createdAt().isAfter(cutoff)) return false;
        return lastActivity == null || lastActivity.isBefore(cutoff);
    }

    /** The deal's amount in INR, or null when it has none or its currency has no rate (then the currency is noted). */
    public static BigDecimal inr(DealRow d, Map<ContractCurrency, BigDecimal> rates, Set<String> missing) {
        if (d.amount() == null) return null;
        String cur = d.currency() == null ? "" : d.currency().trim().toUpperCase(Locale.ROOT);
        if (cur.isEmpty() || "INR".equals(cur)) return d.amount();
        ContractCurrency c;
        try { c = ContractCurrency.valueOf(cur); } catch (IllegalArgumentException e) { missing.add(cur); return null; }
        BigDecimal rate = rates.get(c);
        if (rate == null) { missing.add(cur); return null; }
        return d.amount().multiply(rate);
    }

    public static Summary summarise(Collection<DealRow> deals, LocalDate today, Map<ContractCurrency, BigDecimal> rates,
                                    Map<UUID, LocalDateTime> lastActivity, int stalledDays, LocalDateTime nowUtc) {
        Set<String> missing = new TreeSet<>();
        YearMonth month = YearMonth.from(today);
        YearMonth lastMonth = month.minusMonths(1);
        int quarter = (today.getMonthValue() - 1) / 3;
        LocalDate qStart = LocalDate.of(today.getYear(), quarter * 3 + 1, 1);
        LocalDate prevQStart = qStart.minusMonths(3);

        BigDecimal open = BigDecimal.ZERO, closing = BigDecimal.ZERO, won = BigDecimal.ZERO, wonPrev = BigDecimal.ZERO;
        long openCount = 0, closingCount = 0, closingPast = 0, pastDue = 0, stalled = 0;
        long qWon = 0, qLost = 0, pqWon = 0, pqLost = 0;

        for (DealRow d : deals) {
            BigDecimal v = inr(d, rates, missing);
            LocalDate cd = d.closeDate();
            if (isOpen(d)) {
                openCount++;
                if (v != null) open = open.add(v);
                if (cd != null && YearMonth.from(cd).equals(month)) {
                    closingCount++;
                    if (v != null) closing = closing.add(v);
                    if (cd.isBefore(today)) closingPast++;
                }
                if (isPastDue(d, today)) pastDue++;
                if (isStalled(d, lastActivity.get(d.id()), stalledDays, nowUtc)) stalled++;
                continue;
            }
            if (cd == null) continue;
            boolean w = isWon(d);
            if (w && v != null && YearMonth.from(cd).equals(month)) won = won.add(v);
            if (w && v != null && YearMonth.from(cd).equals(lastMonth)) wonPrev = wonPrev.add(v);
            if (!cd.isBefore(qStart) && !cd.isAfter(today)) { if (w) qWon++; else qLost++; }
            else if (!cd.isBefore(prevQStart) && cd.isBefore(qStart)) { if (w) pqWon++; else pqLost++; }
        }
        return new Summary(open, openCount, closingCount, closing, closingPast, won, wonPrev,
                rate(qWon, qLost), rate(pqWon, pqLost), pastDue, stalled, missing);
    }

    /** Open deals by stage, pipeline order first. */
    public static List<StageBar> byStage(Collection<DealRow> deals, Map<ContractCurrency, BigDecimal> rates) {
        Map<String, long[]> counts = new LinkedHashMap<>();
        Map<String, BigDecimal> values = new LinkedHashMap<>();
        Set<String> ignored = new TreeSet<>();
        for (DealRow d : deals) {
            if (!isOpen(d)) continue;
            String s = trim(d.stage()).isEmpty() ? "No stage" : trim(d.stage());
            counts.computeIfAbsent(s, k -> new long[1])[0]++;
            BigDecimal v = inr(d, rates, ignored);
            values.merge(s, v == null ? BigDecimal.ZERO : v, BigDecimal::add);
        }
        List<String> names = new ArrayList<>(counts.keySet());
        names.sort(Comparator.comparingInt((String s) -> {
            int i = STAGE_ORDER.indexOf(s);
            return i < 0 ? STAGE_ORDER.size() : i;
        }).thenComparing(Function.identity()));
        return names.stream().map(s -> new StageBar(s, counts.get(s)[0], values.get(s))).toList();
    }

    /** One row per owner (or team): open pipeline, won this month, past due and stalled counts. Largest pipeline first. */
    public static List<GroupRow> groupBy(Collection<DealRow> deals, Function<DealRow, String> key, Function<DealRow, String> label,
                                         LocalDate today, Map<ContractCurrency, BigDecimal> rates,
                                         Map<UUID, LocalDateTime> lastActivity, int stalledDays, LocalDateTime nowUtc) {
        Map<String, List<DealRow>> groups = new LinkedHashMap<>();
        Map<String, String> labels = new LinkedHashMap<>();
        for (DealRow d : deals) {
            String k = key.apply(d);
            groups.computeIfAbsent(k, x -> new ArrayList<>()).add(d);
            labels.putIfAbsent(k, label.apply(d));
        }
        List<GroupRow> rows = new ArrayList<>();
        for (Map.Entry<String, List<DealRow>> e : groups.entrySet()) {
            Summary s = summarise(e.getValue(), today, rates, lastActivity, stalledDays, nowUtc);
            rows.add(new GroupRow(e.getKey(), labels.get(e.getKey()), s.openValue(), s.wonThisMonth(), s.pastDueCount(), s.stalledCount()));
        }
        rows.sort(Comparator.comparing(GroupRow::openValue).reversed());
        return rows;
    }

    // ─── Formatting ──────────────────────────────────────────────────────────

    /** Indian money: ₹4,500 · ₹8.4L · ₹1.84Cr. */
    public static String money(BigDecimal v) {
        if (v == null) return "–";
        BigDecimal a = v.abs();
        String sign = v.signum() < 0 ? "-" : "";
        if (a.compareTo(BigDecimal.valueOf(10_000_000)) >= 0) {
            return sign + "₹" + strip(a.divide(BigDecimal.valueOf(10_000_000), 2, RoundingMode.HALF_UP)) + "Cr";
        }
        if (a.compareTo(BigDecimal.valueOf(100_000)) >= 0) {
            return sign + "₹" + strip(a.divide(BigDecimal.valueOf(100_000), 2, RoundingMode.HALF_UP)) + "L";
        }
        return sign + "₹" + indianGroups(a.setScale(0, RoundingMode.HALF_UP).toPlainString());
    }

    /** "+12%" change between two amounts, or null when there is nothing to compare with. */
    public static String percentChange(BigDecimal now, BigDecimal before) {
        if (now == null || before == null || before.signum() <= 0) return null;
        BigDecimal pct = now.subtract(before).multiply(BigDecimal.valueOf(100)).divide(before, 0, RoundingMode.HALF_UP);
        return (pct.signum() > 0 ? "+" : "") + pct.toPlainString() + "%";
    }

    /** "+3 pts" between two rates (0..1), or null. */
    public static String pointsChange(Double now, Double before) {
        if (now == null || before == null) return null;
        long pts = Math.round((now - before) * 100);
        return (pts > 0 ? "+" : "") + pts + (Math.abs(pts) == 1 ? " pt" : " pts");
    }

    /** A count with Indian grouping: 3,240 · 1,23,456. */
    public static String count(long n) {
        return (n < 0 ? "-" : "") + indianGroups(Long.toString(Math.abs(n)));
    }

    public static String percent(Double rate) {
        return rate == null ? "–" : Math.round(rate * 100) + "%";
    }

    public static String monthName(YearMonth m) {
        return m.getMonth().getDisplayName(TextStyle.FULL, Locale.ENGLISH);
    }

    private static Double rate(long won, long lost) {
        return won + lost == 0 ? null : (double) won / (won + lost);
    }

    private static String strip(BigDecimal v) {
        return v.stripTrailingZeros().toPlainString();
    }

    private static String indianGroups(String digits) {
        if (digits.length() <= 3) return digits;
        String last3 = digits.substring(digits.length() - 3);
        String rest = digits.substring(0, digits.length() - 3);
        StringBuilder sb = new StringBuilder();
        while (rest.length() > 2) {
            sb.insert(0, "," + rest.substring(rest.length() - 2));
            rest = rest.substring(0, rest.length() - 2);
        }
        sb.insert(0, rest);
        return sb + "," + last3;
    }

    private static String trim(String s) {
        return s == null ? "" : s.trim();
    }
}

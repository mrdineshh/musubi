package com.econz.crm.contract;

import com.econz.crm.access.VisibilityScopeHelper;
import com.econz.crm.contract.dto.ContractDtos.*;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.*;

/**
 * The contracts dashboard: ARR, growth, customers and product mix, in INR, over the orders the user may see (the same
 * visibility as the Contracts pages). Money is counted per product line. NDAs carry no money and appear only as counts.
 *
 * <ul>
 *   <li><b>ARR</b>: annual value of the recurring product lines of completed orders that are in force today (a
 *       one-time line is never ARR).</li>
 *   <li><b>Growth</b>: ARR now against ARR a year ago, worked out from the contracts' own dates.</li>
 *   <li><b>Rates</b>: a completed contract uses the rate it was locked at; one still in progress uses today's rate.</li>
 * </ul>
 */
@Service
@RequiredArgsConstructor
public class ContractDashboardService {

    static final int EXPIRING_SOON_DAYS = 60;
    private static final int TOP = 8;
    private static final List<ContractStatus> PIPELINE = List.of(ContractStatus.PENDING_MANAGER_APPROVAL, ContractStatus.PENDING_APPROVAL, ContractStatus.APPROVED,
            ContractStatus.INTERNAL_SIGNED, ContractStatus.SENT_FOR_SIGNATURE, ContractStatus.CHANGES_REQUESTED, ContractStatus.CUSTOMER_SIGNED);
    private static final BigDecimal HUNDRED = BigDecimal.valueOf(100);

    private final ContractRepository contracts;
    private final ContractFxService fx;
    private final VisibilityScopeHelper visibilityScope;
    private final RbacService rbac;

    @Transactional(readOnly = true)
    public Dashboard dashboard(ContractRegion region, User actor) {
        rbac.requirePermission(actor, "contract.view");
        VisibilityScopeHelper.VisibilityFlags vf = visibilityScope.resolveFlags(actor);
        boolean all = vf.canSeeAll() || rbac.hasPermission(actor, "contract.approve");

        List<ContractStatus> statuses = new ArrayList<>(PIPELINE);
        statuses.add(ContractStatus.COMPLETED);
        List<Contract> orders = contracts.forDashboard(statuses, region, all, vf.canSeeOwned(), vf.canSeeCreated(),
                vf.canSeeShared(), vf.canSeeTeam(), vf.actorId());

        long ndasInProgress = 0;
        long ndasCompleted = 0;
        for (Object[] row : contracts.countByStatus(ContractKind.NDA, all, vf.canSeeOwned(), vf.canSeeCreated(),
                vf.canSeeShared(), vf.canSeeTeam(), vf.actorId())) {
            ContractStatus st = (ContractStatus) row[0];
            long n = (Long) row[1];
            if (PIPELINE.contains(st)) ndasInProgress += n;
            else if (st == ContractStatus.COMPLETED) ndasCompleted += n;
        }

        Map<ContractCurrency, BigDecimal> current = fx.currentRates();
        return compute(orders, current, LocalDate.now(java.time.ZoneId.of("Asia/Kolkata")), region, ndasInProgress, ndasCompleted,
                fx.list(actor));
    }

    /**
     * The figures, from already loaded orders. Public inputs only, so it can be tested without a database. Money is counted
     * per product line: a recurring line is in force between its own start and end dates, a one-time line is never ARR.
     */
    Dashboard compute(List<Contract> orders, Map<ContractCurrency, BigDecimal> currentRates, LocalDate today, ContractRegion region,
                      long ndasInProgress, long ndasCompleted, List<FxRateView> rateViews) {
        Set<ContractCurrency> missing = EnumSet.noneOf(ContractCurrency.class);

        BigDecimal arr = BigDecimal.ZERO;
        BigDecimal nonRenewing = BigDecimal.ZERO;
        BigDecimal pipeline = BigDecimal.ZERO;
        BigDecimal booked12 = BigDecimal.ZERO;
        long pipelineCount = 0;
        long expiringSoon = 0;
        LocalDate yearAgo = today.minusYears(1);
        BigDecimal arrYearAgo = BigDecimal.ZERO;

        Set<UUID> activeContractIds = new HashSet<>();
        Map<UUID, BigDecimal> customerArr = new HashMap<>();
        Map<UUID, Set<UUID>> customerContracts = new HashMap<>();
        Map<UUID, String> customerName = new HashMap<>();
        Map<UUID, java.time.LocalDateTime> firstCompleted = new HashMap<>();
        Map<String, BigDecimal> byCategory = new HashMap<>();
        Map<String, BigDecimal> byFamily = new HashMap<>();
        Map<String, BigDecimal> byRegion = new HashMap<>();
        Map<String, BigDecimal> byDealType = new HashMap<>();
        List<ExpiringItem> expiring = new ArrayList<>();

        YearMonth first = YearMonth.from(today).minusMonths(11);
        List<YearMonth> months = new ArrayList<>();
        for (int i = 0; i < 12; i++) months.add(first.plusMonths(i));
        Map<YearMonth, BigDecimal> trendArr = new LinkedHashMap<>();
        Map<YearMonth, BigDecimal> trendBooked = new LinkedHashMap<>();
        for (YearMonth m : months) {
            trendArr.put(m, BigDecimal.ZERO);
            trendBooked.put(m, BigDecimal.ZERO);
        }

        for (Contract c : orders) {
            BigDecimal rate = rateOf(c, currentRates);
            if (rate == null) {
                missing.add(c.getCurrency());
                continue;
            }
            BigDecimal contractAcv = (c.getAcv() == null ? BigDecimal.ZERO : c.getAcv()).multiply(rate);

            if (c.getStatus() != ContractStatus.COMPLETED) {
                pipeline = pipeline.add(contractAcv);
                pipelineCount++;
                continue;
            }

            java.time.LocalDateTime completedAt = c.getCompletedAt();
            LocalDate completedOn = completedAt == null ? null : completedAt.toLocalDate();
            if (completedOn != null) {
                firstCompleted.merge(c.getCompany().getId(), completedAt, (a, b) -> a.isBefore(b) ? a : b);
                if (!completedOn.isBefore(yearAgo)) booked12 = booked12.add(contractAcv);
                YearMonth m = YearMonth.from(completedOn);
                if (trendBooked.containsKey(m)) trendBooked.merge(m, contractAcv, BigDecimal::add);
            }

            for (ContractLineItem l : c.getLineItems()) {
                if (!l.getSubscriptionPlan().recurring()) continue;
                BigDecimal acvInr = LinePricing.acv(l.getSubscriptionPlan(), l.getLineTotal()).multiply(rate);
                for (YearMonth m : months) {
                    LocalDate at = m.atEndOfMonth().isAfter(today) ? today : m.atEndOfMonth();
                    if (inForce(l, completedOn, at)) trendArr.merge(m, acvInr, BigDecimal::add);
                }
                if (inForce(l, completedOn, yearAgo)) arrYearAgo = arrYearAgo.add(acvInr);
                if (!inForce(l, completedOn, today)) continue;

                arr = arr.add(acvInr);
                activeContractIds.add(c.getId());
                boolean lost = l.getDomain() != null && l.getDomain().getStatus() == CompanyDomain.Status.LOST;
                if (lost) nonRenewing = nonRenewing.add(acvInr);
                UUID companyId = c.getCompany().getId();
                customerArr.merge(companyId, acvInr, BigDecimal::add);
                customerContracts.computeIfAbsent(companyId, k -> new HashSet<>()).add(c.getId());
                customerName.putIfAbsent(companyId, c.getCustomerName());
                byRegion.merge(c.getRegion() == null ? "Unknown" : c.getRegion().name(), acvInr, BigDecimal::add);
                byDealType.merge(blank(c.getDealType()) ? "Not set" : c.getDealType(), acvInr, BigDecimal::add);
                String cat = blank(l.getCategoryName()) ? "Uncategorised" : l.getCategoryName();
                byCategory.merge(cat, acvInr, BigDecimal::add);
                byFamily.merge(blank(l.getFamilyName()) ? cat : cat + " / " + l.getFamilyName(), acvInr, BigDecimal::add);

                if (l.getEndDate() != null && !l.getEndDate().isAfter(today.plusDays(EXPIRING_SOON_DAYS))) {
                    expiringSoon++;
                    expiring.add(new ExpiringItem(c.getId(), c.getContractNumber(), c.getCustomerName(), l.getProductName(),
                            l.getDomain() == null ? null : l.getDomain().getDomain(), l.getEndDate(), money(acvInr), lost));
                }
            }
        }

        long newCustomers = firstCompleted.values().stream().filter(t -> !t.toLocalDate().isBefore(yearAgo)).count();
        expiring.sort(Comparator.comparing(ExpiringItem::endDate));

        List<TrendPoint> trend = new ArrayList<>();
        for (YearMonth m : months) trend.add(new TrendPoint(m.toString(), money(trendArr.get(m)), money(trendBooked.get(m))));

        List<TopCustomer> top = customerArr.entrySet().stream()
                .sorted(Map.Entry.<UUID, BigDecimal>comparingByValue().reversed())
                .limit(TOP)
                .map(e -> new TopCustomer(e.getKey(), customerName.get(e.getKey()), money(e.getValue()), customerContracts.get(e.getKey()).size()))
                .toList();

        BigDecimal growth = arrYearAgo.signum() == 0 ? null
                : arr.subtract(arrYearAgo).multiply(HUNDRED).divide(arrYearAgo, 1, RoundingMode.HALF_UP);

        return new Dashboard(today, region, money(arr), money(arrYearAgo), growth, money(booked12), money(pipeline), pipelineCount,
                money(nonRenewing), activeContractIds.size(), customerArr.size(), newCustomers, expiringSoon, ndasInProgress, ndasCompleted,
                trend, mix(byCategory, arr), mix(byFamily, arr), mix(byRegion, arr), mix(byDealType, arr), top,
                expiring.stream().limit(TOP).toList(), List.copyOf(missing), rateViews);
    }

    // ─── Helpers ───────────────────────────────────────────────────────────────

    /** A line of a completed order is in force on a date when the order was completed by then and the date lies inside the line's term. */
    static boolean inForce(ContractLineItem l, LocalDate completedOn, LocalDate on) {
        // a Flex line without an end date runs month to month: it counts until its renewal date
        LocalDate end = l.getEndDate() != null ? l.getEndDate() : l.getRenewalDate();
        if (l.getStartDate() == null || end == null) return false;
        if (completedOn != null && completedOn.isAfter(on)) return false;
        return !l.getStartDate().isAfter(on) && !end.isBefore(on);
    }

    /** What a completed contract is converted at: the rate it was locked at, else today's. In-progress ones use today's. */
    private static BigDecimal rateOf(Contract c, Map<ContractCurrency, BigDecimal> current) {
        if (c.getCurrency() == ContractCurrency.INR) return BigDecimal.ONE;
        if (c.getStatus() == ContractStatus.COMPLETED && c.getFxRateToInr() != null) return c.getFxRateToInr();
        return current.get(c.getCurrency());
    }

    private static List<MixItem> mix(Map<String, BigDecimal> parts, BigDecimal total) {
        List<MixItem> out = new ArrayList<>();
        parts.entrySet().stream().sorted(Map.Entry.<String, BigDecimal>comparingByValue().reversed()).forEach(e -> {
            BigDecimal pct = total.signum() == 0 ? BigDecimal.ZERO : e.getValue().multiply(HUNDRED).divide(total, 1, RoundingMode.HALF_UP);
            out.add(new MixItem(e.getKey(), money(e.getValue()), pct));
        });
        return out;
    }

    private static BigDecimal money(BigDecimal v) {
        return v == null ? BigDecimal.ZERO : v.setScale(2, RoundingMode.HALF_UP);
    }

    private static boolean blank(String s) {
        return s == null || s.isBlank();
    }
}

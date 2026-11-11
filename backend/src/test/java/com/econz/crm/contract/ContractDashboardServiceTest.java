package com.econz.crm.contract;

import com.econz.crm.company.Company;
import com.econz.crm.contract.dto.ContractDtos.*;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;

class ContractDashboardServiceTest {

    private static final LocalDate TODAY = LocalDate.of(2026, 11, 11);
    private final ContractDashboardService service = new ContractDashboardService(null, null, null, null);
    private final Map<ContractCurrency, BigDecimal> rates = new EnumMap<>(Map.of(
            ContractCurrency.INR, BigDecimal.ONE, ContractCurrency.USD, new BigDecimal("80")));
    private final Company acme = Company.builder().id(UUID.randomUUID()).companyName("Acme").build();
    private final Company beta = Company.builder().id(UUID.randomUUID()).companyName("Beta").build();

    private Contract order(Company company, ContractStatus status, ContractCurrency currency, String total, String acv,
                           LocalDate start, LocalDate end, LocalDateTime completedAt) {
        Contract c = new Contract();
        c.setId(UUID.randomUUID());
        c.setContractNumber("ORD-" + UUID.randomUUID().toString().substring(0, 4));
        c.setKind(ContractKind.ORDER);
        c.setCompany(company);
        c.setCustomerName(company.getCompanyName());
        c.setStatus(status);
        c.setCurrency(currency);
        c.setRegion(ContractRegion.IND);
        c.setDealType("PSNB");
        c.setTotalValue(new BigDecimal(total));
        c.setAcv(new BigDecimal(acv));
        c.setStartDate(start);
        c.setEndDate(end);
        c.setCompletedAt(completedAt);
        ContractLineItem l = new ContractLineItem();
        l.setCategoryName("Workspace");
        l.setFamilyName("Standard");
        l.setLineTotal(new BigDecimal(total));
        l.setSubscriptionPlan(SubscriptionPlan.M12);
        // the line runs for the contract's dates; its length in months makes its annual value equal the acv given
        l.setTermMonths(new BigDecimal(acv).signum() == 0 ? 12 : new BigDecimal(total).multiply(BigDecimal.valueOf(12)).divide(new BigDecimal(acv), 0, java.math.RoundingMode.HALF_UP).intValue());
        l.setStartDate(start);
        l.setEndDate(end);
        c.getLineItems().add(l);
        return c;
    }

    private Dashboard run(Contract... cs) {
        return service.compute(List.of(cs), rates, TODAY, null, 2, 3, List.of());
    }

    @Test
    void arrIsTheAcvOfCompletedOrdersInForceToday() {
        Dashboard d = run(
                order(acme, ContractStatus.COMPLETED, ContractCurrency.INR, "2400000", "1200000", LocalDate.of(2025, 4, 1), LocalDate.of(2027, 3, 31), LocalDateTime.of(2025, 3, 20, 10, 0)),
                order(beta, ContractStatus.COMPLETED, ContractCurrency.INR, "500000", "500000", LocalDate.of(2024, 1, 1), LocalDate.of(2024, 12, 31), LocalDateTime.of(2023, 12, 20, 10, 0)), // ended
                order(beta, ContractStatus.COMPLETED, ContractCurrency.INR, "900000", "900000", LocalDate.of(2027, 1, 1), LocalDate.of(2027, 12, 31), LocalDateTime.of(2026, 10, 20, 10, 0))); // not started
        assertEquals(0, new BigDecimal("1200000").compareTo(d.arr()));
        assertEquals(1, d.activeContracts());
        assertEquals(1, d.activeCustomers());
    }

    @Test
    void foreignCurrencyIsConvertedAtTheLockedRateAndInProgressAtTodaysRate() {
        Contract locked = order(acme, ContractStatus.COMPLETED, ContractCurrency.USD, "1000", "1000", LocalDate.of(2026, 1, 1), LocalDate.of(2026, 12, 31), LocalDateTime.of(2025, 12, 20, 10, 0));
        locked.setFxRateToInr(new BigDecimal("70")); // signed when a dollar was 70
        Contract inProgress = order(beta, ContractStatus.SENT_FOR_SIGNATURE, ContractCurrency.USD, "1000", "1000", LocalDate.of(2026, 12, 1), LocalDate.of(2027, 11, 30), null);
        Dashboard d = run(locked, inProgress);
        assertEquals(0, new BigDecimal("70000").compareTo(d.arr()), "locked rate");
        assertEquals(0, new BigDecimal("80000").compareTo(d.pipelineAcv()), "today's rate");
        assertEquals(1, d.pipelineCount());
    }

    @Test
    void aCurrencyWithoutARateIsLeftOutAndReported() {
        Contract gbp = order(acme, ContractStatus.COMPLETED, ContractCurrency.GBP, "1000", "1000", LocalDate.of(2026, 1, 1), LocalDate.of(2026, 12, 31), LocalDateTime.of(2025, 12, 20, 10, 0));
        Dashboard d = run(gbp);
        assertEquals(0, BigDecimal.ZERO.compareTo(d.arr()));
        assertEquals(List.of(ContractCurrency.GBP), d.missingRates());
        assertEquals(0, d.activeContracts());
    }

    @Test
    void growthComparesArrNowWithArrAYearAgo() {
        Dashboard d = run(
                order(acme, ContractStatus.COMPLETED, ContractCurrency.INR, "1000000", "1000000", LocalDate.of(2025, 1, 1), LocalDate.of(2026, 12, 31), LocalDateTime.of(2024, 12, 20, 10, 0)),
                order(beta, ContractStatus.COMPLETED, ContractCurrency.INR, "500000", "500000", LocalDate.of(2026, 6, 1), LocalDate.of(2027, 5, 31), LocalDateTime.of(2026, 5, 20, 10, 0)));
        assertEquals(0, new BigDecimal("1500000").compareTo(d.arr()));
        assertEquals(0, new BigDecimal("1000000").compareTo(d.arrYearAgo()));
        assertEquals(0, new BigDecimal("50.0").compareTo(d.arrGrowthPercent()));
        assertEquals(12, d.trend().size());
        assertEquals("2025-12", d.trend().get(0).month());
        assertEquals("2026-11", d.trend().get(11).month());
        assertEquals(0, new BigDecimal("1500000").compareTo(d.trend().get(11).arr()));
        assertEquals(0, new BigDecimal("1000000").compareTo(d.trend().get(0).arr()), "Dec 2025: only the first contract was running");
        assertEquals(0, new BigDecimal("500000").compareTo(d.bookedLast12Months()));
        assertEquals(1, d.newCustomersLast12Months(), "Beta signed its first contract in the last year");
    }

    @Test
    void growthIsNotShownWhenThereWasNothingAYearAgo() {
        Dashboard d = run(order(acme, ContractStatus.COMPLETED, ContractCurrency.INR, "1000", "1000", LocalDate.of(2026, 6, 1), LocalDate.of(2027, 5, 31), LocalDateTime.of(2026, 5, 20, 10, 0)));
        assertNull(d.arrGrowthPercent());
    }

    @Test
    void productMixSplitsArrByCategoryWithPercentages() {
        Contract c = order(acme, ContractStatus.COMPLETED, ContractCurrency.INR, "3000", "1500", LocalDate.of(2026, 1, 1), LocalDate.of(2027, 12, 31), LocalDateTime.of(2025, 12, 20, 10, 0));
        c.getLineItems().clear();
        ContractLineItem a = new ContractLineItem();
        a.setCategoryName("Workspace");
        a.setFamilyName("Standard");
        a.setLineTotal(new BigDecimal("2000"));
        a.setSubscriptionPlan(SubscriptionPlan.M24);
        a.setTermMonths(24);
        a.setStartDate(LocalDate.of(2026, 1, 1));
        a.setEndDate(LocalDate.of(2027, 12, 31));
        ContractLineItem b = new ContractLineItem();
        b.setCategoryName("Security");
        b.setFamilyName("Vault");
        b.setLineTotal(new BigDecimal("1000"));
        b.setSubscriptionPlan(SubscriptionPlan.M24);
        b.setTermMonths(24);
        b.setStartDate(LocalDate.of(2026, 1, 1));
        b.setEndDate(LocalDate.of(2027, 12, 31));
        c.getLineItems().add(a);
        c.getLineItems().add(b);
        Dashboard d = run(c);
        assertEquals("Workspace", d.byCategory().get(0).name());
        assertEquals(0, new BigDecimal("1000.00").compareTo(d.byCategory().get(0).amount()), "2/3 of the 1500 annual value");
        assertEquals(0, new BigDecimal("66.7").compareTo(d.byCategory().get(0).percent()));
        assertEquals("Security / Vault", d.byFamily().get(1).name());
    }

    @Test
    void expiringSoonListsContractsEndingWithinSixtyDaysAndFlagsNonRenewing() {
        Contract soon = order(acme, ContractStatus.COMPLETED, ContractCurrency.INR, "100", "100", LocalDate.of(2025, 12, 1), LocalDate.of(2026, 12, 31), LocalDateTime.of(2025, 11, 20, 10, 0));
        CompanyDomain lost = new CompanyDomain();
        lost.setDomain("acme.com");
        lost.setStatus(CompanyDomain.Status.LOST);
        soon.getLineItems().get(0).setDomain(lost);
        Contract later = order(beta, ContractStatus.COMPLETED, ContractCurrency.INR, "100", "100", LocalDate.of(2026, 3, 1), LocalDate.of(2027, 2, 28), LocalDateTime.of(2026, 2, 20, 10, 0));
        Dashboard d = run(soon, later);
        assertEquals(1, d.expiringSoonCount());
        assertEquals(1, d.expiring().size());
        assertTrue(d.expiring().get(0).nonRenewing());
        assertEquals(0, new BigDecimal("100").compareTo(d.nonRenewingArr()));
    }

    @Test
    void topCustomersAreRankedByArrAndNdaCountsPassThrough() {
        Dashboard d = run(
                order(acme, ContractStatus.COMPLETED, ContractCurrency.INR, "100", "100", LocalDate.of(2026, 1, 1), LocalDate.of(2027, 1, 1), LocalDateTime.of(2025, 12, 20, 10, 0)),
                order(beta, ContractStatus.COMPLETED, ContractCurrency.INR, "900", "900", LocalDate.of(2026, 1, 1), LocalDate.of(2027, 1, 1), LocalDateTime.of(2025, 12, 20, 10, 0)));
        assertEquals("Beta", d.topCustomers().get(0).name());
        assertEquals(2, d.ndasInProgress());
        assertEquals(3, d.ndasCompleted());
    }

    @Test
    void aOneTimeLineIsNeverARRAndEachLineCountsOnItsOwnDates() {
        Contract c = order(acme, ContractStatus.COMPLETED, ContractCurrency.INR, "1000", "1000", LocalDate.of(2026, 1, 1), LocalDate.of(2026, 12, 31), LocalDateTime.of(2025, 12, 20, 10, 0));
        ContractLineItem once = new ContractLineItem();
        once.setCategoryName("Services");
        once.setFamilyName("Setup");
        once.setLineTotal(new BigDecimal("5000"));
        once.setSubscriptionPlan(SubscriptionPlan.ONE_TIME);
        once.setStartDate(LocalDate.of(2026, 1, 1));
        c.getLineItems().add(once);
        ContractLineItem later = new ContractLineItem();
        later.setCategoryName("Workspace");
        later.setFamilyName("Standard");
        later.setLineTotal(new BigDecimal("700"));
        later.setSubscriptionPlan(SubscriptionPlan.M12);
        later.setTermMonths(12);
        later.setStartDate(LocalDate.of(2027, 1, 1));   // has not started yet
        later.setEndDate(LocalDate.of(2027, 12, 31));
        c.getLineItems().add(later);

        Dashboard d = run(c);
        assertEquals(0, new BigDecimal("1000").compareTo(d.arr()), "only the running recurring line");
        assertTrue(d.byCategory().stream().noneMatch(m -> m.name().equals("Services")));
    }

    @Test
    void anEmptyDashboardIsAllZeros() {
        Dashboard d = run();
        assertEquals(0, BigDecimal.ZERO.compareTo(d.arr()));
        assertTrue(d.topCustomers().isEmpty());
        assertEquals(12, d.trend().size());
        assertNull(d.arrGrowthPercent());
    }
}

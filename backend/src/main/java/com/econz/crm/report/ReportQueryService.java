package com.econz.crm.report;

import com.econz.crm.activity.Activity;
import com.econz.crm.activity.ActivityType;
import com.econz.crm.company.Company;
import com.econz.crm.contact.Contact;
import com.econz.crm.deal.Deal;
import com.econz.crm.email.EmailThread;
import com.econz.crm.email.EmailThreadAssociation;
import com.econz.crm.report.dto.*;
import com.econz.crm.user.User;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import jakarta.persistence.criteria.*;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.text.NumberFormat;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.stream.Collectors;

/**
 * Executes type-safe dynamic queries for all 27 predefined reports and custom reports.
 * Employs CriteriaBuilder to avoid brittle JPQL casting issues and parameter binding errors.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class ReportQueryService {

    @PersistenceContext
    private final EntityManager em;

    private static final DateTimeFormatter DATE_FMT = DateTimeFormatter.ofPattern("dd MMM yyyy");
    private static final DateTimeFormatter DATETIME_FMT = DateTimeFormatter.ofPattern("dd MMM yyyy HH:mm");
    private static final DateTimeFormatter MONTH_FMT = DateTimeFormatter.ofPattern("MMM yyyy");
    private static final Locale INDIA_LOCALE = Locale.of("en", "IN");

    // ─────────────────────────────────────────────────────────────────────────
    // Predefined Report Execution
    // ─────────────────────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public ReportResponse executePredefinedReport(ReportFilterRequest req, User currentUser) {
        String key = req.getReportKey() != null ? req.getReportKey().trim().toLowerCase() : "deal-pipeline";

        return switch (key) {
            // Companies
            case "companies-by-industry" -> getCompaniesByIndustry(req, currentUser);
            case "companies-by-lifecycle-stage" -> getCompaniesByLifecycleStage(req, currentUser);
            case "companies-by-company-type" -> getCompaniesByCompanyType(req, currentUser);
            case "companies-created-over-time" -> getCompaniesCreatedOverTime(req, currentUser);
            case "companies-by-owner" -> getCompaniesByOwner(req, currentUser);

            // Contacts
            case "contacts-by-lifecycle-stage" -> getContactsByLifecycleStage(req, currentUser);
            case "contacts-by-company" -> getContactsByCompany(req, currentUser);
            case "contacts-created-over-time" -> getContactsCreatedOverTime(req, currentUser);
            case "contacts-by-owner" -> getContactsByOwner(req, currentUser);

            // Deals
            case "deal-pipeline" -> getDealPipelineReport(req, currentUser);
            case "deals-by-stage", "deal-value-by-stage" -> getDealValueByStage(req, currentUser);
            case "deals-by-owner" -> getDealsByOwner(req, currentUser);
            case "open-vs-closed-deals" -> getOpenVsClosedDeals(req, currentUser);
            case "deals-created-over-time", "deal-value-over-time" -> getDealValueOverTime(req, currentUser);

            // Activities
            case "activities-by-type" -> getActivitiesByType(req, currentUser);
            case "activities-by-user" -> getActivitiesByUser(req, currentUser);
            case "activities-over-time" -> getActivitiesOverTime(req, currentUser);
            case "tasks-by-status" -> getTasksByStatus(req, currentUser);
            case "calls-over-time" -> getCallsOverTime(req, currentUser);
            case "emails-over-time" -> getEmailsOverTime(req, currentUser);

            // Emails
            case "sent-vs-received-emails" -> getSentVsReceivedEmails(req, currentUser);
            case "email-activity-over-time" -> getEmailActivityOverTime(req, currentUser);
            case "email-activity-by-user" -> getEmailActivityByUser(req, currentUser);
            case "email-threads" -> getEmailThreadsReport(req, currentUser);
            case "email-activity-by-crm-record" -> getEmailActivityByCrmRecord(req, currentUser);

            default -> getDealPipelineReport(req, currentUser);
        };
    }

    // ─────────────────────────────────────────────────────────────────────────
    // 1. COMPANIES REPORTS
    // ─────────────────────────────────────────────────────────────────────────

    private ReportResponse getCompaniesByIndustry(ReportFilterRequest req, User user) {
        List<Company> list = queryCompanies(req, user);
        Map<String, Long> grouped = list.stream()
                .collect(Collectors.groupingBy(c -> strOr(c.getIndustry(), "Unspecified"), Collectors.counting()));

        List<ReportRow> allRows = grouped.entrySet().stream()
                .sorted((a, b) -> Long.compare(b.getValue(), a.getValue()))
                .map(e -> createRow(Map.of("Industry", e.getKey(), "Company Count", e.getValue())))
                .toList();

        Map<String, String> aggregates = new LinkedHashMap<>();
        aggregates.put("Total Companies", String.valueOf(list.size()));
        aggregates.put("Total Industries", String.valueOf(grouped.size()));

        return paginateRows(List.of("Industry", "Company Count"), allRows, req.getPage(), req.getSize(), aggregates);
    }

    private ReportResponse getCompaniesByLifecycleStage(ReportFilterRequest req, User user) {
        List<Company> list = queryCompanies(req, user);
        Map<String, Long> grouped = list.stream()
                .collect(Collectors.groupingBy(c -> strOr(c.getLifecycleStage(), "Unspecified"), Collectors.counting()));

        List<ReportRow> allRows = grouped.entrySet().stream()
                .sorted((a, b) -> Long.compare(b.getValue(), a.getValue()))
                .map(e -> createRow(Map.of("Lifecycle Stage", e.getKey(), "Company Count", e.getValue())))
                .toList();

        Map<String, String> aggregates = new LinkedHashMap<>();
        aggregates.put("Total Companies", String.valueOf(list.size()));

        return paginateRows(List.of("Lifecycle Stage", "Company Count"), allRows, req.getPage(), req.getSize(), aggregates);
    }

    private ReportResponse getCompaniesByCompanyType(ReportFilterRequest req, User user) {
        List<Company> list = queryCompanies(req, user);
        Map<String, Long> grouped = list.stream()
                .collect(Collectors.groupingBy(c -> strOr(c.getCompanyType(), "Unspecified"), Collectors.counting()));

        List<ReportRow> allRows = grouped.entrySet().stream()
                .sorted((a, b) -> Long.compare(b.getValue(), a.getValue()))
                .map(e -> createRow(Map.of("Company Type", e.getKey(), "Company Count", e.getValue())))
                .toList();

        Map<String, String> aggregates = new LinkedHashMap<>();
        aggregates.put("Total Companies", String.valueOf(list.size()));

        return paginateRows(List.of("Company Type", "Company Count"), allRows, req.getPage(), req.getSize(), aggregates);
    }

    private ReportResponse getCompaniesCreatedOverTime(ReportFilterRequest req, User user) {
        List<Company> list = queryCompanies(req, user);
        Map<String, Long> grouped = list.stream()
                .collect(Collectors.groupingBy(
                        c -> c.getCreatedAt() != null ? c.getCreatedAt().format(MONTH_FMT) : "Unknown",
                        LinkedHashMap::new,
                        Collectors.counting()
                ));

        List<ReportRow> allRows = grouped.entrySet().stream()
                .map(e -> createRow(Map.of("Period", e.getKey(), "Company Count", e.getValue())))
                .toList();

        Map<String, String> aggregates = new LinkedHashMap<>();
        aggregates.put("Total Companies", String.valueOf(list.size()));

        return paginateRows(List.of("Period", "Company Count"), allRows, req.getPage(), req.getSize(), aggregates);
    }

    private ReportResponse getCompaniesByOwner(ReportFilterRequest req, User user) {
        List<Company> list = queryCompanies(req, user);
        Map<String, Long> grouped = list.stream()
                .collect(Collectors.groupingBy(
                        c -> c.getCreatedBy() != null ? c.getCreatedBy().getDisplayName() : "Unassigned",
                        Collectors.counting()
                ));

        List<ReportRow> allRows = grouped.entrySet().stream()
                .sorted((a, b) -> Long.compare(b.getValue(), a.getValue()))
                .map(e -> createRow(Map.of("Owner", e.getKey(), "Company Count", e.getValue())))
                .toList();

        Map<String, String> aggregates = new LinkedHashMap<>();
        aggregates.put("Total Companies", String.valueOf(list.size()));

        return paginateRows(List.of("Owner", "Company Count"), allRows, req.getPage(), req.getSize(), aggregates);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // 2. CONTACTS REPORTS
    // ─────────────────────────────────────────────────────────────────────────

    private ReportResponse getContactsByLifecycleStage(ReportFilterRequest req, User user) {
        List<Contact> list = queryContacts(req, user);
        Map<String, Long> grouped = list.stream()
                .collect(Collectors.groupingBy(c -> strOr(c.getLifecycleStage(), "Unspecified"), Collectors.counting()));

        List<ReportRow> allRows = grouped.entrySet().stream()
                .sorted((a, b) -> Long.compare(b.getValue(), a.getValue()))
                .map(e -> createRow(Map.of("Lifecycle Stage", e.getKey(), "Contact Count", e.getValue())))
                .toList();

        Map<String, String> aggregates = new LinkedHashMap<>();
        aggregates.put("Total Contacts", String.valueOf(list.size()));

        return paginateRows(List.of("Lifecycle Stage", "Contact Count"), allRows, req.getPage(), req.getSize(), aggregates);
    }

    private ReportResponse getContactsByCompany(ReportFilterRequest req, User user) {
        List<Contact> list = queryContacts(req, user);
        Map<String, Long> grouped = list.stream()
                .collect(Collectors.groupingBy(
                        c -> c.getCompany() != null ? c.getCompany().getCompanyName() : "Unassociated",
                        Collectors.counting()
                ));

        List<ReportRow> allRows = grouped.entrySet().stream()
                .sorted((a, b) -> Long.compare(b.getValue(), a.getValue()))
                .map(e -> createRow(Map.of("Company", e.getKey(), "Contact Count", e.getValue())))
                .toList();

        Map<String, String> aggregates = new LinkedHashMap<>();
        aggregates.put("Total Contacts", String.valueOf(list.size()));

        return paginateRows(List.of("Company", "Contact Count"), allRows, req.getPage(), req.getSize(), aggregates);
    }

    private ReportResponse getContactsCreatedOverTime(ReportFilterRequest req, User user) {
        List<Contact> list = queryContacts(req, user);
        Map<String, Long> grouped = list.stream()
                .collect(Collectors.groupingBy(
                        c -> c.getCreatedAt() != null ? c.getCreatedAt().format(MONTH_FMT) : "Unknown",
                        LinkedHashMap::new,
                        Collectors.counting()
                ));

        List<ReportRow> allRows = grouped.entrySet().stream()
                .map(e -> createRow(Map.of("Period", e.getKey(), "Contact Count", e.getValue())))
                .toList();

        Map<String, String> aggregates = new LinkedHashMap<>();
        aggregates.put("Total Contacts", String.valueOf(list.size()));

        return paginateRows(List.of("Period", "Contact Count"), allRows, req.getPage(), req.getSize(), aggregates);
    }

    private ReportResponse getContactsByOwner(ReportFilterRequest req, User user) {
        List<Contact> list = queryContacts(req, user);
        Map<String, Long> grouped = list.stream()
                .collect(Collectors.groupingBy(
                        c -> c.getCreatedBy() != null ? c.getCreatedBy().getDisplayName() : "Unassigned",
                        Collectors.counting()
                ));

        List<ReportRow> allRows = grouped.entrySet().stream()
                .sorted((a, b) -> Long.compare(b.getValue(), a.getValue()))
                .map(e -> createRow(Map.of("Owner", e.getKey(), "Contact Count", e.getValue())))
                .toList();

        Map<String, String> aggregates = new LinkedHashMap<>();
        aggregates.put("Total Contacts", String.valueOf(list.size()));

        return paginateRows(List.of("Owner", "Contact Count"), allRows, req.getPage(), req.getSize(), aggregates);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // 3. DEALS REPORTS
    // ─────────────────────────────────────────────────────────────────────────

    private ReportResponse getDealPipelineReport(ReportFilterRequest req, User user) {
        List<Deal> list = queryDeals(req, user);

        BigDecimal totalAmount = list.stream()
                .map(d -> d.getAmount() != null ? d.getAmount() : BigDecimal.ZERO)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        BigDecimal totalForecast = list.stream()
                .map(d -> d.getForecastAmount() != null ? d.getForecastAmount() : BigDecimal.ZERO)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        List<ReportRow> allRows = list.stream().map(deal -> {
            Map<String, Object> map = new LinkedHashMap<>();
            map.put("Deal Name", strOr(deal.getDealName(), ""));
            map.put("Company", deal.getCompany() != null ? strOr(deal.getCompany().getCompanyName(), "") : "");
            map.put("Stage", strOr(deal.getDealStage(), ""));
            map.put("Amount (₹)", formatCurrency(deal.getAmount()));
            map.put("Forecast Amount (₹)", formatCurrency(deal.getForecastAmount()));
            map.put("Owner", deal.getDealOwner() != null ? deal.getDealOwner().getDisplayName() : "");
            map.put("Created Date", deal.getCreatedAt() != null ? deal.getCreatedAt().format(DATE_FMT) : "");
            return createRow(map);
        }).toList();

        Map<String, String> aggregates = new LinkedHashMap<>();
        aggregates.put("Total Deals", String.valueOf(list.size()));
        aggregates.put("Total Value", formatCurrency(totalAmount));
        aggregates.put("Total Forecast", formatCurrency(totalForecast));

        List<String> headers = List.of(
                "Deal Name", "Company", "Stage", "Amount (₹)", "Forecast Amount (₹)", "Owner", "Created Date"
        );

        return paginateRows(headers, allRows, req.getPage(), req.getSize(), aggregates);
    }

    private ReportResponse getDealsByStage(ReportFilterRequest req, User user) {
        List<Deal> list = queryDeals(req, user);

        Map<String, List<Deal>> grouped = list.stream()
                .collect(Collectors.groupingBy(d -> strOr(d.getDealStage(), "Unspecified")));

        List<ReportRow> allRows = grouped.entrySet().stream()
                .map(e -> {
                    BigDecimal sum = e.getValue().stream()
                            .map(d -> d.getAmount() != null ? d.getAmount() : BigDecimal.ZERO)
                            .reduce(BigDecimal.ZERO, BigDecimal::add);
                    Map<String, Object> map = new LinkedHashMap<>();
                    map.put("Stage", e.getKey());
                    map.put("Deal Count", e.getValue().size());
                    map.put("Total Deal Value (₹)", formatCurrency(sum));
                    return createRow(map);
                }).toList();

        BigDecimal totalValue = list.stream()
                .map(d -> d.getAmount() != null ? d.getAmount() : BigDecimal.ZERO)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        Map<String, String> aggregates = new LinkedHashMap<>();
        aggregates.put("Total Deals", String.valueOf(list.size()));
        aggregates.put("Total Value", formatCurrency(totalValue));

        return paginateRows(List.of("Stage", "Deal Count", "Total Deal Value (₹)"), allRows, req.getPage(), req.getSize(), aggregates);
    }

    private ReportResponse getDealValueByStage(ReportFilterRequest req, User user) {
        return getDealsByStage(req, user);
    }

    private ReportResponse getDealsByOwner(ReportFilterRequest req, User user) {
        List<Deal> list = queryDeals(req, user);

        Map<String, List<Deal>> grouped = list.stream()
                .collect(Collectors.groupingBy(d -> d.getDealOwner() != null ? d.getDealOwner().getDisplayName() : "Unassigned"));

        List<ReportRow> allRows = grouped.entrySet().stream()
                .map(e -> {
                    BigDecimal sum = e.getValue().stream()
                            .map(d -> d.getAmount() != null ? d.getAmount() : BigDecimal.ZERO)
                            .reduce(BigDecimal.ZERO, BigDecimal::add);
                    Map<String, Object> map = new LinkedHashMap<>();
                    map.put("Owner", e.getKey());
                    map.put("Deal Count", e.getValue().size());
                    map.put("Total Deal Value (₹)", formatCurrency(sum));
                    return createRow(map);
                }).toList();

        BigDecimal totalValue = list.stream()
                .map(d -> d.getAmount() != null ? d.getAmount() : BigDecimal.ZERO)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        Map<String, String> aggregates = new LinkedHashMap<>();
        aggregates.put("Total Deals", String.valueOf(list.size()));
        aggregates.put("Total Value", formatCurrency(totalValue));

        return paginateRows(List.of("Owner", "Deal Count", "Total Deal Value (₹)"), allRows, req.getPage(), req.getSize(), aggregates);
    }

    private ReportResponse getOpenVsClosedDeals(ReportFilterRequest req, User user) {
        List<Deal> list = queryDeals(req, user);

        Map<String, List<Deal>> grouped = list.stream().collect(Collectors.groupingBy(d -> {
            String stage = d.getDealStage() != null ? d.getDealStage().toLowerCase() : "";
            if (stage.contains("won") || stage.contains("lost") || stage.contains("closed")) {
                return "Closed";
            }
            return "Open";
        }));

        List<ReportRow> allRows = grouped.entrySet().stream()
                .map(e -> {
                    BigDecimal sum = e.getValue().stream()
                            .map(d -> d.getAmount() != null ? d.getAmount() : BigDecimal.ZERO)
                            .reduce(BigDecimal.ZERO, BigDecimal::add);
                    Map<String, Object> map = new LinkedHashMap<>();
                    map.put("Status", e.getKey());
                    map.put("Deal Count", e.getValue().size());
                    map.put("Total Deal Value (₹)", formatCurrency(sum));
                    return createRow(map);
                }).toList();

        BigDecimal totalValue = list.stream()
                .map(d -> d.getAmount() != null ? d.getAmount() : BigDecimal.ZERO)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        Map<String, String> aggregates = new LinkedHashMap<>();
        aggregates.put("Total Deals", String.valueOf(list.size()));
        aggregates.put("Total Value", formatCurrency(totalValue));

        return paginateRows(List.of("Status", "Deal Count", "Total Deal Value (₹)"), allRows, req.getPage(), req.getSize(), aggregates);
    }

    private ReportResponse getDealsCreatedOverTime(ReportFilterRequest req, User user) {
        List<Deal> list = queryDeals(req, user);

        Map<String, List<Deal>> grouped = list.stream()
                .collect(Collectors.groupingBy(
                        d -> d.getCreatedAt() != null ? d.getCreatedAt().format(MONTH_FMT) : "Unknown",
                        LinkedHashMap::new,
                        Collectors.toList()
                ));

        List<ReportRow> allRows = grouped.entrySet().stream()
                .map(e -> {
                    BigDecimal sum = e.getValue().stream()
                            .map(d -> d.getAmount() != null ? d.getAmount() : BigDecimal.ZERO)
                            .reduce(BigDecimal.ZERO, BigDecimal::add);
                    Map<String, Object> map = new LinkedHashMap<>();
                    map.put("Period", e.getKey());
                    map.put("Deal Count", e.getValue().size());
                    map.put("Total Deal Value (₹)", formatCurrency(sum));
                    return createRow(map);
                }).toList();

        BigDecimal totalValue = list.stream()
                .map(d -> d.getAmount() != null ? d.getAmount() : BigDecimal.ZERO)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        Map<String, String> aggregates = new LinkedHashMap<>();
        aggregates.put("Total Deals", String.valueOf(list.size()));
        aggregates.put("Total Value", formatCurrency(totalValue));

        return paginateRows(List.of("Period", "Deal Count", "Total Deal Value (₹)"), allRows, req.getPage(), req.getSize(), aggregates);
    }

    private ReportResponse getDealValueOverTime(ReportFilterRequest req, User user) {
        return getDealsCreatedOverTime(req, user);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // 4. ACTIVITIES REPORTS
    // ─────────────────────────────────────────────────────────────────────────

    private ReportResponse getActivitiesByType(ReportFilterRequest req, User user) {
        List<Activity> list = queryActivities(req, user, null);

        Map<String, Long> grouped = list.stream()
                .collect(Collectors.groupingBy(
                        a -> a.getActivityType() != null ? a.getActivityType().name() : "UNKNOWN",
                        Collectors.counting()
                ));

        List<ReportRow> allRows = grouped.entrySet().stream()
                .sorted((a, b) -> Long.compare(b.getValue(), a.getValue()))
                .map(e -> createRow(Map.of("Activity Type", e.getKey(), "Activity Count", e.getValue())))
                .toList();

        Map<String, String> aggregates = new LinkedHashMap<>();
        aggregates.put("Total Activities", String.valueOf(list.size()));

        return paginateRows(List.of("Activity Type", "Activity Count"), allRows, req.getPage(), req.getSize(), aggregates);
    }

    private ReportResponse getActivitiesByUser(ReportFilterRequest req, User user) {
        List<Activity> list = queryActivities(req, user, null);

        Map<String, Long> grouped = list.stream()
                .collect(Collectors.groupingBy(
                        a -> a.getCreatedBy() != null ? a.getCreatedBy().getDisplayName() : "Unknown",
                        Collectors.counting()
                ));

        List<ReportRow> allRows = grouped.entrySet().stream()
                .sorted((a, b) -> Long.compare(b.getValue(), a.getValue()))
                .map(e -> createRow(Map.of("User", e.getKey(), "Activity Count", e.getValue())))
                .toList();

        Map<String, String> aggregates = new LinkedHashMap<>();
        aggregates.put("Total Activities", String.valueOf(list.size()));

        return paginateRows(List.of("User", "Activity Count"), allRows, req.getPage(), req.getSize(), aggregates);
    }

    private ReportResponse getActivitiesOverTime(ReportFilterRequest req, User user) {
        List<Activity> list = queryActivities(req, user, null);

        Map<String, Long> grouped = list.stream()
                .collect(Collectors.groupingBy(
                        a -> a.getActivityDate() != null ? a.getActivityDate().format(MONTH_FMT) : "Unknown",
                        LinkedHashMap::new,
                        Collectors.counting()
                ));

        List<ReportRow> allRows = grouped.entrySet().stream()
                .map(e -> createRow(Map.of("Period", e.getKey(), "Activity Count", e.getValue())))
                .toList();

        Map<String, String> aggregates = new LinkedHashMap<>();
        aggregates.put("Total Activities", String.valueOf(list.size()));

        return paginateRows(List.of("Period", "Activity Count"), allRows, req.getPage(), req.getSize(), aggregates);
    }

    private ReportResponse getTasksByStatus(ReportFilterRequest req, User user) {
        List<Activity> list = queryActivities(req, user, ActivityType.TASK);

        Map<String, Long> grouped = list.stream()
                .collect(Collectors.groupingBy(
                        a -> strOr(a.getStatus(), "UNSPECIFIED"),
                        Collectors.counting()
                ));

        List<ReportRow> allRows = grouped.entrySet().stream()
                .sorted((a, b) -> Long.compare(b.getValue(), a.getValue()))
                .map(e -> createRow(Map.of("Status", e.getKey(), "Task Count", e.getValue())))
                .toList();

        Map<String, String> aggregates = new LinkedHashMap<>();
        aggregates.put("Total Tasks", String.valueOf(list.size()));

        return paginateRows(List.of("Status", "Task Count"), allRows, req.getPage(), req.getSize(), aggregates);
    }

    private ReportResponse getCallsOverTime(ReportFilterRequest req, User user) {
        List<Activity> list = queryActivities(req, user, ActivityType.CALL);

        Map<String, Long> grouped = list.stream()
                .collect(Collectors.groupingBy(
                        a -> a.getActivityDate() != null ? a.getActivityDate().format(MONTH_FMT) : "Unknown",
                        LinkedHashMap::new,
                        Collectors.counting()
                ));

        List<ReportRow> allRows = grouped.entrySet().stream()
                .map(e -> createRow(Map.of("Period", e.getKey(), "Call Count", e.getValue())))
                .toList();

        Map<String, String> aggregates = new LinkedHashMap<>();
        aggregates.put("Total Calls", String.valueOf(list.size()));

        return paginateRows(List.of("Period", "Call Count"), allRows, req.getPage(), req.getSize(), aggregates);
    }

    private ReportResponse getEmailsOverTime(ReportFilterRequest req, User user) {
        List<Activity> list = queryActivities(req, user, ActivityType.EMAIL);

        Map<String, Long> grouped = list.stream()
                .collect(Collectors.groupingBy(
                        a -> a.getActivityDate() != null ? a.getActivityDate().format(MONTH_FMT) : "Unknown",
                        LinkedHashMap::new,
                        Collectors.counting()
                ));

        List<ReportRow> allRows = grouped.entrySet().stream()
                .map(e -> createRow(Map.of("Period", e.getKey(), "Email Count", e.getValue())))
                .toList();

        Map<String, String> aggregates = new LinkedHashMap<>();
        aggregates.put("Total Tracked Emails", String.valueOf(list.size()));

        return paginateRows(List.of("Period", "Email Count"), allRows, req.getPage(), req.getSize(), aggregates);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // 5. EMAILS REPORTS
    // ─────────────────────────────────────────────────────────────────────────

    private ReportResponse getSentVsReceivedEmails(ReportFilterRequest req, User user) {
        List<Activity> list = queryActivities(req, user, ActivityType.EMAIL);

        Map<String, Long> grouped = list.stream()
                .collect(Collectors.groupingBy(
                        a -> strOr(a.getEmailDirection() != null ? a.getEmailDirection() : a.getDirection(), "UNSPECIFIED"),
                        Collectors.counting()
                ));

        List<ReportRow> allRows = grouped.entrySet().stream()
                .sorted((a, b) -> Long.compare(b.getValue(), a.getValue()))
                .map(e -> createRow(Map.of("Direction", e.getKey(), "Email Count", e.getValue())))
                .toList();

        Map<String, String> aggregates = new LinkedHashMap<>();
        aggregates.put("Total Emails", String.valueOf(list.size()));

        return paginateRows(List.of("Direction", "Email Count"), allRows, req.getPage(), req.getSize(), aggregates);
    }

    private ReportResponse getEmailActivityOverTime(ReportFilterRequest req, User user) {
        return getEmailsOverTime(req, user);
    }

    private ReportResponse getEmailActivityByUser(ReportFilterRequest req, User user) {
        List<Activity> list = queryActivities(req, user, ActivityType.EMAIL);

        Map<String, Long> grouped = list.stream()
                .collect(Collectors.groupingBy(
                        a -> a.getCreatedBy() != null ? a.getCreatedBy().getDisplayName() : "Unknown",
                        Collectors.counting()
                ));

        List<ReportRow> allRows = grouped.entrySet().stream()
                .sorted((a, b) -> Long.compare(b.getValue(), a.getValue()))
                .map(e -> createRow(Map.of("User", e.getKey(), "Email Count", e.getValue())))
                .toList();

        Map<String, String> aggregates = new LinkedHashMap<>();
        aggregates.put("Total Tracked Emails", String.valueOf(list.size()));

        return paginateRows(List.of("User", "Email Count"), allRows, req.getPage(), req.getSize(), aggregates);
    }

    private ReportResponse getEmailThreadsReport(ReportFilterRequest req, User user) {
        List<EmailThread> list = queryEmailThreads(req, user);

        List<ReportRow> allRows = list.stream().map(th -> {
            Map<String, Object> map = new LinkedHashMap<>();
            map.put("Subject", strOr(th.getSubject(), "(No subject)"));
            map.put("External Participant", strOr(th.getExternalParticipantEmail(), ""));
            map.put("Initiated By", th.getInitiatedBy() != null ? th.getInitiatedBy().getDisplayName() : "");
            map.put("Message Count", th.getMessageCount());
            map.put("Last Message At", th.getLastMessageAt() != null ? th.getLastMessageAt().format(DATETIME_FMT) : "");
            map.put("Created At", th.getCreatedAt() != null ? th.getCreatedAt().format(DATETIME_FMT) : "");
            return createRow(map);
        }).toList();

        long totalMsgs = list.stream().mapToLong(EmailThread::getMessageCount).sum();

        Map<String, String> aggregates = new LinkedHashMap<>();
        aggregates.put("Total Threads", String.valueOf(list.size()));
        aggregates.put("Total Messages", String.valueOf(totalMsgs));

        List<String> headers = List.of("Subject", "External Participant", "Initiated By", "Message Count", "Last Message At", "Created At");
        return paginateRows(headers, allRows, req.getPage(), req.getSize(), aggregates);
    }

    private ReportResponse getEmailActivityByCrmRecord(ReportFilterRequest req, User user) {
        CriteriaBuilder cb = em.getCriteriaBuilder();
        CriteriaQuery<EmailThreadAssociation> cq = cb.createQuery(EmailThreadAssociation.class);
        Root<EmailThreadAssociation> root = cq.from(EmailThreadAssociation.class);

        List<Predicate> predicates = new ArrayList<>();
        if (req.getRecordType() != null && !req.getRecordType().isBlank()) {
            predicates.add(cb.equal(cb.upper(root.get("objectType")), req.getRecordType().trim().toUpperCase()));
        }

        if (!predicates.isEmpty()) {
            cq.where(predicates.toArray(new Predicate[0]));
        }

        List<EmailThreadAssociation> associations = em.createQuery(cq).getResultList();

        Map<String, List<EmailThreadAssociation>> grouped = associations.stream()
                .collect(Collectors.groupingBy(a -> strOr(a.getObjectType(), "OTHER")));

        List<ReportRow> allRows = grouped.entrySet().stream()
                .map(e -> {
                    long threadCount = e.getValue().stream().map(a -> a.getThread().getId()).distinct().count();
                    long msgCount = e.getValue().stream()
                            .map(EmailThreadAssociation::getThread)
                            .filter(Objects::nonNull)
                            .distinct()
                            .mapToLong(EmailThread::getMessageCount)
                            .sum();
                    Map<String, Object> map = new LinkedHashMap<>();
                    map.put("Record Type", e.getKey());
                    map.put("Thread Count", threadCount);
                    map.put("Total Messages", msgCount);
                    return createRow(map);
                }).toList();

        Map<String, String> aggregates = new LinkedHashMap<>();
        aggregates.put("Total Associated Records", String.valueOf(associations.size()));

        return paginateRows(List.of("Record Type", "Thread Count", "Total Messages"), allRows, req.getPage(), req.getSize(), aggregates);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // 6. CONTROLLED REPORT BUILDER
    // ─────────────────────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public ReportResponse executeCustomReport(CustomReportRequestDto req, User currentUser) {
        String objType = req.getObjectType() != null ? req.getObjectType().trim().toUpperCase() : "DEALS";

        ReportFilterRequest filterReq = ReportFilterRequest.builder()
                .dateFrom(req.getDateFrom())
                .dateTo(req.getDateTo())
                .stage(req.getStage())
                .industry(req.getIndustry())
                .lifecycleStage(req.getLifecycleStage())
                .companyType(req.getCompanyType())
                .activityType(req.getActivityType())
                .status(req.getStatus())
                .direction(req.getDirection())
                .ownerId(req.getOwnerId())
                .companyId(req.getCompanyId())
                .page(req.getPage())
                .size(req.getSize())
                .build();

        return switch (objType) {
            case "COMPANIES" -> executeCustomCompanies(filterReq, req, currentUser);
            case "CONTACTS" -> executeCustomContacts(filterReq, req, currentUser);
            case "ACTIVITIES" -> executeCustomActivities(filterReq, req, currentUser);
            case "EMAILS" -> executeCustomEmails(filterReq, req, currentUser);
            default -> executeCustomDeals(filterReq, req, currentUser);
        };
    }

    private ReportResponse executeCustomDeals(ReportFilterRequest filterReq, CustomReportRequestDto req, User user) {
        List<Deal> deals = queryDeals(filterReq, user);

        String groupBy = req.getGroupBy();
        if (groupBy != null && !groupBy.isBlank()) {
            Map<String, List<Deal>> grouped = deals.stream().collect(Collectors.groupingBy(d -> {
                return switch (groupBy.toLowerCase()) {
                    case "stage", "dealstage" -> strOr(d.getDealStage(), "Unspecified");
                    case "owner" -> d.getDealOwner() != null ? d.getDealOwner().getDisplayName() : "Unassigned";
                    case "company" -> d.getCompany() != null ? d.getCompany().getCompanyName() : "Unassigned";
                    default -> strOr(d.getDealStage(), "Unspecified");
                };
            }));

            List<ReportRow> allRows = grouped.entrySet().stream().map(e -> {
                Map<String, Object> map = new LinkedHashMap<>();
                map.put(groupBy, e.getKey());
                map.put("Count", e.getValue().size());
                if ("SUM".equalsIgnoreCase(req.getCalculation()) || "amount".equalsIgnoreCase(req.getCalculationField())) {
                    BigDecimal sum = e.getValue().stream()
                            .map(d -> d.getAmount() != null ? d.getAmount() : BigDecimal.ZERO)
                            .reduce(BigDecimal.ZERO, BigDecimal::add);
                    map.put("Total Amount (₹)", formatCurrency(sum));
                }
                return createRow(map);
            }).toList();

            List<String> headers = new ArrayList<>();
            headers.add(groupBy);
            headers.add("Count");
            if (allRows.stream().anyMatch(r -> r.getColumns().containsKey("Total Amount (₹)"))) {
                headers.add("Total Amount (₹)");
            }

            Map<String, String> aggregates = new LinkedHashMap<>();
            aggregates.put("Total Deals", String.valueOf(deals.size()));
            return paginateRows(headers, allRows, req.getPage(), req.getSize(), aggregates);
        }

        // Detailed view
        List<String> requestedFields = req.getFields() != null && !req.getFields().isEmpty()
                ? req.getFields()
                : List.of("Deal Name", "Company", "Stage", "Amount (₹)", "Owner", "Created Date");

        List<ReportRow> allRows = deals.stream().map(d -> {
            Map<String, Object> map = new LinkedHashMap<>();
            if (requestedFields.contains("Deal Name")) map.put("Deal Name", strOr(d.getDealName(), ""));
            if (requestedFields.contains("Company")) map.put("Company", d.getCompany() != null ? d.getCompany().getCompanyName() : "");
            if (requestedFields.contains("Stage")) map.put("Stage", strOr(d.getDealStage(), ""));
            if (requestedFields.contains("Amount (₹)")) map.put("Amount (₹)", formatCurrency(d.getAmount()));
            if (requestedFields.contains("Forecast Amount (₹)")) map.put("Forecast Amount (₹)", formatCurrency(d.getForecastAmount()));
            if (requestedFields.contains("Owner")) map.put("Owner", d.getDealOwner() != null ? d.getDealOwner().getDisplayName() : "");
            if (requestedFields.contains("Created Date")) map.put("Created Date", d.getCreatedAt() != null ? d.getCreatedAt().format(DATE_FMT) : "");
            return createRow(map);
        }).toList();

        Map<String, String> aggregates = new LinkedHashMap<>();
        aggregates.put("Total Deals", String.valueOf(deals.size()));
        return paginateRows(requestedFields, allRows, req.getPage(), req.getSize(), aggregates);
    }

    private ReportResponse executeCustomCompanies(ReportFilterRequest filterReq, CustomReportRequestDto req, User user) {
        List<Company> companies = queryCompanies(filterReq, user);
        List<String> headers = List.of("Company Name", "Industry", "Lifecycle Stage", "Company Type", "City", "Created At");
        List<ReportRow> allRows = companies.stream().map(c -> {
            Map<String, Object> map = new LinkedHashMap<>();
            map.put("Company Name", strOr(c.getCompanyName(), ""));
            map.put("Industry", strOr(c.getIndustry(), ""));
            map.put("Lifecycle Stage", strOr(c.getLifecycleStage(), ""));
            map.put("Company Type", strOr(c.getCompanyType(), ""));
            map.put("City", strOr(c.getCity(), ""));
            map.put("Created At", c.getCreatedAt() != null ? c.getCreatedAt().format(DATE_FMT) : "");
            return createRow(map);
        }).toList();

        Map<String, String> aggregates = new LinkedHashMap<>();
        aggregates.put("Total Companies", String.valueOf(companies.size()));
        return paginateRows(headers, allRows, req.getPage(), req.getSize(), aggregates);
    }

    private ReportResponse executeCustomContacts(ReportFilterRequest filterReq, CustomReportRequestDto req, User user) {
        List<Contact> contacts = queryContacts(filterReq, user);
        List<String> headers = List.of("First Name", "Last Name", "Email", "Phone", "Company", "Lifecycle Stage", "Created At");
        List<ReportRow> allRows = contacts.stream().map(c -> {
            Map<String, Object> map = new LinkedHashMap<>();
            map.put("First Name", strOr(c.getFirstName(), ""));
            map.put("Last Name", strOr(c.getLastName(), ""));
            map.put("Email", strOr(c.getEmail(), ""));
            map.put("Phone", strOr(c.getPhone(), ""));
            map.put("Company", c.getCompany() != null ? c.getCompany().getCompanyName() : "");
            map.put("Lifecycle Stage", strOr(c.getLifecycleStage(), ""));
            map.put("Created At", c.getCreatedAt() != null ? c.getCreatedAt().format(DATE_FMT) : "");
            return createRow(map);
        }).toList();

        Map<String, String> aggregates = new LinkedHashMap<>();
        aggregates.put("Total Contacts", String.valueOf(contacts.size()));
        return paginateRows(headers, allRows, req.getPage(), req.getSize(), aggregates);
    }

    private ReportResponse executeCustomActivities(ReportFilterRequest filterReq, CustomReportRequestDto req, User user) {
        List<Activity> activities = queryActivities(filterReq, user, null);
        List<String> headers = List.of("Subject", "Type", "Status", "Created By", "Activity Date");
        List<ReportRow> allRows = activities.stream().map(a -> {
            Map<String, Object> map = new LinkedHashMap<>();
            map.put("Subject", strOr(a.getSubject(), ""));
            map.put("Type", a.getActivityType() != null ? a.getActivityType().name() : "");
            map.put("Status", strOr(a.getStatus(), ""));
            map.put("Created By", a.getCreatedBy() != null ? a.getCreatedBy().getDisplayName() : "");
            map.put("Activity Date", a.getActivityDate() != null ? a.getActivityDate().format(DATETIME_FMT) : "");
            return createRow(map);
        }).toList();

        Map<String, String> aggregates = new LinkedHashMap<>();
        aggregates.put("Total Activities", String.valueOf(activities.size()));
        return paginateRows(headers, allRows, req.getPage(), req.getSize(), aggregates);
    }

    private ReportResponse executeCustomEmails(ReportFilterRequest filterReq, CustomReportRequestDto req, User user) {
        List<EmailThread> threads = queryEmailThreads(filterReq, user);
        List<String> headers = List.of("Subject", "External Participant", "Initiated By", "Message Count", "Last Message At");
        List<ReportRow> allRows = threads.stream().map(t -> {
            Map<String, Object> map = new LinkedHashMap<>();
            map.put("Subject", strOr(t.getSubject(), "(No subject)"));
            map.put("External Participant", strOr(t.getExternalParticipantEmail(), ""));
            map.put("Initiated By", t.getInitiatedBy() != null ? t.getInitiatedBy().getDisplayName() : "");
            map.put("Message Count", t.getMessageCount());
            map.put("Last Message At", t.getLastMessageAt() != null ? t.getLastMessageAt().format(DATETIME_FMT) : "");
            return createRow(map);
        }).toList();

        Map<String, String> aggregates = new LinkedHashMap<>();
        aggregates.put("Total Email Threads", String.valueOf(threads.size()));
        return paginateRows(headers, allRows, req.getPage(), req.getSize(), aggregates);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Dynamic Query Helpers (CriteriaBuilder)
    // ─────────────────────────────────────────────────────────────────────────

    public List<Company> queryCompanies(ReportFilterRequest req, User user) {
        CriteriaBuilder cb = em.getCriteriaBuilder();
        CriteriaQuery<Company> cq = cb.createQuery(Company.class);
        Root<Company> root = cq.from(Company.class);

        List<Predicate> predicates = new ArrayList<>();
        if (req.getDateFrom() != null) {
            predicates.add(cb.greaterThanOrEqualTo(root.get("createdAt"), req.getDateFrom().atStartOfDay()));
        }
        if (req.getDateTo() != null) {
            predicates.add(cb.lessThanOrEqualTo(root.get("createdAt"), req.getDateTo().atTime(LocalTime.MAX)));
        }
        if (req.getIndustry() != null && !req.getIndustry().isBlank()) {
            predicates.add(cb.equal(cb.lower(root.get("industry")), req.getIndustry().trim().toLowerCase()));
        }
        if (req.getLifecycleStage() != null && !req.getLifecycleStage().isBlank()) {
            predicates.add(cb.equal(cb.lower(root.get("lifecycleStage")), req.getLifecycleStage().trim().toLowerCase()));
        }
        if (req.getCompanyType() != null && !req.getCompanyType().isBlank()) {
            predicates.add(cb.equal(cb.lower(root.get("companyType")), req.getCompanyType().trim().toLowerCase()));
        }
        if (req.getOwnerId() != null) {
            predicates.add(cb.equal(root.get("createdBy").get("id"), req.getOwnerId()));
        }

        if (!predicates.isEmpty()) {
            cq.where(predicates.toArray(new Predicate[0]));
        }
        cq.orderBy(cb.desc(root.get("createdAt")));

        return em.createQuery(cq).getResultList();
    }

    public List<Contact> queryContacts(ReportFilterRequest req, User user) {
        CriteriaBuilder cb = em.getCriteriaBuilder();
        CriteriaQuery<Contact> cq = cb.createQuery(Contact.class);
        Root<Contact> root = cq.from(Contact.class);

        List<Predicate> predicates = new ArrayList<>();
        if (req.getDateFrom() != null) {
            predicates.add(cb.greaterThanOrEqualTo(root.get("createdAt"), req.getDateFrom().atStartOfDay()));
        }
        if (req.getDateTo() != null) {
            predicates.add(cb.lessThanOrEqualTo(root.get("createdAt"), req.getDateTo().atTime(LocalTime.MAX)));
        }
        if (req.getLifecycleStage() != null && !req.getLifecycleStage().isBlank()) {
            predicates.add(cb.equal(cb.lower(root.get("lifecycleStage")), req.getLifecycleStage().trim().toLowerCase()));
        }
        if (req.getCompanyId() != null) {
            predicates.add(cb.equal(root.get("company").get("id"), req.getCompanyId()));
        }
        if (req.getOwnerId() != null) {
            predicates.add(cb.equal(root.get("createdBy").get("id"), req.getOwnerId()));
        }

        if (!predicates.isEmpty()) {
            cq.where(predicates.toArray(new Predicate[0]));
        }
        cq.orderBy(cb.desc(root.get("createdAt")));

        return em.createQuery(cq).getResultList();
    }

    public List<Deal> queryDeals(ReportFilterRequest req, User user) {
        CriteriaBuilder cb = em.getCriteriaBuilder();
        CriteriaQuery<Deal> cq = cb.createQuery(Deal.class);
        Root<Deal> root = cq.from(Deal.class);

        List<Predicate> predicates = new ArrayList<>();
        // Date range applies to deal.createdAt (NOT closeDate!)
        if (req.getDateFrom() != null) {
            predicates.add(cb.greaterThanOrEqualTo(root.get("createdAt"), req.getDateFrom().atStartOfDay()));
        }
        if (req.getDateTo() != null) {
            predicates.add(cb.lessThanOrEqualTo(root.get("createdAt"), req.getDateTo().atTime(LocalTime.MAX)));
        }
        String stage = req.getEffectiveStage();
        if (stage != null && !stage.isBlank()) {
            predicates.add(cb.equal(cb.lower(root.get("dealStage")), stage.trim().toLowerCase()));
        }
        if (req.getOwnerId() != null) {
            predicates.add(cb.equal(root.get("dealOwner").get("id"), req.getOwnerId()));
        }
        if (req.getCompanyId() != null) {
            predicates.add(cb.equal(root.get("company").get("id"), req.getCompanyId()));
        }

        if (!predicates.isEmpty()) {
            cq.where(predicates.toArray(new Predicate[0]));
        }
        cq.orderBy(cb.desc(root.get("createdAt")));

        return em.createQuery(cq).getResultList();
    }

    public List<Activity> queryActivities(ReportFilterRequest req, User user, ActivityType forcedType) {
        CriteriaBuilder cb = em.getCriteriaBuilder();
        CriteriaQuery<Activity> cq = cb.createQuery(Activity.class);
        Root<Activity> root = cq.from(Activity.class);

        List<Predicate> predicates = new ArrayList<>();
        if (req.getDateFrom() != null) {
            predicates.add(cb.greaterThanOrEqualTo(root.get("activityDate"), req.getDateFrom().atStartOfDay()));
        }
        if (req.getDateTo() != null) {
            predicates.add(cb.lessThanOrEqualTo(root.get("activityDate"), req.getDateTo().atTime(LocalTime.MAX)));
        }

        if (forcedType != null) {
            predicates.add(cb.equal(root.get("activityType"), forcedType));
        } else if (req.getActivityType() != null && !req.getActivityType().isBlank()) {
            try {
                ActivityType type = ActivityType.valueOf(req.getActivityType().trim().toUpperCase());
                predicates.add(cb.equal(root.get("activityType"), type));
            } catch (IllegalArgumentException ignored) {}
        }

        if (req.getStatus() != null && !req.getStatus().isBlank()) {
            predicates.add(cb.equal(cb.lower(root.get("status")), req.getStatus().trim().toLowerCase()));
        }

        if (req.getDirection() != null && !req.getDirection().isBlank()) {
            String dir = req.getDirection().trim().toUpperCase();
            predicates.add(cb.or(
                    cb.equal(cb.upper(root.get("emailDirection")), dir),
                    cb.equal(cb.upper(root.get("direction")), dir)
            ));
        }

        UUID ownerOrUserId = req.getUserId() != null ? req.getUserId() : req.getOwnerId();
        if (ownerOrUserId != null) {
            predicates.add(cb.equal(root.get("createdBy").get("id"), ownerOrUserId));
        }

        if (!predicates.isEmpty()) {
            cq.where(predicates.toArray(new Predicate[0]));
        }
        cq.orderBy(cb.desc(root.get("activityDate")), cb.desc(root.get("createdAt")));

        return em.createQuery(cq).getResultList();
    }

    public List<EmailThread> queryEmailThreads(ReportFilterRequest req, User user) {
        CriteriaBuilder cb = em.getCriteriaBuilder();
        CriteriaQuery<EmailThread> cq = cb.createQuery(EmailThread.class);
        Root<EmailThread> root = cq.from(EmailThread.class);

        List<Predicate> predicates = new ArrayList<>();
        if (req.getDateFrom() != null) {
            predicates.add(cb.greaterThanOrEqualTo(root.get("createdAt"), req.getDateFrom().atStartOfDay()));
        }
        if (req.getDateTo() != null) {
            predicates.add(cb.lessThanOrEqualTo(root.get("createdAt"), req.getDateTo().atTime(LocalTime.MAX)));
        }
        UUID userId = req.getUserId() != null ? req.getUserId() : req.getOwnerId();
        if (userId != null) {
            predicates.add(cb.equal(root.get("initiatedBy").get("id"), userId));
        }

        if (!predicates.isEmpty()) {
            cq.where(predicates.toArray(new Predicate[0]));
        }
        cq.orderBy(cb.desc(root.get("createdAt")));

        return em.createQuery(cq).getResultList();
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Pagination & formatting utilities
    // ─────────────────────────────────────────────────────────────────────────

    public ReportResponse paginateRows(
            List<String> headers, List<ReportRow> allRows, int page, int size, Map<String, String> aggregates) {

        int safePage = Math.max(0, page);
        int safeSize = Math.max(1, Math.min(size, 100));
        int totalElements = allRows.size();
        int totalPages = (int) Math.ceil((double) totalElements / safeSize);

        int fromIndex = Math.min(safePage * safeSize, totalElements);
        int toIndex = Math.min(fromIndex + safeSize, totalElements);

        List<ReportRow> pageRows = allRows.subList(fromIndex, toIndex);

        return ReportResponse.builder()
                .headers(headers)
                .rows(pageRows)
                .page(safePage)
                .size(safeSize)
                .totalElements(totalElements)
                .totalPages(totalPages)
                .aggregates(aggregates)
                .build();
    }

    private ReportRow createRow(Map<String, Object> map) {
        ReportRow row = new ReportRow();
        row.getColumns().putAll(map);
        return row;
    }

    private String strOr(String val, String def) {
        return (val != null && !val.isBlank()) ? val : def;
    }

    private String formatCurrency(BigDecimal val) {
        if (val == null) return "₹0.00";
        NumberFormat nf = NumberFormat.getCurrencyInstance(INDIA_LOCALE);
        return nf.format(val).replace("INR", "₹").trim();
    }
}

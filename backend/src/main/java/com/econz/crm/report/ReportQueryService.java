package com.econz.crm.report;

import com.econz.crm.access.VisibilityScopeHelper;
import com.econz.crm.access.VisibilityScopeHelper.VisibilityFlags;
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
import java.math.RoundingMode;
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

    private final VisibilityScopeHelper visibilityScopeHelper;

    private static final DateTimeFormatter DATE_FMT = DateTimeFormatter.ofPattern("dd/MM/yyyy");
    private static final DateTimeFormatter DATETIME_FMT = DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm");
    private static final DateTimeFormatter MONTH_FMT = DateTimeFormatter.ofPattern("MMM yyyy");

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
            case "companies-by-industry-lifecycle" -> getCompaniesByIndustryAndLifecycle(req, currentUser);
            case "companies-created-over-time" -> getCompaniesCreatedOverTime(req, currentUser);
            case "companies-by-owner" -> getCompaniesByOwner(req, currentUser);

            // Contacts
            case "contacts-by-lifecycle-stage" -> getContactsByLifecycleStage(req, currentUser);
            case "contacts-by-lead-status" -> getContactsByLeadStatus(req, currentUser);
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
        record Key(String period, String createdBy) {}
        Map<Key, Long> grouped = list.stream().collect(Collectors.groupingBy(
                c -> new Key(
                        c.getCreatedAt() != null ? c.getCreatedAt().format(MONTH_FMT) : "Unknown",
                        c.getCreatedBy() != null ? c.getCreatedBy().getDisplayName() : "Unknown"
                ),
                LinkedHashMap::new,
                Collectors.counting()
        ));

        List<ReportRow> allRows = grouped.entrySet().stream()
                .map(e -> {
                    Map<String, Object> map = new LinkedHashMap<>();
                    map.put("Period", e.getKey().period());
                    map.put("Created By", e.getKey().createdBy());
                    map.put("Company Count", e.getValue());
                    return createRow(map);
                }).toList();

        Map<String, String> aggregates = new LinkedHashMap<>();
        aggregates.put("Total Companies", String.valueOf(list.size()));

        return paginateRows(List.of("Period", "Created By", "Company Count"), allRows, req.getPage(), req.getSize(), aggregates);
    }

    private ReportResponse getCompaniesByOwner(ReportFilterRequest req, User user) {
        List<Company> list = queryCompanies(req, user);
        Map<String, Long> grouped = list.stream()
                .collect(Collectors.groupingBy(
                        c -> c.getOwner() != null ? c.getOwner().getDisplayName() : "Unassigned",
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

    /** Combined cross-tab: groups by both Industry AND Lifecycle Stage. */
    private ReportResponse getCompaniesByIndustryAndLifecycle(ReportFilterRequest req, User user) {
        List<Company> list = queryCompanies(req, user);

        record Key(String industry, String lifecycle) {}
        Map<Key, Long> grouped = list.stream().collect(Collectors.groupingBy(
                c -> new Key(strOr(c.getIndustry(), "Unspecified"), strOr(c.getLifecycleStage(), "Unspecified")),
                Collectors.counting()
        ));

        List<ReportRow> allRows = grouped.entrySet().stream()
                .sorted((a, b) -> Long.compare(b.getValue(), a.getValue()))
                .map(e -> {
                    Map<String, Object> map = new LinkedHashMap<>();
                    map.put("Industry", e.getKey().industry());
                    map.put("Lifecycle Stage", e.getKey().lifecycle());
                    map.put("Company Count", e.getValue());
                    return createRow(map);
                }).toList();

        Map<String, String> aggregates = new LinkedHashMap<>();
        aggregates.put("Total Companies", String.valueOf(list.size()));
        aggregates.put("Combinations", String.valueOf(grouped.size()));

        return paginateRows(List.of("Industry", "Lifecycle Stage", "Company Count"), allRows, req.getPage(), req.getSize(), aggregates);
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

    private ReportResponse getContactsByLeadStatus(ReportFilterRequest req, User user) {
        List<Contact> list = queryContacts(req, user);
        Map<String, Long> grouped = list.stream()
                .collect(Collectors.groupingBy(c -> strOr(c.getLeadStatus(), "Unspecified"), Collectors.counting()));

        List<ReportRow> allRows = grouped.entrySet().stream()
                .sorted((a, b) -> Long.compare(b.getValue(), a.getValue()))
                .map(e -> createRow(Map.of("Lead Status", e.getKey(), "Contact Count", e.getValue())))
                .toList();

        Map<String, String> aggregates = new LinkedHashMap<>();
        aggregates.put("Total Contacts", String.valueOf(list.size()));

        return paginateRows(List.of("Lead Status", "Contact Count"), allRows, req.getPage(), req.getSize(), aggregates);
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
        record Key(String period, String createdBy) {}
        Map<Key, Long> grouped = list.stream().collect(Collectors.groupingBy(
                c -> new Key(
                        c.getCreatedAt() != null ? c.getCreatedAt().format(MONTH_FMT) : "Unknown",
                        c.getCreatedBy() != null ? c.getCreatedBy().getDisplayName() : "Unknown"
                ),
                LinkedHashMap::new,
                Collectors.counting()
        ));

        List<ReportRow> allRows = grouped.entrySet().stream()
                .map(e -> {
                    Map<String, Object> map = new LinkedHashMap<>();
                    map.put("Period", e.getKey().period());
                    map.put("Created By", e.getKey().createdBy());
                    map.put("Contact Count", e.getValue());
                    return createRow(map);
                }).toList();

        Map<String, String> aggregates = new LinkedHashMap<>();
        aggregates.put("Total Contacts", String.valueOf(list.size()));

        return paginateRows(List.of("Period", "Created By", "Contact Count"), allRows, req.getPage(), req.getSize(), aggregates);
    }

    private ReportResponse getContactsByOwner(ReportFilterRequest req, User user) {
        List<Contact> list = queryContacts(req, user);
        Map<String, Long> grouped = list.stream()
                .collect(Collectors.groupingBy(
                        c -> c.getOwner() != null ? c.getOwner().getDisplayName() : "Unassigned",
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

        BigDecimal totalTopLine = list.stream()
                .map(d -> d.getTopLine() != null ? d.getTopLine() : BigDecimal.ZERO)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        BigDecimal totalBottomLine = list.stream()
                .map(d -> d.getBottomLine() != null ? d.getBottomLine() : BigDecimal.ZERO)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        List<ReportRow> allRows = list.stream().map(deal -> {
            Map<String, Object> map = new LinkedHashMap<>();
            map.put("Deal Name", strOr(deal.getDealName(), ""));
            map.put("Company", deal.getCompany() != null ? strOr(deal.getCompany().getCompanyName(), "") : "");
            map.put("Stage", strOr(deal.getDealStage(), ""));
            map.put("Amount (₹)", formatCurrency(deal.getAmount()));
            map.put("Top Line (₹)", formatCurrency(deal.getTopLine()));
            map.put("Bottom Line (₹)", formatCurrency(deal.getBottomLine()));
            map.put("Owner", deal.getDealOwner() != null ? deal.getDealOwner().getDisplayName() : "Unassigned");
            map.put("Created By", deal.getCreatedBy() != null ? deal.getCreatedBy().getDisplayName() : "");
            map.put("Created Date", deal.getCreatedAt() != null ? deal.getCreatedAt().format(DATE_FMT) : "");
            // Stamp entityId so frontend can navigate directly to the deal page
            return createRowWithEntity(map,
                    deal.getId() != null ? deal.getId().toString() : null,
                    "deal");
        }).toList();

        Map<String, String> aggregates = new LinkedHashMap<>();
        aggregates.put("Total Deals", String.valueOf(list.size()));
        aggregates.put("Total Value", formatCurrency(totalAmount));
        aggregates.put("Total Top Line", formatCurrency(totalTopLine));
        aggregates.put("Total Bottom Line", formatCurrency(totalBottomLine));

        List<String> headers = List.of(
                "Deal Name", "Company", "Stage", "Amount (₹)", "Top Line (₹)", "Bottom Line (₹)", "Owner", "Created By", "Created Date"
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
        record Key(String period, String createdBy) {}
        Map<Key, List<Deal>> grouped = list.stream()
                .collect(Collectors.groupingBy(
                        d -> new Key(
                                d.getCreatedAt() != null ? d.getCreatedAt().format(MONTH_FMT) : "Unknown",
                                d.getCreatedBy() != null ? d.getCreatedBy().getDisplayName() : "Unknown"
                        ),
                        LinkedHashMap::new,
                        Collectors.toList()
                ));

        List<ReportRow> allRows = grouped.entrySet().stream()
                .map(e -> {
                    BigDecimal sum = e.getValue().stream()
                            .map(d -> d.getAmount() != null ? d.getAmount() : BigDecimal.ZERO)
                            .reduce(BigDecimal.ZERO, BigDecimal::add);
                    BigDecimal sumTopLine = e.getValue().stream()
                            .map(d -> d.getTopLine() != null ? d.getTopLine() : BigDecimal.ZERO)
                            .reduce(BigDecimal.ZERO, BigDecimal::add);
                    BigDecimal sumBottomLine = e.getValue().stream()
                            .map(d -> d.getBottomLine() != null ? d.getBottomLine() : BigDecimal.ZERO)
                            .reduce(BigDecimal.ZERO, BigDecimal::add);
                    Map<String, Object> map = new LinkedHashMap<>();
                    map.put("Period", e.getKey().period());
                    map.put("Created By", e.getKey().createdBy());
                    map.put("Deal Count", e.getValue().size());
                    map.put("Total Deal Value (₹)", formatCurrency(sum));
                    map.put("Total Top Line (₹)", formatCurrency(sumTopLine));
                    map.put("Total Bottom Line (₹)", formatCurrency(sumBottomLine));
                    return createRow(map);
                }).toList();

        BigDecimal totalValue = list.stream()
                .map(d -> d.getAmount() != null ? d.getAmount() : BigDecimal.ZERO)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal totalTopLine = list.stream()
                .map(d -> d.getTopLine() != null ? d.getTopLine() : BigDecimal.ZERO)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal totalBottomLine = list.stream()
                .map(d -> d.getBottomLine() != null ? d.getBottomLine() : BigDecimal.ZERO)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        Map<String, String> aggregates = new LinkedHashMap<>();
        aggregates.put("Total Deals", String.valueOf(list.size()));
        aggregates.put("Total Value", formatCurrency(totalValue));
        aggregates.put("Total Top Line", formatCurrency(totalTopLine));
        aggregates.put("Total Bottom Line", formatCurrency(totalBottomLine));

        return paginateRows(List.of("Period", "Created By", "Deal Count", "Total Deal Value (₹)", "Total Top Line (₹)", "Total Bottom Line (₹)"), allRows, req.getPage(), req.getSize(), aggregates);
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
            // Stamp entityId so frontend can navigate directly to the email-thread page
            return createRowWithEntity(map,
                    th.getId() != null ? th.getId().toString() : null,
                    "emailthread");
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
                : List.of("Deal Name", "Company", "Stage", "Amount (₹)", "Top Line (₹)", "Bottom Line (₹)", "Owner", "Created By", "Created Date");

        List<ReportRow> allRows = deals.stream().map(d -> {
            Map<String, Object> map = new LinkedHashMap<>();
            if (requestedFields.contains("Deal Name")) map.put("Deal Name", strOr(d.getDealName(), ""));
            if (requestedFields.contains("Company")) map.put("Company", d.getCompany() != null ? d.getCompany().getCompanyName() : "");
            if (requestedFields.contains("Stage")) map.put("Stage", strOr(d.getDealStage(), ""));
            if (requestedFields.contains("Amount (₹)")) map.put("Amount (₹)", formatCurrency(d.getAmount()));
            if (requestedFields.contains("Top Line (₹)")) map.put("Top Line (₹)", formatCurrency(d.getTopLine()));
            if (requestedFields.contains("Bottom Line (₹)")) map.put("Bottom Line (₹)", formatCurrency(d.getBottomLine()));
            if (requestedFields.contains("Owner")) map.put("Owner", d.getDealOwner() != null ? d.getDealOwner().getDisplayName() : "Unassigned");
            if (requestedFields.contains("Created By")) map.put("Created By", d.getCreatedBy() != null ? d.getCreatedBy().getDisplayName() : "");
            if (requestedFields.contains("Created Date")) map.put("Created Date", d.getCreatedAt() != null ? d.getCreatedAt().format(DATE_FMT) : "");
            return createRow(map);
        }).toList();

        Map<String, String> aggregates = new LinkedHashMap<>();
        aggregates.put("Total Deals", String.valueOf(deals.size()));
        return paginateRows(requestedFields, allRows, req.getPage(), req.getSize(), aggregates);
    }

    private ReportResponse executeCustomCompanies(ReportFilterRequest filterReq, CustomReportRequestDto req, User user) {
        List<Company> companies = queryCompanies(filterReq, user);

        String groupBy = req.getGroupBy();
        if (groupBy != null && !groupBy.isBlank()) {
            Map<String, List<Company>> grouped = companies.stream().collect(Collectors.groupingBy(c -> {
                return switch (groupBy.toLowerCase()) {
                    case "industry" -> strOr(c.getIndustry(), "Unspecified");
                    case "lifecycle stage", "lifecyclestage" -> strOr(c.getLifecycleStage(), "Unspecified");
                    case "company type", "companytype" -> strOr(c.getCompanyType(), "Unspecified");
                    case "owner" -> c.getOwner() != null ? c.getOwner().getDisplayName() : "Unassigned";
                    case "created by", "createdby" -> c.getCreatedBy() != null ? c.getCreatedBy().getDisplayName() : "Unknown";
                    default -> strOr(c.getIndustry(), "Unspecified");
                };
            }));

            List<ReportRow> allRows = grouped.entrySet().stream()
                    .sorted((a, b) -> Integer.compare(b.getValue().size(), a.getValue().size()))
                    .map(e -> {
                        Map<String, Object> map = new LinkedHashMap<>();
                        map.put(groupBy, e.getKey());
                        map.put("Count", e.getValue().size());
                        return createRow(map);
                    }).toList();

            Map<String, String> aggregates = new LinkedHashMap<>();
            aggregates.put("Total Companies", String.valueOf(companies.size()));
            return paginateRows(List.of(groupBy, "Count"), allRows, req.getPage(), req.getSize(), aggregates);
        }

        List<String> headers = List.of("Company Name", "Industry", "Lifecycle Stage", "Company Type", "City", "Owner", "Created By", "Created At");
        List<ReportRow> allRows = companies.stream().map(c -> {
            Map<String, Object> map = new LinkedHashMap<>();
            map.put("Company Name", strOr(c.getCompanyName(), ""));
            map.put("Industry", strOr(c.getIndustry(), ""));
            map.put("Lifecycle Stage", strOr(c.getLifecycleStage(), ""));
            map.put("Company Type", strOr(c.getCompanyType(), ""));
            map.put("City", strOr(c.getCity(), ""));
            map.put("Owner", c.getOwner() != null ? c.getOwner().getDisplayName() : "Unassigned");
            map.put("Created By", c.getCreatedBy() != null ? c.getCreatedBy().getDisplayName() : "");
            map.put("Created At", c.getCreatedAt() != null ? c.getCreatedAt().format(DATE_FMT) : "");
            return createRow(map);
        }).toList();

        Map<String, String> aggregates = new LinkedHashMap<>();
        aggregates.put("Total Companies", String.valueOf(companies.size()));
        return paginateRows(headers, allRows, req.getPage(), req.getSize(), aggregates);
    }

    private ReportResponse executeCustomContacts(ReportFilterRequest filterReq, CustomReportRequestDto req, User user) {
        List<Contact> contacts = queryContacts(filterReq, user);

        String groupBy = req.getGroupBy();
        if (groupBy != null && !groupBy.isBlank()) {
            Map<String, List<Contact>> grouped = contacts.stream().collect(Collectors.groupingBy(c -> {
                return switch (groupBy.toLowerCase()) {
                    case "lifecycle stage", "lifecyclestage" -> strOr(c.getLifecycleStage(), "Unspecified");
                    case "lead status", "leadstatus" -> strOr(c.getLeadStatus(), "Unspecified");
                    case "company" -> c.getCompany() != null ? c.getCompany().getCompanyName() : "Unassociated";
                    case "owner" -> c.getOwner() != null ? c.getOwner().getDisplayName() : "Unassigned";
                    case "created by", "createdby" -> c.getCreatedBy() != null ? c.getCreatedBy().getDisplayName() : "Unknown";
                    default -> strOr(c.getLifecycleStage(), "Unspecified");
                };
            }));

            List<ReportRow> allRows = grouped.entrySet().stream()
                    .sorted((a, b) -> Integer.compare(b.getValue().size(), a.getValue().size()))
                    .map(e -> {
                        Map<String, Object> map = new LinkedHashMap<>();
                        map.put(groupBy, e.getKey());
                        map.put("Count", e.getValue().size());
                        return createRow(map);
                    }).toList();

            Map<String, String> aggregates = new LinkedHashMap<>();
            aggregates.put("Total Contacts", String.valueOf(contacts.size()));
            return paginateRows(List.of(groupBy, "Count"), allRows, req.getPage(), req.getSize(), aggregates);
        }

        List<String> headers = List.of("First Name", "Last Name", "Email", "Phone", "Company", "Lifecycle Stage", "Lead Status", "Owner", "Created By", "Created At");
        List<ReportRow> allRows = contacts.stream().map(c -> {
            Map<String, Object> map = new LinkedHashMap<>();
            map.put("First Name", strOr(c.getFirstName(), ""));
            map.put("Last Name", strOr(c.getLastName(), ""));
            map.put("Email", strOr(c.getEmail(), ""));
            map.put("Phone", strOr(c.getPhone(), ""));
            map.put("Company", c.getCompany() != null ? c.getCompany().getCompanyName() : "");
            map.put("Lifecycle Stage", strOr(c.getLifecycleStage(), ""));
            map.put("Lead Status", strOr(c.getLeadStatus(), ""));
            map.put("Owner", c.getOwner() != null ? c.getOwner().getDisplayName() : "Unassigned");
            map.put("Created By", c.getCreatedBy() != null ? c.getCreatedBy().getDisplayName() : "");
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

        VisibilityFlags vf = visibilityScopeHelper.resolveFlags(user);

        List<Predicate> predicates = new ArrayList<>();
        // Visibility scoping — mirrors findAllVisibilityScoped in CompanyRepository
        predicates.add(visibilityScopeHelper.companyVisibilityPredicate(cb, cq, root, vf));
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
            predicates.add(cb.equal(root.get("owner").get("id"), req.getOwnerId()));
        }

        cq.where(predicates.toArray(new Predicate[0]));
        cq.orderBy(cb.desc(root.get("createdAt")));

        return em.createQuery(cq).getResultList();
    }

    public List<Contact> queryContacts(ReportFilterRequest req, User user) {
        CriteriaBuilder cb = em.getCriteriaBuilder();
        CriteriaQuery<Contact> cq = cb.createQuery(Contact.class);
        Root<Contact> root = cq.from(Contact.class);

        VisibilityFlags vf = visibilityScopeHelper.resolveFlags(user);

        List<Predicate> predicates = new ArrayList<>();
        // Visibility scoping — mirrors findAllVisibilityScoped in ContactRepository
        predicates.add(visibilityScopeHelper.contactVisibilityPredicate(cb, cq, root, vf));
        if (req.getDateFrom() != null) {
            predicates.add(cb.greaterThanOrEqualTo(root.get("createdAt"), req.getDateFrom().atStartOfDay()));
        }
        if (req.getDateTo() != null) {
            predicates.add(cb.lessThanOrEqualTo(root.get("createdAt"), req.getDateTo().atTime(LocalTime.MAX)));
        }
        if (req.getLifecycleStage() != null && !req.getLifecycleStage().isBlank()) {
            predicates.add(cb.equal(cb.lower(root.get("lifecycleStage")), req.getLifecycleStage().trim().toLowerCase()));
        }
        if (req.getLeadStatus() != null && !req.getLeadStatus().isBlank()) {
            predicates.add(cb.equal(cb.lower(root.get("leadStatus")), req.getLeadStatus().trim().toLowerCase()));
        }
        if (req.getCompanyId() != null) {
            predicates.add(cb.equal(root.get("company").get("id"), req.getCompanyId()));
        }
        if (req.getOwnerId() != null) {
            predicates.add(cb.equal(root.get("owner").get("id"), req.getOwnerId()));
        }

        cq.where(predicates.toArray(new Predicate[0]));
        cq.orderBy(cb.desc(root.get("createdAt")));

        return em.createQuery(cq).getResultList();
    }

    public List<Deal> queryDeals(ReportFilterRequest req, User user) {
        CriteriaBuilder cb = em.getCriteriaBuilder();
        CriteriaQuery<Deal> cq = cb.createQuery(Deal.class);
        Root<Deal> root = cq.from(Deal.class);

        VisibilityFlags vf = visibilityScopeHelper.resolveFlags(user);

        List<Predicate> predicates = new ArrayList<>();
        // Visibility scoping — mirrors findAllVisibilityScoped in DealRepository
        predicates.add(visibilityScopeHelper.dealVisibilityPredicate(cb, cq, root, vf));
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

        cq.where(predicates.toArray(new Predicate[0]));
        cq.orderBy(cb.desc(root.get("createdAt")));

        return em.createQuery(cq).getResultList();
    }

    public List<Activity> queryActivities(ReportFilterRequest req, User user, ActivityType forcedType) {
        CriteriaBuilder cb = em.getCriteriaBuilder();
        CriteriaQuery<Activity> cq = cb.createQuery(Activity.class);
        Root<Activity> root = cq.from(Activity.class);

        VisibilityFlags vf = visibilityScopeHelper.resolveFlags(user);

        List<Predicate> predicates = new ArrayList<>();
        // Visibility scoping — activities are scoped by createdBy for non-admin users
        predicates.add(visibilityScopeHelper.activityVisibilityPredicate(cb, root, vf));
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

        cq.where(predicates.toArray(new Predicate[0]));
        cq.orderBy(cb.desc(root.get("activityDate")), cb.desc(root.get("createdAt")));

        return em.createQuery(cq).getResultList();
    }

    public List<EmailThread> queryEmailThreads(ReportFilterRequest req, User user) {
        CriteriaBuilder cb = em.getCriteriaBuilder();
        CriteriaQuery<EmailThread> cq = cb.createQuery(EmailThread.class);
        Root<EmailThread> root = cq.from(EmailThread.class);

        VisibilityFlags vf = visibilityScopeHelper.resolveFlags(user);

        List<Predicate> predicates = new ArrayList<>();
        // Email threads: scoped by initiatedBy when not admin
        if (!vf.canSeeAll() && vf.actorId() != null) {
            predicates.add(cb.equal(root.get("initiatedBy").get("id"), vf.actorId()));
        }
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

    private ReportRow createRowWithEntity(Map<String, Object> map, String entityId, String entityType) {
        ReportRow row = new ReportRow();
        row.getColumns().putAll(map);
        row.setEntityId(entityId);
        row.setEntityType(entityType);
        return row;
    }

    private String strOr(String val, String def) {
        return (val != null && !val.isBlank()) ? val : def;
    }

    private String formatCurrency(BigDecimal val) {
        if (val == null) return "₹0.00";
        BigDecimal rounded = val.setScale(2, RoundingMode.HALF_UP);
        boolean isNegative = rounded.compareTo(BigDecimal.ZERO) < 0;
        BigDecimal abs = rounded.abs();
        long intPart = abs.longValue();
        int cents = abs.remainder(BigDecimal.ONE).movePointRight(2).intValue();
        String s = Long.toString(intPart);
        String decPart = String.format(Locale.US, ".%02d", cents);

        String formattedInt;
        if (s.length() <= 3) {
            formattedInt = s;
        } else {
            String lastThree = s.substring(s.length() - 3);
            String rest = s.substring(0, s.length() - 3);
            StringBuilder sb = new StringBuilder();
            int len = rest.length();
            for (int i = 0; i < len; i++) {
                if (i > 0 && (len - i) % 2 == 0) {
                    sb.append(",");
                }
                sb.append(rest.charAt(i));
            }
            sb.append(",").append(lastThree);
            formattedInt = sb.toString();
        }
        return (isNegative ? "-₹" : "₹") + formattedInt + decPart;
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Universal Drill-Down Engine
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Executes the drill-down for any predefined report row.
     * Takes the base-level page filters plus the clicked row's column map (rowContext)
     * and returns the full, individual entity records that make up that aggregated slice.
     */
    @Transactional(readOnly = true)
    public ReportResponse executeDrilldown(DrilldownRequestDto req, User currentUser) {
        String key = req.getReportKey() != null ? req.getReportKey().trim().toLowerCase() : "";
        Map<String, String> ctx = req.getRowContext() != null ? req.getRowContext() : Map.of();
        ReportFilterRequest base = drilldownToBaseFilter(req);
        int page = Math.max(0, req.getPage());
        int size = Math.max(1, req.getSize());

        return switch (key) {
            // Companies
            case "companies-by-industry", "companies-by-lifecycle-stage",
                 "companies-by-company-type", "companies-by-industry-lifecycle",
                 "companies-created-over-time", "companies-by-owner" ->
                    drilldownCompanies(base, ctx, page, size, currentUser);

            // Contacts
            case "contacts-by-lifecycle-stage", "contacts-by-lead-status",
                 "contacts-by-company", "contacts-created-over-time", "contacts-by-owner" ->
                    drilldownContacts(base, ctx, page, size, currentUser);

            // Deals (including detail rows — no extra dimension filter for deal-pipeline)
            case "deal-pipeline", "deals-by-stage", "deal-value-by-stage",
                 "deals-by-owner", "open-vs-closed-deals",
                 "deals-created-over-time", "deal-value-over-time" ->
                    drilldownDeals(base, ctx, page, size, currentUser);

            // Activities
            case "activities-by-type", "activities-by-user", "activities-over-time" ->
                    drilldownActivities(base, ctx, null, page, size, currentUser);
            case "tasks-by-status" ->
                    drilldownActivities(base, ctx, ActivityType.TASK, page, size, currentUser);
            case "calls-over-time" ->
                    drilldownActivities(base, ctx, ActivityType.CALL, page, size, currentUser);
            case "emails-over-time", "sent-vs-received-emails",
                 "email-activity-over-time", "email-activity-by-user" ->
                    drilldownActivities(base, ctx, ActivityType.EMAIL, page, size, currentUser);

            // Email threads
            case "email-threads", "email-activity-by-crm-record" ->
                    drilldownEmailThreads(base, ctx, page, size, currentUser);

            default -> drilldownDeals(base, ctx, page, size, currentUser);
        };
    }

    /** Builds a base ReportFilterRequest from the drilldown DTO (page/size not used for querying, only pagination). */
    private ReportFilterRequest drilldownToBaseFilter(DrilldownRequestDto req) {
        return ReportFilterRequest.builder()
                .dateFrom(parseDate(req.getDateFrom()))
                .dateTo(parseDate(req.getDateTo()))
                .stage(req.getStage())
                .dealStage(req.getDealStage())
                .ownerId(parseUuid(req.getOwnerId()))
                .companyId(parseUuid(req.getCompanyId()))
                .industry(req.getIndustry())
                .lifecycleStage(req.getLifecycleStage())
                .leadStatus(req.getLeadStatus())
                .companyType(req.getCompanyType())
                .activityType(req.getActivityType())
                .status(req.getStatus())
                .direction(req.getDirection())
                .recordType(req.getRecordType())
                .userId(parseUuid(req.getUserId()))
                .page(0).size(10000)
                .build();
    }

    private static java.time.LocalDate parseDate(String s) {
        if (s == null || s.isBlank()) return null;
        try { return java.time.LocalDate.parse(s); } catch (Exception e) { return null; }
    }

    private static UUID parseUuid(String s) {
        if (s == null || s.isBlank()) return null;
        try { return UUID.fromString(s); } catch (Exception e) { return null; }
    }

    // ── Drilldown: Companies ──────────────────────────────────────────────────

    private ReportResponse drilldownCompanies(
            ReportFilterRequest base, Map<String, String> ctx, int page, int size, User user) {

        List<Company> all = queryCompanies(base, user);
        List<Company> filtered = all.stream().filter(c -> {
            if (ctx.containsKey("Industry") && !strOr(c.getIndustry(), "Unspecified").equalsIgnoreCase(ctx.get("Industry"))) return false;
            if (ctx.containsKey("Lifecycle Stage") && !strOr(c.getLifecycleStage(), "Unspecified").equalsIgnoreCase(ctx.get("Lifecycle Stage"))) return false;
            if (ctx.containsKey("Company Type") && !strOr(c.getCompanyType(), "Unspecified").equalsIgnoreCase(ctx.get("Company Type"))) return false;
            if (ctx.containsKey("Period")) {
                if (c.getCreatedAt() == null) return false;
                if (!c.getCreatedAt().format(MONTH_FMT).equalsIgnoreCase(ctx.get("Period"))) return false;
            }
            if (ctx.containsKey("Owner")) {
                String owner = c.getOwner() != null ? c.getOwner().getDisplayName() : "Unassigned";
                if (!owner.equalsIgnoreCase(ctx.get("Owner"))) return false;
            }
            if (ctx.containsKey("Created By")) {
                String creator = c.getCreatedBy() != null ? c.getCreatedBy().getDisplayName() : "Unknown";
                if (!creator.equalsIgnoreCase(ctx.get("Created By"))) return false;
            }
            return true;
        }).collect(Collectors.toList());

        List<ReportRow> rows = filtered.stream().map(c -> {
            Map<String, Object> map = new LinkedHashMap<>();
            map.put("Company Name", strOr(c.getCompanyName(), ""));
            map.put("Industry", strOr(c.getIndustry(), ""));
            map.put("Lifecycle Stage", strOr(c.getLifecycleStage(), ""));
            map.put("Company Type", strOr(c.getCompanyType(), ""));
            map.put("City", strOr(c.getCity(), ""));
            map.put("Owner", c.getOwner() != null ? c.getOwner().getDisplayName() : "Unassigned");
            map.put("Created By", c.getCreatedBy() != null ? c.getCreatedBy().getDisplayName() : "");
            map.put("Created At", c.getCreatedAt() != null ? c.getCreatedAt().format(DATE_FMT) : "");
            return createRowWithEntity(map, c.getId() != null ? c.getId().toString() : null, "company");
        }).toList();

        Map<String, String> agg = new LinkedHashMap<>();
        agg.put("Total Records", String.valueOf(filtered.size()));
        return paginateRows(
                List.of("Company Name", "Industry", "Lifecycle Stage", "Company Type", "City", "Owner", "Created By", "Created At"),
                rows, page, size, agg);
    }

    // ── Drilldown: Contacts ───────────────────────────────────────────────────

    private ReportResponse drilldownContacts(
            ReportFilterRequest base, Map<String, String> ctx, int page, int size, User user) {

        List<Contact> all = queryContacts(base, user);
        List<Contact> filtered = all.stream().filter(c -> {
            if (ctx.containsKey("Lifecycle Stage") && !strOr(c.getLifecycleStage(), "Unspecified").equalsIgnoreCase(ctx.get("Lifecycle Stage"))) return false;
            if (ctx.containsKey("Lead Status") && !strOr(c.getLeadStatus(), "Unspecified").equalsIgnoreCase(ctx.get("Lead Status"))) return false;
            if (ctx.containsKey("Company")) {
                String comp = c.getCompany() != null ? c.getCompany().getCompanyName() : "Unassociated";
                if (!comp.equalsIgnoreCase(ctx.get("Company"))) return false;
            }
            if (ctx.containsKey("Period")) {
                if (c.getCreatedAt() == null) return false;
                if (!c.getCreatedAt().format(MONTH_FMT).equalsIgnoreCase(ctx.get("Period"))) return false;
            }
            if (ctx.containsKey("Owner")) {
                String owner = c.getOwner() != null ? c.getOwner().getDisplayName() : "Unassigned";
                if (!owner.equalsIgnoreCase(ctx.get("Owner"))) return false;
            }
            if (ctx.containsKey("Created By")) {
                String creator = c.getCreatedBy() != null ? c.getCreatedBy().getDisplayName() : "Unknown";
                if (!creator.equalsIgnoreCase(ctx.get("Created By"))) return false;
            }
            return true;
        }).collect(Collectors.toList());

        List<ReportRow> rows = filtered.stream().map(c -> {
            Map<String, Object> map = new LinkedHashMap<>();
            map.put("First Name", strOr(c.getFirstName(), ""));
            map.put("Last Name", strOr(c.getLastName(), ""));
            map.put("Email", strOr(c.getEmail(), ""));
            map.put("Phone", strOr(c.getPhone(), ""));
            map.put("Company", c.getCompany() != null ? c.getCompany().getCompanyName() : "");
            map.put("Lifecycle Stage", strOr(c.getLifecycleStage(), ""));
            map.put("Lead Status", strOr(c.getLeadStatus(), ""));
            map.put("Owner", c.getOwner() != null ? c.getOwner().getDisplayName() : "Unassigned");
            map.put("Created By", c.getCreatedBy() != null ? c.getCreatedBy().getDisplayName() : "");
            map.put("Created At", c.getCreatedAt() != null ? c.getCreatedAt().format(DATE_FMT) : "");
            return createRowWithEntity(map, c.getId() != null ? c.getId().toString() : null, "contact");
        }).toList();

        Map<String, String> agg = new LinkedHashMap<>();
        agg.put("Total Records", String.valueOf(filtered.size()));
        return paginateRows(
                List.of("First Name", "Last Name", "Email", "Phone", "Company", "Lifecycle Stage", "Lead Status", "Owner", "Created By", "Created At"),
                rows, page, size, agg);
    }

    // ── Drilldown: Deals ──────────────────────────────────────────────────────

    private ReportResponse drilldownDeals(
            ReportFilterRequest base, Map<String, String> ctx, int page, int size, User user) {

        List<Deal> all = queryDeals(base, user);
        List<Deal> filtered = all.stream().filter(d -> {
            if (ctx.containsKey("Stage")) {
                if (!strOr(d.getDealStage(), "Unspecified").equalsIgnoreCase(ctx.get("Stage"))) return false;
            }
            if (ctx.containsKey("Owner")) {
                String owner = d.getDealOwner() != null ? d.getDealOwner().getDisplayName() : "Unassigned";
                if (!owner.equalsIgnoreCase(ctx.get("Owner"))) return false;
            }
            if (ctx.containsKey("Status")) {
                String stage = d.getDealStage() != null ? d.getDealStage().toLowerCase() : "";
                String status = (stage.contains("won") || stage.contains("lost") || stage.contains("closed")) ? "Closed" : "Open";
                if (!status.equalsIgnoreCase(ctx.get("Status"))) return false;
            }
            if (ctx.containsKey("Period")) {
                if (d.getCreatedAt() == null) return false;
                if (!d.getCreatedAt().format(MONTH_FMT).equalsIgnoreCase(ctx.get("Period"))) return false;
            }
            if (ctx.containsKey("Created By")) {
                String creator = d.getCreatedBy() != null ? d.getCreatedBy().getDisplayName() : "Unknown";
                if (!creator.equalsIgnoreCase(ctx.get("Created By"))) return false;
            }
            return true;
        }).collect(Collectors.toList());

        List<ReportRow> rows = filtered.stream().map(d -> {
            Map<String, Object> map = new LinkedHashMap<>();
            map.put("Deal Name", strOr(d.getDealName(), ""));
            map.put("Company", d.getCompany() != null ? d.getCompany().getCompanyName() : "");
            map.put("Stage", strOr(d.getDealStage(), ""));
            map.put("Amount (₹)", formatCurrency(d.getAmount()));
            map.put("Top Line (₹)", formatCurrency(d.getTopLine()));
            map.put("Bottom Line (₹)", formatCurrency(d.getBottomLine()));
            map.put("Owner", d.getDealOwner() != null ? d.getDealOwner().getDisplayName() : "Unassigned");
            map.put("Created By", d.getCreatedBy() != null ? d.getCreatedBy().getDisplayName() : "");
            map.put("Created At", d.getCreatedAt() != null ? d.getCreatedAt().format(DATE_FMT) : "");
            return createRowWithEntity(map, d.getId() != null ? d.getId().toString() : null, "deal");
        }).toList();

        BigDecimal totalValue = filtered.stream()
                .map(d -> d.getAmount() != null ? d.getAmount() : BigDecimal.ZERO)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        BigDecimal totalTopLine = filtered.stream()
                .map(d -> d.getTopLine() != null ? d.getTopLine() : BigDecimal.ZERO)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        BigDecimal totalBottomLine = filtered.stream()
                .map(d -> d.getBottomLine() != null ? d.getBottomLine() : BigDecimal.ZERO)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        Map<String, String> agg = new LinkedHashMap<>();
        agg.put("Total Records", String.valueOf(filtered.size()));
        agg.put("Total Value", formatCurrency(totalValue));
        agg.put("Total Top Line", formatCurrency(totalTopLine));
        agg.put("Total Bottom Line", formatCurrency(totalBottomLine));
        return paginateRows(
                List.of("Deal Name", "Company", "Stage", "Amount (₹)", "Top Line (₹)", "Bottom Line (₹)", "Owner", "Created By", "Created At"),
                rows, page, size, agg);
    }

    // ── Drilldown: Activities ─────────────────────────────────────────────────

    private ReportResponse drilldownActivities(
            ReportFilterRequest base, Map<String, String> ctx,
            ActivityType forcedType, int page, int size, User user) {

        List<Activity> all = queryActivities(base, user, forcedType);
        List<Activity> filtered = all.stream().filter(a -> {
            if (ctx.containsKey("Activity Type")) {
                String type = a.getActivityType() != null ? a.getActivityType().name() : "UNKNOWN";
                if (!type.equalsIgnoreCase(ctx.get("Activity Type"))) return false;
            }
            if (ctx.containsKey("User")) {
                String u = a.getCreatedBy() != null ? a.getCreatedBy().getDisplayName() : "Unknown";
                if (!u.equalsIgnoreCase(ctx.get("User"))) return false;
            }
            if (ctx.containsKey("Period")) {
                if (a.getActivityDate() == null) return false;
                if (!a.getActivityDate().format(MONTH_FMT).equalsIgnoreCase(ctx.get("Period"))) return false;
            }
            if (ctx.containsKey("Status")) {
                if (!strOr(a.getStatus(), "UNSPECIFIED").equalsIgnoreCase(ctx.get("Status"))) return false;
            }
            if (ctx.containsKey("Direction")) {
                String dir = strOr(
                        a.getEmailDirection() != null ? a.getEmailDirection() : a.getDirection(),
                        "UNSPECIFIED");
                if (!dir.equalsIgnoreCase(ctx.get("Direction"))) return false;
            }
            return true;
        }).collect(Collectors.toList());

        List<ReportRow> rows = filtered.stream().map(a -> {
            Map<String, Object> map = new LinkedHashMap<>();
            map.put("Subject", strOr(a.getSubject(), ""));
            map.put("Type", a.getActivityType() != null ? a.getActivityType().name() : "");
            map.put("Status", strOr(a.getStatus(), ""));
            map.put("Direction", strOr(
                    a.getEmailDirection() != null ? a.getEmailDirection() : a.getDirection(), ""));
            map.put("Created By", a.getCreatedBy() != null ? a.getCreatedBy().getDisplayName() : "");
            map.put("Activity Date", a.getActivityDate() != null ? a.getActivityDate().format(DATETIME_FMT) : "");
            return createRowWithEntity(map, a.getId() != null ? a.getId().toString() : null, "activity");
        }).toList();

        Map<String, String> agg = new LinkedHashMap<>();
        agg.put("Total Records", String.valueOf(filtered.size()));
        return paginateRows(
                List.of("Subject", "Type", "Status", "Direction", "Created By", "Activity Date"),
                rows, page, size, agg);
    }

    // ── Drilldown: Email Threads ───────────────────────────────────────────────

    private ReportResponse drilldownEmailThreads(
            ReportFilterRequest base, Map<String, String> ctx, int page, int size, User user) {

        List<EmailThread> all = queryEmailThreads(base, user);
        List<EmailThread> filtered = all; // email-threads rows already individual; ctx ignored

        List<ReportRow> rows = filtered.stream().map(t -> {
            Map<String, Object> map = new LinkedHashMap<>();
            map.put("Subject", strOr(t.getSubject(), "(No subject)"));
            map.put("External Participant", strOr(t.getExternalParticipantEmail(), ""));
            map.put("Initiated By", t.getInitiatedBy() != null ? t.getInitiatedBy().getDisplayName() : "");
            map.put("Message Count", t.getMessageCount());
            map.put("Last Message At", t.getLastMessageAt() != null ? t.getLastMessageAt().format(DATETIME_FMT) : "");
            map.put("Created At", t.getCreatedAt() != null ? t.getCreatedAt().format(DATETIME_FMT) : "");
            return createRowWithEntity(map, t.getId() != null ? t.getId().toString() : null, "emailthread");
        }).toList();

        Map<String, String> agg = new LinkedHashMap<>();
        agg.put("Total Records", String.valueOf(filtered.size()));
        return paginateRows(
                List.of("Subject", "External Participant", "Initiated By", "Message Count", "Last Message At", "Created At"),
                rows, page, size, agg);
    }
}

package com.econz.crm.dashboard;

import com.econz.crm.activity.Activity;
import com.econz.crm.activity.ActivityType;
import com.econz.crm.company.Company;
import com.econz.crm.contact.Contact;
import com.econz.crm.dashboard.dto.*;
import com.econz.crm.deal.Deal;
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
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.YearMonth;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
@Slf4j
public class DashboardQueryService {

    @PersistenceContext
    private final EntityManager em;

    private static final DateTimeFormatter DAY_LABEL_FMT = DateTimeFormatter.ofPattern("dd MMM");
    private static final DateTimeFormatter MONTH_LABEL_FMT = DateTimeFormatter.ofPattern("MMM yyyy");
    private static final Locale INDIA_LOCALE = Locale.of("en", "IN");

    private static final List<String> STANDARD_STAGES = List.of(
            "Lead",
            "Appointment Scheduled",
            "Qualified",
            "Qualified to Buy",
            "Presentation Scheduled",
            "Decision Maker Bought-In",
            "Proposal",
            "Negotiation",
            "Contract Sent",
            "Closed Won",
            "Closed Lost"
    );

    private static final Map<String, String> STAGE_COLORS = Map.ofEntries(
            Map.entry("Lead", "#3b82f6"),
            Map.entry("Appointment Scheduled", "#06b6d4"),
            Map.entry("Qualified", "#10b981"),
            Map.entry("Qualified to Buy", "#059669"),
            Map.entry("Presentation Scheduled", "#6366f1"),
            Map.entry("Decision Maker Bought-In", "#8b5cf6"),
            Map.entry("Proposal", "#f59e0b"),
            Map.entry("Negotiation", "#f97316"),
            Map.entry("Contract Sent", "#d97706"),
            Map.entry("Closed Won", "#16a34a"),
            Map.entry("Closed Lost", "#94a3b8")
    );

    // ─────────────────────────────────────────────────────────────────────────
    // 1. Current-State KPIs
    // ─────────────────────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public DashboardKpisDto computeKpis(User user) {
        CriteriaBuilder cb = em.getCriteriaBuilder();

        // Total Companies
        CriteriaQuery<Long> cqComp = cb.createQuery(Long.class);
        Root<Company> rootComp = cqComp.from(Company.class);
        cqComp.select(cb.count(rootComp));
        long totalCompanies = em.createQuery(cqComp).getSingleResult();

        // Total Contacts
        CriteriaQuery<Long> cqContact = cb.createQuery(Long.class);
        Root<Contact> rootContact = cqContact.from(Contact.class);
        cqContact.select(cb.count(rootContact));
        long totalContacts = em.createQuery(cqContact).getSingleResult();

        // Total Deals, Deal Value (Amount), Top Line, Bottom Line
        CriteriaQuery<Object[]> cqDeal = cb.createQuery(Object[].class);
        Root<Deal> rootDeal = cqDeal.from(Deal.class);
        cqDeal.multiselect(
                cb.count(rootDeal),
                cb.coalesce(cb.sum(rootDeal.get("amount")), BigDecimal.ZERO),
                cb.coalesce(cb.sum(rootDeal.get("topLine")), BigDecimal.ZERO),
                cb.coalesce(cb.sum(rootDeal.get("bottomLine")), BigDecimal.ZERO)
        );
        Object[] dealResults = em.createQuery(cqDeal).getSingleResult();
        long totalDeals = ((Number) dealResults[0]).longValue();
        BigDecimal totalDealValue = (BigDecimal) dealResults[1];
        BigDecimal totalTopLine = (BigDecimal) dealResults[2];
        BigDecimal totalBottomLine = (BigDecimal) dealResults[3];

        // Total Activities
        CriteriaQuery<Long> cqAct = cb.createQuery(Long.class);
        Root<Activity> rootAct = cqAct.from(Activity.class);
        cqAct.select(cb.count(rootAct));
        long totalActivities = em.createQuery(cqAct).getSingleResult();

        // Tracked Emails
        CriteriaQuery<Long> cqEmail = cb.createQuery(Long.class);
        Root<Activity> rootEmail = cqEmail.from(Activity.class);
        cqEmail.select(cb.count(rootEmail))
                .where(cb.equal(rootEmail.get("activityType"), ActivityType.EMAIL));
        long trackedEmails = em.createQuery(cqEmail).getSingleResult();

        return DashboardKpisDto.builder()
                .totalCompanies(totalCompanies)
                .totalContacts(totalContacts)
                .totalDeals(totalDeals)
                .totalDealValue(totalDealValue)
                .totalDealValueFormatted(formatCurrency(totalDealValue))
                .totalTopLine(totalTopLine)
                .totalTopLineFormatted(formatCurrency(totalTopLine))
                .totalBottomLine(totalBottomLine)
                .totalBottomLineFormatted(formatCurrency(totalBottomLine))
                .totalActivities(totalActivities)
                .trackedEmails(trackedEmails)
                .build();
    }

    // ─────────────────────────────────────────────────────────────────────────
    // 2. Deals by Stage & Deal Value by Stage
    // ─────────────────────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public List<StageMetricDto> computeDealsByStage(LocalDate from, LocalDate to, User user) {
        CriteriaBuilder cb = em.getCriteriaBuilder();
        CriteriaQuery<Deal> cq = cb.createQuery(Deal.class);
        Root<Deal> root = cq.from(Deal.class);

        List<Predicate> predicates = new ArrayList<>();
        if (from != null) {
            predicates.add(cb.greaterThanOrEqualTo(root.get("createdAt"), from.atStartOfDay()));
        }
        if (to != null) {
            predicates.add(cb.lessThanOrEqualTo(root.get("createdAt"), to.atTime(LocalTime.MAX)));
        }
        if (!predicates.isEmpty()) {
            cq.where(predicates.toArray(new Predicate[0]));
        }

        List<Deal> deals = em.createQuery(cq).getResultList();
        long totalDeals = deals.size();

        Map<String, List<Deal>> grouped = deals.stream()
                .collect(Collectors.groupingBy(d -> d.getDealStage() != null && !d.getDealStage().isBlank()
                        ? d.getDealStage().trim()
                        : "Lead"));

        List<StageMetricDto> result = new ArrayList<>();
        Set<String> seenStages = new HashSet<>();

        // Add standard stages first in defined order
        for (String stage : STANDARD_STAGES) {
            List<Deal> stageDeals = grouped.getOrDefault(stage, Collections.emptyList());
            long count = stageDeals.size();
            BigDecimal sum = stageDeals.stream()
                    .map(d -> d.getAmount() != null ? d.getAmount() : BigDecimal.ZERO)
                    .reduce(BigDecimal.ZERO, BigDecimal::add);
            BigDecimal sumTopLine = stageDeals.stream()
                    .map(d -> d.getTopLine() != null ? d.getTopLine() : BigDecimal.ZERO)
                    .reduce(BigDecimal.ZERO, BigDecimal::add);
            BigDecimal sumBottomLine = stageDeals.stream()
                    .map(d -> d.getBottomLine() != null ? d.getBottomLine() : BigDecimal.ZERO)
                    .reduce(BigDecimal.ZERO, BigDecimal::add);
            double pct = totalDeals > 0 ? (count * 100.0) / totalDeals : 0.0;

            result.add(StageMetricDto.builder()
                    .stage(stage)
                    .count(count)
                    .totalAmount(sum)
                    .totalAmountFormatted(formatCurrency(sum))
                    .totalTopLine(sumTopLine)
                    .totalTopLineFormatted(formatCurrency(sumTopLine))
                    .totalBottomLine(sumBottomLine)
                    .totalBottomLineFormatted(formatCurrency(sumBottomLine))
                    .percentage(Math.round(pct * 10.0) / 10.0)
                    .color(STAGE_COLORS.getOrDefault(stage, "#3b82f6"))
                    .build());
            seenStages.add(stage.toLowerCase());
        }

        // Add any non-standard custom stages present in the data
        for (Map.Entry<String, List<Deal>> entry : grouped.entrySet()) {
            if (!seenStages.contains(entry.getKey().toLowerCase())) {
                List<Deal> stageDeals = entry.getValue();
                long count = stageDeals.size();
                BigDecimal sum = stageDeals.stream()
                        .map(d -> d.getAmount() != null ? d.getAmount() : BigDecimal.ZERO)
                        .reduce(BigDecimal.ZERO, BigDecimal::add);
                BigDecimal sumTopLine = stageDeals.stream()
                        .map(d -> d.getTopLine() != null ? d.getTopLine() : BigDecimal.ZERO)
                        .reduce(BigDecimal.ZERO, BigDecimal::add);
                BigDecimal sumBottomLine = stageDeals.stream()
                        .map(d -> d.getBottomLine() != null ? d.getBottomLine() : BigDecimal.ZERO)
                        .reduce(BigDecimal.ZERO, BigDecimal::add);
                double pct = totalDeals > 0 ? (count * 100.0) / totalDeals : 0.0;

                result.add(StageMetricDto.builder()
                        .stage(entry.getKey())
                        .count(count)
                        .totalAmount(sum)
                        .totalAmountFormatted(formatCurrency(sum))
                        .totalTopLine(sumTopLine)
                        .totalTopLineFormatted(formatCurrency(sumTopLine))
                        .totalBottomLine(sumBottomLine)
                        .totalBottomLineFormatted(formatCurrency(sumBottomLine))
                        .percentage(Math.round(pct * 10.0) / 10.0)
                        .color("#6366f1")
                        .build());
            }
        }

        return result;
    }

    // ─────────────────────────────────────────────────────────────────────────
    // 3. Time Series Growth (Companies, Contacts, Deals)
    // ─────────────────────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public List<TimeSeriesPointDto> computeCompaniesOverTime(LocalDate from, LocalDate to, User user) {
        CriteriaBuilder cb = em.getCriteriaBuilder();
        CriteriaQuery<LocalDateTime> cq = cb.createQuery(LocalDateTime.class);
        Root<Company> root = cq.from(Company.class);

        cq.select(root.get("createdAt"));
        List<Predicate> predicates = new ArrayList<>();
        if (from != null) predicates.add(cb.greaterThanOrEqualTo(root.get("createdAt"), from.atStartOfDay()));
        if (to != null) predicates.add(cb.lessThanOrEqualTo(root.get("createdAt"), to.atTime(LocalTime.MAX)));
        if (!predicates.isEmpty()) cq.where(predicates.toArray(new Predicate[0]));

        List<LocalDateTime> dates = em.createQuery(cq).getResultList();
        return generateTimeSeries(from, to, dates);
    }

    @Transactional(readOnly = true)
    public List<TimeSeriesPointDto> computeContactsOverTime(LocalDate from, LocalDate to, User user) {
        CriteriaBuilder cb = em.getCriteriaBuilder();
        CriteriaQuery<LocalDateTime> cq = cb.createQuery(LocalDateTime.class);
        Root<Contact> root = cq.from(Contact.class);

        cq.select(root.get("createdAt"));
        List<Predicate> predicates = new ArrayList<>();
        if (from != null) predicates.add(cb.greaterThanOrEqualTo(root.get("createdAt"), from.atStartOfDay()));
        if (to != null) predicates.add(cb.lessThanOrEqualTo(root.get("createdAt"), to.atTime(LocalTime.MAX)));
        if (!predicates.isEmpty()) cq.where(predicates.toArray(new Predicate[0]));

        List<LocalDateTime> dates = em.createQuery(cq).getResultList();
        return generateTimeSeries(from, to, dates);
    }

    @Transactional(readOnly = true)
    public List<TimeSeriesPointDto> computeDealsOverTime(LocalDate from, LocalDate to, User user) {
        CriteriaBuilder cb = em.getCriteriaBuilder();
        CriteriaQuery<LocalDateTime> cq = cb.createQuery(LocalDateTime.class);
        Root<Deal> root = cq.from(Deal.class);

        cq.select(root.get("createdAt"));
        List<Predicate> predicates = new ArrayList<>();
        if (from != null) predicates.add(cb.greaterThanOrEqualTo(root.get("createdAt"), from.atStartOfDay()));
        if (to != null) predicates.add(cb.lessThanOrEqualTo(root.get("createdAt"), to.atTime(LocalTime.MAX)));
        if (!predicates.isEmpty()) cq.where(predicates.toArray(new Predicate[0]));

        List<LocalDateTime> dates = em.createQuery(cq).getResultList();
        return generateTimeSeries(from, to, dates);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // 4. Activities by Type & Activities Over Time
    // ─────────────────────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public List<TypeCountDto> computeActivitiesByType(LocalDate from, LocalDate to, User user) {
        CriteriaBuilder cb = em.getCriteriaBuilder();
        CriteriaQuery<Activity> cq = cb.createQuery(Activity.class);
        Root<Activity> root = cq.from(Activity.class);

        List<Predicate> predicates = new ArrayList<>();
        if (from != null) predicates.add(cb.greaterThanOrEqualTo(root.get("activityDate"), from.atStartOfDay()));
        if (to != null) predicates.add(cb.lessThanOrEqualTo(root.get("activityDate"), to.atTime(LocalTime.MAX)));
        if (!predicates.isEmpty()) cq.where(predicates.toArray(new Predicate[0]));

        List<Activity> activities = em.createQuery(cq).getResultList();
        long total = activities.size();

        Map<ActivityType, Long> counts = activities.stream()
                .filter(a -> a.getActivityType() != null)
                .collect(Collectors.groupingBy(Activity::getActivityType, Collectors.counting()));

        List<TypeCountDto> list = new ArrayList<>();
        addTypeCount(list, "Note", "NOTE", counts.getOrDefault(ActivityType.NOTE, 0L), total, "#3b82f6");
        addTypeCount(list, "Call", "CALL", counts.getOrDefault(ActivityType.CALL, 0L), total, "#10b981");
        addTypeCount(list, "Email", "EMAIL", counts.getOrDefault(ActivityType.EMAIL, 0L), total, "#f59e0b");
        addTypeCount(list, "Task", "TASK", counts.getOrDefault(ActivityType.TASK, 0L), total, "#8b5cf6");

        return list;
    }

    private void addTypeCount(List<TypeCountDto> list, String label, String type, long count, long total, String color) {
        double pct = total > 0 ? (count * 100.0) / total : 0.0;
        list.add(TypeCountDto.builder()
                .type(type)
                .label(label)
                .count(count)
                .percentage(Math.round(pct * 10.0) / 10.0)
                .color(color)
                .build());
    }

    @Transactional(readOnly = true)
    public List<TimeSeriesPointDto> computeActivitiesOverTime(LocalDate from, LocalDate to, User user) {
        CriteriaBuilder cb = em.getCriteriaBuilder();
        CriteriaQuery<LocalDateTime> cq = cb.createQuery(LocalDateTime.class);
        Root<Activity> root = cq.from(Activity.class);

        cq.select(root.get("activityDate"));
        List<Predicate> predicates = new ArrayList<>();
        if (from != null) predicates.add(cb.greaterThanOrEqualTo(root.get("activityDate"), from.atStartOfDay()));
        if (to != null) predicates.add(cb.lessThanOrEqualTo(root.get("activityDate"), to.atTime(LocalTime.MAX)));
        if (!predicates.isEmpty()) cq.where(predicates.toArray(new Predicate[0]));

        List<LocalDateTime> dates = em.createQuery(cq).getResultList();
        return generateTimeSeries(from, to, dates);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // 5. Emails (Sent vs Received & Email Activity Over Time)
    // ─────────────────────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public List<DirectionCountDto> computeSentVsReceivedEmails(LocalDate from, LocalDate to, User user) {
        CriteriaBuilder cb = em.getCriteriaBuilder();
        CriteriaQuery<Activity> cq = cb.createQuery(Activity.class);
        Root<Activity> root = cq.from(Activity.class);

        List<Predicate> predicates = new ArrayList<>();
        predicates.add(cb.equal(root.get("activityType"), ActivityType.EMAIL));
        if (from != null) predicates.add(cb.greaterThanOrEqualTo(root.get("activityDate"), from.atStartOfDay()));
        if (to != null) predicates.add(cb.lessThanOrEqualTo(root.get("activityDate"), to.atTime(LocalTime.MAX)));
        cq.where(predicates.toArray(new Predicate[0]));

        List<Activity> emails = em.createQuery(cq).getResultList();
        long total = emails.size();

        long sentCount = emails.stream().filter(a -> {
            String dir = a.getEmailDirection() != null ? a.getEmailDirection() : a.getDirection();
            return dir != null && dir.equalsIgnoreCase("SENT");
        }).count();

        long receivedCount = emails.stream().filter(a -> {
            String dir = a.getEmailDirection() != null ? a.getEmailDirection() : a.getDirection();
            return dir != null && dir.equalsIgnoreCase("RECEIVED");
        }).count();

        // If some emails don't have explicit direction, default to sent or calculate remaining
        if (sentCount + receivedCount < total && sentCount == 0 && receivedCount == 0) {
            sentCount = total;
        }

        double sentPct = total > 0 ? (sentCount * 100.0) / total : 0.0;
        double recvPct = total > 0 ? (receivedCount * 100.0) / total : 0.0;

        return List.of(
                DirectionCountDto.builder()
                        .direction("SENT")
                        .label("Sent")
                        .count(sentCount)
                        .percentage(Math.round(sentPct * 10.0) / 10.0)
                        .color("#3b82f6")
                        .build(),
                DirectionCountDto.builder()
                        .direction("RECEIVED")
                        .label("Received")
                        .count(receivedCount)
                        .percentage(Math.round(recvPct * 10.0) / 10.0)
                        .color("#10b981")
                        .build()
        );
    }

    @Transactional(readOnly = true)
    public List<EmailTimeSeriesPointDto> computeEmailActivityOverTime(LocalDate from, LocalDate to, User user) {
        CriteriaBuilder cb = em.getCriteriaBuilder();
        CriteriaQuery<Activity> cq = cb.createQuery(Activity.class);
        Root<Activity> root = cq.from(Activity.class);

        List<Predicate> predicates = new ArrayList<>();
        predicates.add(cb.equal(root.get("activityType"), ActivityType.EMAIL));
        if (from != null) predicates.add(cb.greaterThanOrEqualTo(root.get("activityDate"), from.atStartOfDay()));
        if (to != null) predicates.add(cb.lessThanOrEqualTo(root.get("activityDate"), to.atTime(LocalTime.MAX)));
        cq.where(predicates.toArray(new Predicate[0]));

        List<Activity> emails = em.createQuery(cq).getResultList();

        boolean isDaily = (from != null && to != null) && from.plusDays(45).isAfter(to);

        if (isDaily && from != null && to != null) {
            Map<LocalDate, List<Activity>> grouped = emails.stream()
                    .filter(a -> a.getActivityDate() != null)
                    .collect(Collectors.groupingBy(a -> a.getActivityDate().toLocalDate()));

            List<EmailTimeSeriesPointDto> points = new ArrayList<>();
            LocalDate current = from;
            while (!current.isAfter(to)) {
                List<Activity> dayEmails = grouped.getOrDefault(current, Collections.emptyList());
                long sent = dayEmails.stream().filter(a -> "SENT".equalsIgnoreCase(a.getEmailDirection() != null ? a.getEmailDirection() : a.getDirection())).count();
                long recv = dayEmails.stream().filter(a -> "RECEIVED".equalsIgnoreCase(a.getEmailDirection() != null ? a.getEmailDirection() : a.getDirection())).count();
                long total = dayEmails.size();
                if (sent + recv == 0 && total > 0) sent = total;

                points.add(EmailTimeSeriesPointDto.builder()
                        .period(current.format(DAY_LABEL_FMT))
                        .date(current.toString())
                        .sentCount(sent)
                        .receivedCount(recv)
                        .totalCount(total)
                        .build());
                current = current.plusDays(1);
            }
            return points;
        } else {
            Map<YearMonth, List<Activity>> grouped = emails.stream()
                    .filter(a -> a.getActivityDate() != null)
                    .collect(Collectors.groupingBy(a -> YearMonth.from(a.getActivityDate())));

            YearMonth startYm = from != null ? YearMonth.from(from) : YearMonth.now().minusMonths(5);
            YearMonth endYm = to != null ? YearMonth.from(to) : YearMonth.now();

            List<EmailTimeSeriesPointDto> points = new ArrayList<>();
            YearMonth currYm = startYm;
            while (!currYm.isAfter(endYm)) {
                List<Activity> monthEmails = grouped.getOrDefault(currYm, Collections.emptyList());
                long sent = monthEmails.stream().filter(a -> "SENT".equalsIgnoreCase(a.getEmailDirection() != null ? a.getEmailDirection() : a.getDirection())).count();
                long recv = monthEmails.stream().filter(a -> "RECEIVED".equalsIgnoreCase(a.getEmailDirection() != null ? a.getEmailDirection() : a.getDirection())).count();
                long total = monthEmails.size();
                if (sent + recv == 0 && total > 0) sent = total;

                points.add(EmailTimeSeriesPointDto.builder()
                        .period(currYm.format(MONTH_LABEL_FMT))
                        .date(currYm.toString())
                        .sentCount(sent)
                        .receivedCount(recv)
                        .totalCount(total)
                        .build());
                currYm = currYm.plusMonths(1);
            }
            return points;
        }
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Helpers
    // ─────────────────────────────────────────────────────────────────────────

    private List<TimeSeriesPointDto> generateTimeSeries(LocalDate from, LocalDate to, List<LocalDateTime> dates) {
        boolean isDaily = (from != null && to != null) && from.plusDays(45).isAfter(to);

        if (isDaily && from != null && to != null) {
            Map<LocalDate, Long> counts = dates.stream()
                    .filter(Objects::nonNull)
                    .collect(Collectors.groupingBy(LocalDateTime::toLocalDate, Collectors.counting()));

            List<TimeSeriesPointDto> points = new ArrayList<>();
            LocalDate current = from;
            while (!current.isAfter(to)) {
                points.add(TimeSeriesPointDto.builder()
                        .period(current.format(DAY_LABEL_FMT))
                        .date(current.toString())
                        .count(counts.getOrDefault(current, 0L))
                        .build());
                current = current.plusDays(1);
            }
            return points;
        } else {
            Map<YearMonth, Long> counts = dates.stream()
                    .filter(Objects::nonNull)
                    .collect(Collectors.groupingBy(YearMonth::from, Collectors.counting()));

            YearMonth startYm = from != null ? YearMonth.from(from) : YearMonth.now().minusMonths(5);
            YearMonth endYm = to != null ? YearMonth.from(to) : YearMonth.now();

            List<TimeSeriesPointDto> points = new ArrayList<>();
            YearMonth currYm = startYm;
            while (!currYm.isAfter(endYm)) {
                points.add(TimeSeriesPointDto.builder()
                        .period(currYm.format(MONTH_LABEL_FMT))
                        .date(currYm.toString())
                        .count(counts.getOrDefault(currYm, 0L))
                        .build());
                currYm = currYm.plusMonths(1);
            }
            return points;
        }
    }

    private String formatCurrency(BigDecimal amount) {
        if (amount == null) return "₹0.00";
        NumberFormat nf = NumberFormat.getCurrencyInstance(INDIA_LOCALE);
        return nf.format(amount).replace("INR", "₹").trim();
    }
}

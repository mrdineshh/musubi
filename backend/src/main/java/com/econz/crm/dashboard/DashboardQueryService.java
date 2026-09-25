package com.econz.crm.dashboard;

import com.econz.crm.access.VisibilityScopeHelper;
import com.econz.crm.access.VisibilityScopeHelper.VisibilityFlags;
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

    private final VisibilityScopeHelper visibilityScopeHelper;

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
        VisibilityFlags vf = visibilityScopeHelper.resolveFlags(user);

        // Total Companies
        CriteriaQuery<Long> cqComp = cb.createQuery(Long.class);
        Root<Company> rootComp = cqComp.from(Company.class);
        cqComp.where(visibilityScopeHelper.companyVisibilityPredicate(cb, cqComp, rootComp, vf));
        cqComp.select(cb.count(rootComp));
        long totalCompanies = em.createQuery(cqComp).getSingleResult();

        // Total Contacts
        CriteriaQuery<Long> cqContact = cb.createQuery(Long.class);
        Root<Contact> rootContact = cqContact.from(Contact.class);
        cqContact.where(visibilityScopeHelper.contactVisibilityPredicate(cb, cqContact, rootContact, vf));
        cqContact.select(cb.count(rootContact));
        long totalContacts = em.createQuery(cqContact).getSingleResult();

        // Total Deals, Deal Value (Amount), Top Line, Bottom Line
        // NOTE: .where() must be called BEFORE .multiselect() on the same CriteriaQuery
        // to avoid JPA returning void from the chained .where() on multiselect's result.
        CriteriaQuery<Object[]> cqDeal = cb.createQuery(Object[].class);
        Root<Deal> rootDeal = cqDeal.from(Deal.class);
        cqDeal.where(visibilityScopeHelper.dealVisibilityPredicate(cb, cqDeal, rootDeal, vf));
        cqDeal.multiselect(
                cb.count(rootDeal),
                cb.coalesce(cb.sum(rootDeal.get("amount")), BigDecimal.ZERO),
                cb.coalesce(cb.sum(rootDeal.get("topLine")), BigDecimal.ZERO),
                cb.coalesce(cb.sum(rootDeal.get("bottomLine")), BigDecimal.ZERO)
        );
        Object[] dealResults = em.createQuery(cqDeal).getSingleResult();
        long totalDeals = (dealResults != null && dealResults[0] != null) ? ((Number) dealResults[0]).longValue() : 0L;
        BigDecimal totalDealValue = (dealResults != null) ? toBigDecimal(dealResults[1]) : BigDecimal.ZERO;
        BigDecimal totalTopLine = (dealResults != null) ? toBigDecimal(dealResults[2]) : BigDecimal.ZERO;
        BigDecimal totalBottomLine = (dealResults != null) ? toBigDecimal(dealResults[3]) : BigDecimal.ZERO;

        // Total Activities
        CriteriaQuery<Long> cqAct = cb.createQuery(Long.class);
        Root<Activity> rootAct = cqAct.from(Activity.class);
        cqAct.where(visibilityScopeHelper.activityVisibilityPredicate(cb, rootAct, vf));
        cqAct.select(cb.count(rootAct));
        long totalActivities = em.createQuery(cqAct).getSingleResult();

        // Tracked Emails (subset of activities)
        CriteriaQuery<Long> cqEmail = cb.createQuery(Long.class);
        Root<Activity> rootEmail = cqEmail.from(Activity.class);
        Predicate emailVisPred = visibilityScopeHelper.activityVisibilityPredicate(cb, rootEmail, vf);
        Predicate emailTypePred = cb.equal(rootEmail.get("activityType"), ActivityType.EMAIL);
        cqEmail.where(cb.and(emailVisPred, emailTypePred));
        cqEmail.select(cb.count(rootEmail));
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

        VisibilityFlags vf = visibilityScopeHelper.resolveFlags(user);
        List<Predicate> predicates = new ArrayList<>();
        predicates.add(visibilityScopeHelper.dealVisibilityPredicate(cb, cq, root, vf));
        if (from != null) predicates.add(cb.greaterThanOrEqualTo(root.get("createdAt"), from.atStartOfDay()));
        if (to != null) predicates.add(cb.lessThanOrEqualTo(root.get("createdAt"), to.atTime(LocalTime.MAX)));
        cq.where(predicates.toArray(new Predicate[0]));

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

        VisibilityFlags vf = visibilityScopeHelper.resolveFlags(user);
        cq.select(root.get("createdAt"));
        List<Predicate> predicates = new ArrayList<>();
        predicates.add(visibilityScopeHelper.companyVisibilityPredicate(cb, cq, root, vf));
        if (from != null) predicates.add(cb.greaterThanOrEqualTo(root.get("createdAt"), from.atStartOfDay()));
        if (to != null) predicates.add(cb.lessThanOrEqualTo(root.get("createdAt"), to.atTime(LocalTime.MAX)));
        cq.where(predicates.toArray(new Predicate[0]));

        List<LocalDateTime> dates = em.createQuery(cq).getResultList();
        return generateTimeSeries(from, to, dates);
    }

    @Transactional(readOnly = true)
    public List<TimeSeriesPointDto> computeContactsOverTime(LocalDate from, LocalDate to, User user) {
        CriteriaBuilder cb = em.getCriteriaBuilder();
        CriteriaQuery<LocalDateTime> cq = cb.createQuery(LocalDateTime.class);
        Root<Contact> root = cq.from(Contact.class);

        VisibilityFlags vf = visibilityScopeHelper.resolveFlags(user);
        cq.select(root.get("createdAt"));
        List<Predicate> predicates = new ArrayList<>();
        predicates.add(visibilityScopeHelper.contactVisibilityPredicate(cb, cq, root, vf));
        if (from != null) predicates.add(cb.greaterThanOrEqualTo(root.get("createdAt"), from.atStartOfDay()));
        if (to != null) predicates.add(cb.lessThanOrEqualTo(root.get("createdAt"), to.atTime(LocalTime.MAX)));
        cq.where(predicates.toArray(new Predicate[0]));

        List<LocalDateTime> dates = em.createQuery(cq).getResultList();
        return generateTimeSeries(from, to, dates);
    }

    @Transactional(readOnly = true)
    public List<TimeSeriesPointDto> computeDealsOverTime(LocalDate from, LocalDate to, User user) {
        CriteriaBuilder cb = em.getCriteriaBuilder();
        CriteriaQuery<LocalDateTime> cq = cb.createQuery(LocalDateTime.class);
        Root<Deal> root = cq.from(Deal.class);

        VisibilityFlags vf = visibilityScopeHelper.resolveFlags(user);
        cq.select(root.get("createdAt"));
        List<Predicate> predicates = new ArrayList<>();
        predicates.add(visibilityScopeHelper.dealVisibilityPredicate(cb, cq, root, vf));
        if (from != null) predicates.add(cb.greaterThanOrEqualTo(root.get("createdAt"), from.atStartOfDay()));
        if (to != null) predicates.add(cb.lessThanOrEqualTo(root.get("createdAt"), to.atTime(LocalTime.MAX)));
        cq.where(predicates.toArray(new Predicate[0]));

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

        VisibilityFlags vf = visibilityScopeHelper.resolveFlags(user);
        List<Predicate> predicates = new ArrayList<>();
        predicates.add(visibilityScopeHelper.activityVisibilityPredicate(cb, root, vf));
        if (from != null) predicates.add(cb.greaterThanOrEqualTo(root.get("activityDate"), from.atStartOfDay()));
        if (to != null) predicates.add(cb.lessThanOrEqualTo(root.get("activityDate"), to.atTime(LocalTime.MAX)));
        cq.where(predicates.toArray(new Predicate[0]));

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

        VisibilityFlags vf = visibilityScopeHelper.resolveFlags(user);
        cq.select(root.get("activityDate"));
        List<Predicate> predicates = new ArrayList<>();
        predicates.add(visibilityScopeHelper.activityVisibilityPredicate(cb, root, vf));
        if (from != null) predicates.add(cb.greaterThanOrEqualTo(root.get("activityDate"), from.atStartOfDay()));
        if (to != null) predicates.add(cb.lessThanOrEqualTo(root.get("activityDate"), to.atTime(LocalTime.MAX)));
        cq.where(predicates.toArray(new Predicate[0]));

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

        VisibilityFlags vf = visibilityScopeHelper.resolveFlags(user);
        List<Predicate> predicates = new ArrayList<>();
        predicates.add(visibilityScopeHelper.activityVisibilityPredicate(cb, root, vf));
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

        VisibilityFlags vf = visibilityScopeHelper.resolveFlags(user);
        List<Predicate> predicates = new ArrayList<>();
        predicates.add(visibilityScopeHelper.activityVisibilityPredicate(cb, root, vf));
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

    private BigDecimal toBigDecimal(Object val) {
        if (val == null) return BigDecimal.ZERO;
        if (val instanceof BigDecimal bd) return bd;
        if (val instanceof Number n) return BigDecimal.valueOf(n.doubleValue());
        return BigDecimal.ZERO;
    }

    // ─────────────────────────────────────────────────────────────────────────
    // 6. Role-Specific: Deals by Owner / Deal Value by Owner
    // ─────────────────────────────────────────────────────────────────────────

    private static final List<String> CHART_COLORS = List.of(
            "#3b82f6", "#10b981", "#f59e0b", "#8b5cf6", "#ef4444",
            "#06b6d4", "#f97316", "#6366f1", "#ec4899", "#14b8a6"
    );

    /**
     * Deals grouped by owner within the user's accessible dataset.
     * Returns count and deal value per owner, sorted by count descending.
     */
    @Transactional(readOnly = true)
    public List<BreakdownMetricDto> computeDealsByOwner(LocalDate from, LocalDate to, User user) {
        CriteriaBuilder cb = em.getCriteriaBuilder();
        CriteriaQuery<Deal> cq = cb.createQuery(Deal.class);
        Root<Deal> root = cq.from(Deal.class);

        VisibilityFlags vf = visibilityScopeHelper.resolveFlags(user);
        List<Predicate> predicates = new ArrayList<>();
        predicates.add(visibilityScopeHelper.dealVisibilityPredicate(cb, cq, root, vf));
        if (from != null) predicates.add(cb.greaterThanOrEqualTo(root.get("createdAt"), from.atStartOfDay()));
        if (to != null) predicates.add(cb.lessThanOrEqualTo(root.get("createdAt"), to.atTime(LocalTime.MAX)));
        cq.where(predicates.toArray(new Predicate[0]));

        List<Deal> deals = em.createQuery(cq).getResultList();

        // Group by owner
        Map<String, List<Deal>> byOwner = new LinkedHashMap<>();
        for (Deal d : deals) {
            String ownerLabel = (d.getDealOwner() != null)
                    ? d.getDealOwner().getDisplayName()
                    : "Unassigned";
            String ownerId = (d.getDealOwner() != null)
                    ? d.getDealOwner().getId().toString()
                    : "unassigned";
            byOwner.computeIfAbsent(ownerId + "|" + ownerLabel, k -> new ArrayList<>()).add(d);
        }

        List<BreakdownMetricDto> result = new ArrayList<>();
        int colorIdx = 0;
        for (Map.Entry<String, List<Deal>> entry : byOwner.entrySet()) {
            String[] keyParts = entry.getKey().split("\\|", 2);
            List<Deal> ownerDeals = entry.getValue();
            BigDecimal total = ownerDeals.stream()
                    .map(d -> d.getAmount() != null ? d.getAmount() : BigDecimal.ZERO)
                    .reduce(BigDecimal.ZERO, BigDecimal::add);
            long closedWon = ownerDeals.stream()
                    .filter(d -> "Closed Won".equalsIgnoreCase(d.getDealStage())).count();
            result.add(BreakdownMetricDto.builder()
                    .id(keyParts[0])
                    .label(keyParts.length > 1 ? keyParts[1] : keyParts[0])
                    .count(ownerDeals.size())
                    .secondaryCount(closedWon)
                    .totalAmountRaw(total.doubleValue())
                    .totalAmount(formatCurrency(total))
                    .color(CHART_COLORS.get(colorIdx % CHART_COLORS.size()))
                    .build());
            colorIdx++;
        }
        result.sort(Comparator.comparingLong(BreakdownMetricDto::getCount).reversed());
        return result;
    }

    /**
     * Activity counts grouped by creator within the user's accessible dataset.
     */
    @Transactional(readOnly = true)
    public List<BreakdownMetricDto> computeActivitiesByOwner(LocalDate from, LocalDate to, User user) {
        CriteriaBuilder cb = em.getCriteriaBuilder();
        CriteriaQuery<Activity> cq = cb.createQuery(Activity.class);
        Root<Activity> root = cq.from(Activity.class);

        VisibilityFlags vf = visibilityScopeHelper.resolveFlags(user);
        List<Predicate> predicates = new ArrayList<>();
        predicates.add(visibilityScopeHelper.activityVisibilityPredicate(cb, root, vf));
        if (from != null) predicates.add(cb.greaterThanOrEqualTo(root.get("activityDate"), from.atStartOfDay()));
        if (to != null) predicates.add(cb.lessThanOrEqualTo(root.get("activityDate"), to.atTime(LocalTime.MAX)));
        cq.where(predicates.toArray(new Predicate[0]));

        List<Activity> activities = em.createQuery(cq).getResultList();

        Map<String, List<Activity>> byCreator = new LinkedHashMap<>();
        for (Activity a : activities) {
            String creatorLabel = (a.getCreatedBy() != null)
                    ? a.getCreatedBy().getDisplayName()
                    : "Unknown";
            String creatorId = (a.getCreatedBy() != null)
                    ? a.getCreatedBy().getId().toString()
                    : "unknown";
            byCreator.computeIfAbsent(creatorId + "|" + creatorLabel, k -> new ArrayList<>()).add(a);
        }

        List<BreakdownMetricDto> result = new ArrayList<>();
        int colorIdx = 0;
        for (Map.Entry<String, List<Activity>> entry : byCreator.entrySet()) {
            String[] keyParts = entry.getKey().split("\\|", 2);
            result.add(BreakdownMetricDto.builder()
                    .id(keyParts[0])
                    .label(keyParts.length > 1 ? keyParts[1] : keyParts[0])
                    .count(entry.getValue().size())
                    .color(CHART_COLORS.get(colorIdx % CHART_COLORS.size()))
                    .build());
            colorIdx++;
        }
        result.sort(Comparator.comparingLong(BreakdownMetricDto::getCount).reversed());
        return result;
    }

    // ─────────────────────────────────────────────────────────────────────────
    // 7. Role-Specific: Records by Team / Deal Value by Team
    // (ADMIN and SUPER_ADMIN — canSeeAll=true so visibility is unrestricted)
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Deal count and value grouped by the deal's assigned team.
     * For admin-level users — visibility predicate is conjunction() so all deals included.
     */
    @Transactional(readOnly = true)
    public List<BreakdownMetricDto> computeDealValueByTeam(LocalDate from, LocalDate to, User user) {
        CriteriaBuilder cb = em.getCriteriaBuilder();
        CriteriaQuery<Deal> cq = cb.createQuery(Deal.class);
        Root<Deal> root = cq.from(Deal.class);

        VisibilityFlags vf = visibilityScopeHelper.resolveFlags(user);
        List<Predicate> predicates = new ArrayList<>();
        predicates.add(visibilityScopeHelper.dealVisibilityPredicate(cb, cq, root, vf));
        if (from != null) predicates.add(cb.greaterThanOrEqualTo(root.get("createdAt"), from.atStartOfDay()));
        if (to != null) predicates.add(cb.lessThanOrEqualTo(root.get("createdAt"), to.atTime(LocalTime.MAX)));
        cq.where(predicates.toArray(new Predicate[0]));

        List<Deal> deals = em.createQuery(cq).getResultList();

        Map<String, List<Deal>> byTeam = new LinkedHashMap<>();
        for (Deal d : deals) {
            String teamLabel = (d.getAssignedTeam() != null)
                    ? d.getAssignedTeam().getName()
                    : "No Team";
            String teamId = (d.getAssignedTeam() != null)
                    ? d.getAssignedTeam().getId().toString()
                    : "none";
            byTeam.computeIfAbsent(teamId + "|" + teamLabel, k -> new ArrayList<>()).add(d);
        }

        List<BreakdownMetricDto> result = new ArrayList<>();
        int colorIdx = 0;
        for (Map.Entry<String, List<Deal>> entry : byTeam.entrySet()) {
            String[] keyParts = entry.getKey().split("\\|", 2);
            List<Deal> teamDeals = entry.getValue();
            BigDecimal total = teamDeals.stream()
                    .map(d -> d.getAmount() != null ? d.getAmount() : BigDecimal.ZERO)
                    .reduce(BigDecimal.ZERO, BigDecimal::add);
            result.add(BreakdownMetricDto.builder()
                    .id(keyParts[0])
                    .label(keyParts.length > 1 ? keyParts[1] : keyParts[0])
                    .count(teamDeals.size())
                    .totalAmountRaw(total.doubleValue())
                    .totalAmount(formatCurrency(total))
                    .color(CHART_COLORS.get(colorIdx % CHART_COLORS.size()))
                    .build());
            colorIdx++;
        }
        result.sort(Comparator.comparingLong(BreakdownMetricDto::getCount).reversed());
        return result;
    }

    // ─────────────────────────────────────────────────────────────────────────
    // 8. Role-Specific: Super Admin — Users by Role, Activities by Role
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Count of users grouped by role (Super Admin only).
     */
    @Transactional(readOnly = true)
    public List<BreakdownMetricDto> computeUsersByRole() {
        List<Object[]> rows = em.createQuery(
                "SELECT u.role.name, COUNT(u) FROM User u WHERE u.isActive = true GROUP BY u.role.name",
                Object[].class
        ).getResultList();

        List<BreakdownMetricDto> result = new ArrayList<>();
        int colorIdx = 0;
        for (Object[] row : rows) {
            String roleName = row[0] != null ? (String) row[0] : "No Role";
            long count = ((Number) row[1]).longValue();
            result.add(BreakdownMetricDto.builder()
                    .id(roleName)
                    .label(formatRoleName(roleName))
                    .count(count)
                    .color(CHART_COLORS.get(colorIdx % CHART_COLORS.size()))
                    .build());
            colorIdx++;
        }
        return result;
    }

    /**
     * Activity counts grouped by the creator's role (Super Admin only).
     */
    @Transactional(readOnly = true)
    public List<BreakdownMetricDto> computeActivitiesByRole(LocalDate from, LocalDate to) {
        List<Predicate> predicates = new ArrayList<>();
        String jpql = "SELECT u.role.name, COUNT(a) FROM Activity a " +
                "JOIN a.createdBy u " +
                "WHERE 1=1" +
                (from != null ? " AND a.activityDate >= :from" : "") +
                (to != null ? " AND a.activityDate <= :to" : "") +
                " GROUP BY u.role.name";

        var query = em.createQuery(jpql, Object[].class);
        if (from != null) query.setParameter("from", from.atStartOfDay());
        if (to != null) query.setParameter("to", to.atTime(LocalTime.MAX));
        List<Object[]> rows = query.getResultList();

        List<BreakdownMetricDto> result = new ArrayList<>();
        int colorIdx = 0;
        for (Object[] row : rows) {
            String roleName = row[0] != null ? (String) row[0] : "Unknown";
            long count = ((Number) row[1]).longValue();
            result.add(BreakdownMetricDto.builder()
                    .id(roleName)
                    .label(formatRoleName(roleName))
                    .count(count)
                    .color(CHART_COLORS.get(colorIdx % CHART_COLORS.size()))
                    .build());
            colorIdx++;
        }
        return result;
    }

    /**
     * Records created by role (companies + contacts + deals) — Super Admin only.
     */
    @Transactional(readOnly = true)
    public List<BreakdownMetricDto> computeRecordsCreatedByRole(LocalDate from, LocalDate to) {
        // companies by role
        String compJpql = "SELECT u.role.name, COUNT(c) FROM Company c JOIN c.createdBy u WHERE 1=1" +
                (from != null ? " AND c.createdAt >= :from" : "") +
                (to != null ? " AND c.createdAt <= :to" : "") +
                " GROUP BY u.role.name";
        // contacts by role
        String contJpql = "SELECT u.role.name, COUNT(ct) FROM Contact ct JOIN ct.createdBy u WHERE 1=1" +
                (from != null ? " AND ct.createdAt >= :from" : "") +
                (to != null ? " AND ct.createdAt <= :to" : "") +
                " GROUP BY u.role.name";
        // deals by role
        String dealJpql = "SELECT u.role.name, COUNT(d) FROM Deal d JOIN d.createdBy u WHERE 1=1" +
                (from != null ? " AND d.createdAt >= :from" : "") +
                (to != null ? " AND d.createdAt <= :to" : "") +
                " GROUP BY u.role.name";

        Map<String, long[]> roleTotals = new LinkedHashMap<>();
        for (String jpql : new String[]{compJpql, contJpql, dealJpql}) {
            var q = em.createQuery(jpql, Object[].class);
            if (from != null) q.setParameter("from", from.atStartOfDay());
            if (to != null) q.setParameter("to", to.atTime(LocalTime.MAX));
            for (Object[] row : q.getResultList()) {
                String roleName = row[0] != null ? (String) row[0] : "Unknown";
                long count = ((Number) row[1]).longValue();
                roleTotals.computeIfAbsent(roleName, k -> new long[1])[0] += count;
            }
        }

        List<BreakdownMetricDto> result = new ArrayList<>();
        int colorIdx = 0;
        for (Map.Entry<String, long[]> entry : roleTotals.entrySet()) {
            result.add(BreakdownMetricDto.builder()
                    .id(entry.getKey())
                    .label(formatRoleName(entry.getKey()))
                    .count(entry.getValue()[0])
                    .color(CHART_COLORS.get(colorIdx % CHART_COLORS.size()))
                    .build());
            colorIdx++;
        }
        result.sort(Comparator.comparingLong(BreakdownMetricDto::getCount).reversed());
        return result;
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Helpers
    // ─────────────────────────────────────────────────────────────────────────

    private String formatRoleName(String roleName) {
        if (roleName == null) return "Unknown";
        return switch (roleName.toUpperCase()) {
            case "SUPER_ADMIN" -> "Super Admin";
            case "ADMIN" -> "Admin";
            case "SALES_MANAGER" -> "Sales Manager";
            case "SALES_REPRESENTATIVE" -> "Sales Representative";
            case "VIEWER" -> "Viewer";
            default -> roleName;
        };
    }
}


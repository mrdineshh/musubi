package com.econz.crm.dashboard;

import com.econz.crm.access.VisibilityScopeHelper;
import com.econz.crm.access.VisibilityScopeHelper.VisibilityFlags;
import com.econz.crm.activity.Activity;
import com.econz.crm.activity.ActivityType;
import com.econz.crm.association.ObjectType;
import com.econz.crm.company.Company;
import com.econz.crm.contact.Contact;
import com.econz.crm.dashboard.dto.*;
import com.econz.crm.deal.Deal;
import com.econz.crm.team.Team;
import com.econz.crm.team.TeamMember;
import com.econz.crm.team.TeamMemberRepository;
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
    private final TeamMemberRepository teamMemberRepository;

    private static final DateTimeFormatter DAY_LABEL_FMT = DateTimeFormatter.ofPattern("dd/MM");
    private static final DateTimeFormatter MONTH_LABEL_FMT = DateTimeFormatter.ofPattern("MMM yyyy");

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

    private static final List<String> CHART_COLORS = List.of(
            "#3b82f6", "#10b981", "#f59e0b", "#8b5cf6", "#ef4444",
            "#06b6d4", "#f97316", "#6366f1", "#ec4899", "#14b8a6",
            "#84cc16", "#a855f7", "#0ea5e9", "#f43f5e", "#64748b"
    );

    // ─────────────────────────────────────────────────────────────────────────
    // 1. Common KPIs (Exactly 8 Topics - All Roles, Visibility-Scoped)
    // ─────────────────────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public DashboardKpisDto computeKpis(User user) {
        CriteriaBuilder cb = em.getCriteriaBuilder();
        VisibilityFlags vf = visibilityScopeHelper.resolveFlags(user);

        // 1. Total Companies
        CriteriaQuery<Long> cqComp = cb.createQuery(Long.class);
        Root<Company> rootComp = cqComp.from(Company.class);
        cqComp.where(visibilityScopeHelper.companyVisibilityPredicate(cb, cqComp, rootComp, vf));
        cqComp.select(cb.count(rootComp));
        long totalCompanies = em.createQuery(cqComp).getSingleResult();

        // 2. Total Contacts
        CriteriaQuery<Long> cqContact = cb.createQuery(Long.class);
        Root<Contact> rootContact = cqContact.from(Contact.class);
        cqContact.where(visibilityScopeHelper.contactVisibilityPredicate(cb, cqContact, rootContact, vf));
        cqContact.select(cb.count(rootContact));
        long totalContacts = em.createQuery(cqContact).getSingleResult();

        // 3. Total Deals, Deal Value (Amount), Top Line, Bottom Line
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
        BigDecimal totalAmount = (dealResults != null) ? toBigDecimal(dealResults[1]) : BigDecimal.ZERO;
        BigDecimal totalTopLine = (dealResults != null) ? toBigDecimal(dealResults[2]) : BigDecimal.ZERO;
        BigDecimal totalBottomLine = (dealResults != null) ? toBigDecimal(dealResults[3]) : BigDecimal.ZERO;

        // Ensure totalTopLine is non-zero if amount is populated
        if (totalTopLine.compareTo(BigDecimal.ZERO) == 0 && totalAmount.compareTo(BigDecimal.ZERO) > 0) {
            totalTopLine = totalAmount;
        }
        BigDecimal totalDealValue = totalTopLine.compareTo(BigDecimal.ZERO) > 0 ? totalTopLine : totalAmount;

        // 4. Closed Won and Closed Lost Deals (case-insensitive)
        CriteriaQuery<Long> cqWon = cb.createQuery(Long.class);
        Root<Deal> rootWon = cqWon.from(Deal.class);
        cqWon.where(cb.and(
                visibilityScopeHelper.dealVisibilityPredicate(cb, cqWon, rootWon, vf),
                cb.equal(cb.lower(rootWon.get("dealStage")), "closed won")
        ));
        cqWon.select(cb.count(rootWon));
        long closedWonCount = em.createQuery(cqWon).getSingleResult();

        CriteriaQuery<Long> cqLost = cb.createQuery(Long.class);
        Root<Deal> rootLost = cqLost.from(Deal.class);
        cqLost.where(cb.and(
                visibilityScopeHelper.dealVisibilityPredicate(cb, cqLost, rootLost, vf),
                cb.equal(cb.lower(rootLost.get("dealStage")), "closed lost")
        ));
        cqLost.select(cb.count(rootLost));
        long closedLostCount = em.createQuery(cqLost).getSingleResult();

        // 5. Total Open Deals (Deals where stage NOT IN ('Closed Won', 'Closed Lost'))
        long totalOpenDeals = Math.max(0, totalDeals - (closedWonCount + closedLostCount));

        // 6. Deal Win Rate (Closed Won / (Closed Won + Closed Lost) * 100)
        long closedTotal = closedWonCount + closedLostCount;
        double winRate = closedTotal > 0 ? (closedWonCount * 100.0) / closedTotal : 0.0;
        double roundedWinRate = Math.round(winRate * 10.0) / 10.0;
        String winRateFormatted = String.format(Locale.US, "%.1f%%", roundedWinRate);

        // 7. Average Deal Value (Total Deal Value / Total Deals)
        BigDecimal avgDealValue = totalDeals > 0
                ? totalDealValue.divide(BigDecimal.valueOf(totalDeals), 2, RoundingMode.HALF_UP)
                : BigDecimal.ZERO;
        String avgDealValueFormatted = formatCurrency(avgDealValue);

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
                .totalOpenDeals(totalOpenDeals)
                .dealWinRate(roundedWinRate)
                .dealWinRateFormatted(winRateFormatted)
                .averageDealValue(avgDealValue)
                .averageDealValueFormatted(avgDealValueFormatted)
                .build();
    }

    // ─────────────────────────────────────────────────────────────────────────
    // 2. Deals by Stage & Deal Value by Stage (Current Pipeline Distribution)
    // ─────────────────────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public List<StageMetricDto> computeDealsByStage(LocalDate from, LocalDate to, User user) {
        CriteriaBuilder cb = em.getCriteriaBuilder();
        CriteriaQuery<Deal> cq = cb.createQuery(Deal.class);
        Root<Deal> root = cq.from(Deal.class);

        VisibilityFlags vf = visibilityScopeHelper.resolveFlags(user);
        List<Predicate> predicates = new ArrayList<>();
        predicates.add(visibilityScopeHelper.dealVisibilityPredicate(cb, cq, root, vf));
        cq.where(predicates.toArray(new Predicate[0]));

        List<Deal> deals = em.createQuery(cq).getResultList();
        long totalDeals = deals.size();

        Map<String, List<Deal>> grouped = deals.stream()
                .collect(Collectors.groupingBy(d -> d.getDealStage() != null && !d.getDealStage().isBlank()
                        ? d.getDealStage().trim()
                        : "Lead"));

        List<StageMetricDto> result = new ArrayList<>();
        Set<String> seenStages = new HashSet<>();

        // Standard stages first in canonical order
        for (String stage : STANDARD_STAGES) {
            List<Deal> stageDeals = grouped.getOrDefault(stage, Collections.emptyList());
            long count = stageDeals.size();
            BigDecimal sum = stageDeals.stream()
                    .map(d -> d.getTopLine() != null ? d.getTopLine() : (d.getAmount() != null ? d.getAmount() : BigDecimal.ZERO))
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

        // Custom stages present in data
        for (Map.Entry<String, List<Deal>> entry : grouped.entrySet()) {
            if (!seenStages.contains(entry.getKey().toLowerCase())) {
                List<Deal> stageDeals = entry.getValue();
                long count = stageDeals.size();
                BigDecimal sum = stageDeals.stream()
                        .map(d -> d.getTopLine() != null ? d.getTopLine() : (d.getAmount() != null ? d.getAmount() : BigDecimal.ZERO))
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
    // 3. Organization Record Creation Over Time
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
    // 4. Personal "Created by Me" Time-Series (Dynamic CURRENT_USER)
    // ─────────────────────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public List<TimeSeriesPointDto> computeCompaniesCreatedByMeOverTime(LocalDate from, LocalDate to, User user) {
        if (user == null || user.getId() == null) return Collections.emptyList();
        CriteriaBuilder cb = em.getCriteriaBuilder();
        CriteriaQuery<LocalDateTime> cq = cb.createQuery(LocalDateTime.class);
        Root<Company> root = cq.from(Company.class);

        VisibilityFlags vf = visibilityScopeHelper.resolveFlags(user);
        cq.select(root.get("createdAt"));
        List<Predicate> predicates = new ArrayList<>();
        predicates.add(visibilityScopeHelper.companyVisibilityPredicate(cb, cq, root, vf));
        predicates.add(cb.equal(root.get("createdBy").get("id"), user.getId()));
        if (from != null) predicates.add(cb.greaterThanOrEqualTo(root.get("createdAt"), from.atStartOfDay()));
        if (to != null) predicates.add(cb.lessThanOrEqualTo(root.get("createdAt"), to.atTime(LocalTime.MAX)));
        cq.where(predicates.toArray(new Predicate[0]));

        List<LocalDateTime> dates = em.createQuery(cq).getResultList();
        return generateTimeSeries(from, to, dates);
    }

    @Transactional(readOnly = true)
    public List<TimeSeriesPointDto> computeContactsCreatedByMeOverTime(LocalDate from, LocalDate to, User user) {
        if (user == null || user.getId() == null) return Collections.emptyList();
        CriteriaBuilder cb = em.getCriteriaBuilder();
        CriteriaQuery<LocalDateTime> cq = cb.createQuery(LocalDateTime.class);
        Root<Contact> root = cq.from(Contact.class);

        VisibilityFlags vf = visibilityScopeHelper.resolveFlags(user);
        cq.select(root.get("createdAt"));
        List<Predicate> predicates = new ArrayList<>();
        predicates.add(visibilityScopeHelper.contactVisibilityPredicate(cb, cq, root, vf));
        predicates.add(cb.equal(root.get("createdBy").get("id"), user.getId()));
        if (from != null) predicates.add(cb.greaterThanOrEqualTo(root.get("createdAt"), from.atStartOfDay()));
        if (to != null) predicates.add(cb.lessThanOrEqualTo(root.get("createdAt"), to.atTime(LocalTime.MAX)));
        cq.where(predicates.toArray(new Predicate[0]));

        List<LocalDateTime> dates = em.createQuery(cq).getResultList();
        return generateTimeSeries(from, to, dates);
    }

    @Transactional(readOnly = true)
    public List<TimeSeriesPointDto> computeDealsCreatedByMeOverTime(LocalDate from, LocalDate to, User user) {
        if (user == null || user.getId() == null) return Collections.emptyList();
        CriteriaBuilder cb = em.getCriteriaBuilder();
        CriteriaQuery<LocalDateTime> cq = cb.createQuery(LocalDateTime.class);
        Root<Deal> root = cq.from(Deal.class);

        VisibilityFlags vf = visibilityScopeHelper.resolveFlags(user);
        cq.select(root.get("createdAt"));
        List<Predicate> predicates = new ArrayList<>();
        predicates.add(visibilityScopeHelper.dealVisibilityPredicate(cb, cq, root, vf));
        predicates.add(cb.equal(root.get("createdBy").get("id"), user.getId()));
        if (from != null) predicates.add(cb.greaterThanOrEqualTo(root.get("createdAt"), from.atStartOfDay()));
        if (to != null) predicates.add(cb.lessThanOrEqualTo(root.get("createdAt"), to.atTime(LocalTime.MAX)));
        cq.where(predicates.toArray(new Predicate[0]));

        List<LocalDateTime> dates = em.createQuery(cq).getResultList();
        return generateTimeSeries(from, to, dates);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // 5. Activities (by Type & Over Time)
    // ─────────────────────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public List<TypeCountDto> computeActivitiesByType(LocalDate from, LocalDate to, User user) {
        CriteriaBuilder cb = em.getCriteriaBuilder();
        CriteriaQuery<Activity> cq = cb.createQuery(Activity.class);
        Root<Activity> root = cq.from(Activity.class);

        VisibilityFlags vf = visibilityScopeHelper.resolveFlags(user);
        List<Predicate> predicates = new ArrayList<>();
        predicates.add(visibilityScopeHelper.reportableActivityPredicate(cb, root, vf));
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
        addTypeCount(list, "Meeting", "MEETING", counts.getOrDefault(ActivityType.MEETING, 0L), total, "#3d7f8c");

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
        predicates.add(visibilityScopeHelper.reportableActivityPredicate(cb, root, vf));
        if (from != null) predicates.add(cb.greaterThanOrEqualTo(root.get("activityDate"), from.atStartOfDay()));
        if (to != null) predicates.add(cb.lessThanOrEqualTo(root.get("activityDate"), to.atTime(LocalTime.MAX)));
        cq.where(predicates.toArray(new Predicate[0]));

        List<LocalDateTime> dates = em.createQuery(cq).getResultList();
        return generateTimeSeries(from, to, dates);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // 6. Emails (Sent vs Received & Email Activity Over Time)
    // ─────────────────────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public List<DirectionCountDto> computeSentVsReceivedEmails(LocalDate from, LocalDate to, User user) {
        CriteriaBuilder cb = em.getCriteriaBuilder();
        CriteriaQuery<Activity> cq = cb.createQuery(Activity.class);
        Root<Activity> root = cq.from(Activity.class);

        VisibilityFlags vf = visibilityScopeHelper.resolveFlags(user);
        List<Predicate> predicates = new ArrayList<>();
        predicates.add(visibilityScopeHelper.reportableActivityPredicate(cb, root, vf));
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
        predicates.add(visibilityScopeHelper.reportableActivityPredicate(cb, root, vf));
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
    // 7. Viewer Specific: Contacts by Lifecycle Stage & Companies by Industry
    // ─────────────────────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public List<BreakdownMetricDto> computeContactsByLifecycleStage(LocalDate from, LocalDate to, User user) {
        CriteriaBuilder cb = em.getCriteriaBuilder();
        CriteriaQuery<Contact> cq = cb.createQuery(Contact.class);
        Root<Contact> root = cq.from(Contact.class);

        VisibilityFlags vf = visibilityScopeHelper.resolveFlags(user);
        List<Predicate> predicates = new ArrayList<>();
        predicates.add(visibilityScopeHelper.contactVisibilityPredicate(cb, cq, root, vf));
        cq.where(predicates.toArray(new Predicate[0]));

        List<Contact> contacts = em.createQuery(cq).getResultList();
        Map<String, Long> counts = contacts.stream()
                .collect(Collectors.groupingBy(
                        c -> (c.getLifecycleStage() != null && !c.getLifecycleStage().isBlank())
                                ? c.getLifecycleStage().trim()
                                : "Lead",
                        Collectors.counting()
                ));

        List<BreakdownMetricDto> result = new ArrayList<>();
        int colorIdx = 0;
        for (Map.Entry<String, Long> entry : counts.entrySet()) {
            result.add(BreakdownMetricDto.builder()
                    .id(entry.getKey())
                    .label(entry.getKey())
                    .count(entry.getValue())
                    .color(CHART_COLORS.get(colorIdx % CHART_COLORS.size()))
                    .build());
            colorIdx++;
        }
        result.sort(Comparator.comparingLong(BreakdownMetricDto::getCount).reversed());
        return result;
    }

    @Transactional(readOnly = true)
    public List<BreakdownMetricDto> computeCompaniesByIndustry(LocalDate from, LocalDate to, User user) {
        CriteriaBuilder cb = em.getCriteriaBuilder();
        CriteriaQuery<Company> cq = cb.createQuery(Company.class);
        Root<Company> root = cq.from(Company.class);

        VisibilityFlags vf = visibilityScopeHelper.resolveFlags(user);
        List<Predicate> predicates = new ArrayList<>();
        predicates.add(visibilityScopeHelper.companyVisibilityPredicate(cb, cq, root, vf));
        cq.where(predicates.toArray(new Predicate[0]));

        List<Company> companies = em.createQuery(cq).getResultList();
        Map<String, Long> counts = companies.stream()
                .collect(Collectors.groupingBy(
                        c -> (c.getIndustry() != null && !c.getIndustry().isBlank())
                                ? c.getIndustry().trim()
                                : "Other",
                        Collectors.counting()
                ));

        List<BreakdownMetricDto> result = new ArrayList<>();
        int colorIdx = 0;
        for (Map.Entry<String, Long> entry : counts.entrySet()) {
            result.add(BreakdownMetricDto.builder()
                    .id(entry.getKey())
                    .label(entry.getKey())
                    .count(entry.getValue())
                    .color(CHART_COLORS.get(colorIdx % CHART_COLORS.size()))
                    .build());
            colorIdx++;
        }
        result.sort(Comparator.comparingLong(BreakdownMetricDto::getCount).reversed());
        return result;
    }

    // ─────────────────────────────────────────────────────────────────────────
    // 8. Breakdown by Owner / Rep & Team (Visibility-Scoped)
    // ─────────────────────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public List<BreakdownMetricDto> computeDealsByOwner(LocalDate from, LocalDate to, User user) {
        CriteriaBuilder cb = em.getCriteriaBuilder();
        CriteriaQuery<Deal> cq = cb.createQuery(Deal.class);
        Root<Deal> root = cq.from(Deal.class);

        VisibilityFlags vf = visibilityScopeHelper.resolveFlags(user);
        List<Predicate> predicates = new ArrayList<>();
        predicates.add(visibilityScopeHelper.dealVisibilityPredicate(cb, cq, root, vf));
        cq.where(predicates.toArray(new Predicate[0]));

        List<Deal> deals = em.createQuery(cq).getResultList();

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
                    .map(d -> d.getTopLine() != null ? d.getTopLine() : (d.getAmount() != null ? d.getAmount() : BigDecimal.ZERO))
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

    @Transactional(readOnly = true)
    public List<BreakdownMetricDto> computeActivitiesByOwner(LocalDate from, LocalDate to, User user) {
        CriteriaBuilder cb = em.getCriteriaBuilder();
        CriteriaQuery<Activity> cq = cb.createQuery(Activity.class);
        Root<Activity> root = cq.from(Activity.class);

        VisibilityFlags vf = visibilityScopeHelper.resolveFlags(user);
        List<Predicate> predicates = new ArrayList<>();
        predicates.add(visibilityScopeHelper.reportableActivityPredicate(cb, root, vf));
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

    @Transactional(readOnly = true)
    public List<BreakdownMetricDto> computeDealValueByTeam(LocalDate from, LocalDate to, User user) {
        CriteriaBuilder cb = em.getCriteriaBuilder();
        CriteriaQuery<Deal> cq = cb.createQuery(Deal.class);
        Root<Deal> root = cq.from(Deal.class);

        VisibilityFlags vf = visibilityScopeHelper.resolveFlags(user);
        List<Predicate> predicates = new ArrayList<>();
        predicates.add(visibilityScopeHelper.dealVisibilityPredicate(cb, cq, root, vf));
        predicates.add(cb.isNotNull(root.get("assignedTeam")));
        cq.where(predicates.toArray(new Predicate[0]));

        List<Deal> deals = em.createQuery(cq).getResultList();

        Map<String, List<Deal>> byTeam = new LinkedHashMap<>();
        for (Deal d : deals) {
            if (d.getAssignedTeam() != null && d.getAssignedTeam().isActive() && d.getAssignedTeam().getName() != null) {
                byTeam.computeIfAbsent(d.getAssignedTeam().getName(), k -> new ArrayList<>()).add(d);
            }
        }

        List<BreakdownMetricDto> result = new ArrayList<>();
        int colorIdx = 0;
        for (Map.Entry<String, List<Deal>> entry : byTeam.entrySet()) {
            List<Deal> teamDeals = entry.getValue();
            BigDecimal total = teamDeals.stream()
                    .map(d -> d.getTopLine() != null ? d.getTopLine() : (d.getAmount() != null ? d.getAmount() : BigDecimal.ZERO))
                    .reduce(BigDecimal.ZERO, BigDecimal::add);
            result.add(BreakdownMetricDto.builder()
                    .id(entry.getKey())
                    .label(entry.getKey())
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
    // 9. Role Analytics (Super Admin & Admin)
    // ─────────────────────────────────────────────────────────────────────────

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

    @Transactional(readOnly = true)
    public List<BreakdownMetricDto> computeActivitiesByRole(LocalDate from, LocalDate to) {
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

    @Transactional(readOnly = true)
    public List<BreakdownMetricDto> computeCompaniesCreatedByRole(LocalDate from, LocalDate to) {
        String jpql = "SELECT u.role.name, COUNT(c) FROM Company c JOIN c.createdBy u WHERE 1=1" +
                (from != null ? " AND c.createdAt >= :from" : "") +
                (to != null ? " AND c.createdAt <= :to" : "") +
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
        result.sort(Comparator.comparingLong(BreakdownMetricDto::getCount).reversed());
        return result;
    }

    @Transactional(readOnly = true)
    public List<BreakdownMetricDto> computeContactsCreatedByRole(LocalDate from, LocalDate to) {
        String jpql = "SELECT u.role.name, COUNT(ct) FROM Contact ct JOIN ct.createdBy u WHERE 1=1" +
                (from != null ? " AND ct.createdAt >= :from" : "") +
                (to != null ? " AND ct.createdAt <= :to" : "") +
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
        result.sort(Comparator.comparingLong(BreakdownMetricDto::getCount).reversed());
        return result;
    }

    @Transactional(readOnly = true)
    public List<BreakdownMetricDto> computeDealsCreatedByRole(LocalDate from, LocalDate to) {
        String jpql = "SELECT u.role.name, COUNT(d) FROM Deal d JOIN d.createdBy u WHERE 1=1" +
                (from != null ? " AND d.createdAt >= :from" : "") +
                (to != null ? " AND d.createdAt <= :to" : "") +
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
        result.sort(Comparator.comparingLong(BreakdownMetricDto::getCount).reversed());
        return result;
    }

    @Transactional(readOnly = true)
    public List<BreakdownMetricDto> computeRecordsCreatedByRole(LocalDate from, LocalDate to) {
        List<BreakdownMetricDto> comp = computeCompaniesCreatedByRole(from, to);
        List<BreakdownMetricDto> cont = computeContactsCreatedByRole(from, to);
        List<BreakdownMetricDto> deals = computeDealsCreatedByRole(from, to);

        Map<String, Long> totals = new LinkedHashMap<>();
        for (BreakdownMetricDto b : comp) totals.put(b.getId(), totals.getOrDefault(b.getId(), 0L) + b.getCount());
        for (BreakdownMetricDto b : cont) totals.put(b.getId(), totals.getOrDefault(b.getId(), 0L) + b.getCount());
        for (BreakdownMetricDto b : deals) totals.put(b.getId(), totals.getOrDefault(b.getId(), 0L) + b.getCount());

        List<BreakdownMetricDto> result = new ArrayList<>();
        int colorIdx = 0;
        for (Map.Entry<String, Long> entry : totals.entrySet()) {
            result.add(BreakdownMetricDto.builder()
                    .id(entry.getKey())
                    .label(formatRoleName(entry.getKey()))
                    .count(entry.getValue())
                    .color(CHART_COLORS.get(colorIdx % CHART_COLORS.size()))
                    .build());
            colorIdx++;
        }
        result.sort(Comparator.comparingLong(BreakdownMetricDto::getCount).reversed());
        return result;
    }

    // ─────────────────────────────────────────────────────────────────────────
    // 10. Interactive Team Analytics (Sales Manager Managed Teams & Admin)
    // ─────────────────────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public List<TeamAnalyticsDto> computeTeamAnalytics(List<Team> teams, LocalDate from, LocalDate to, User user) {
        if (teams == null || teams.isEmpty()) {
            return Collections.emptyList();
        }

        VisibilityFlags vf = visibilityScopeHelper.resolveFlags(user);
        List<TeamAnalyticsDto> analyticsList = new ArrayList<>();

        for (Team team : teams) {
            UUID teamId = team.getId();
            List<TeamMember> members = teamMemberRepository.findByTeamId(teamId);

            // 1. Gather all record IDs belonging to this team (Deals, Companies, Contacts assigned to teamId)
            List<UUID> teamDealIds = em.createQuery(
                    "SELECT d.id FROM Deal d WHERE d.assignedTeam.id = :teamId", UUID.class)
                    .setParameter("teamId", teamId)
                    .getResultList();

            List<UUID> teamCompanyIds = em.createQuery(
                    "SELECT c.id FROM Company c WHERE c.assignedTeam.id = :teamId", UUID.class)
                    .setParameter("teamId", teamId)
                    .getResultList();

            List<UUID> teamContactIds = em.createQuery(
                    "SELECT ct.id FROM Contact ct WHERE ct.assignedTeam.id = :teamId", UUID.class)
                    .setParameter("teamId", teamId)
                    .getResultList();

            Set<UUID> allTeamRecordIds = new HashSet<>();
            allTeamRecordIds.addAll(teamDealIds);
            allTeamRecordIds.addAll(teamCompanyIds);
            allTeamRecordIds.addAll(teamContactIds);

            // 1b. Activities by Rep for this team (EXCLUSIVELY activities linked to this team's records)
            List<BreakdownMetricDto> activitiesByRep = new ArrayList<>();
            Map<UUID, Long> repActCounts = new HashMap<>();

            if (!allTeamRecordIds.isEmpty()) {
                List<UUID> forwardActIds = em.createQuery(
                        "SELECT a.fromRecordId FROM Association a WHERE a.fromObjectType = :actType AND a.toRecordId IN :recordIds", UUID.class)
                        .setParameter("actType", ObjectType.ACTIVITY)
                        .setParameter("recordIds", allTeamRecordIds)
                        .getResultList();

                List<UUID> reverseActIds = em.createQuery(
                        "SELECT a.toRecordId FROM Association a WHERE a.toObjectType = :actType AND a.fromRecordId IN :recordIds", UUID.class)
                        .setParameter("actType", ObjectType.ACTIVITY)
                        .setParameter("recordIds", allTeamRecordIds)
                        .getResultList();

                Set<UUID> distinctActIds = new HashSet<>();
                distinctActIds.addAll(forwardActIds);
                distinctActIds.addAll(reverseActIds);

                if (!distinctActIds.isEmpty()) {
                    CriteriaBuilder cb = em.getCriteriaBuilder();
                    CriteriaQuery<Activity> cqAct = cb.createQuery(Activity.class);
                    Root<Activity> rootAct = cqAct.from(Activity.class);

                    List<Predicate> actPreds = new ArrayList<>();
                    actPreds.add(visibilityScopeHelper.reportableActivityPredicate(cb, rootAct, vf));
                    actPreds.add(rootAct.get("id").in(distinctActIds));
                    if (from != null) actPreds.add(cb.greaterThanOrEqualTo(rootAct.get("activityDate"), from.atStartOfDay()));
                    if (to != null) actPreds.add(cb.lessThanOrEqualTo(rootAct.get("activityDate"), to.atTime(LocalTime.MAX)));
                    cqAct.where(actPreds.toArray(new Predicate[0]));

                    List<Activity> teamActs = em.createQuery(cqAct).getResultList();
                    for (Activity a : teamActs) {
                        if (a.getCreatedBy() != null) {
                            repActCounts.put(a.getCreatedBy().getId(), repActCounts.getOrDefault(a.getCreatedBy().getId(), 0L) + 1);
                        }
                    }
                }
            }

            int actColorIdx = 0;
            for (TeamMember m : members) {
                User u = m.getUser();
                long count = repActCounts.getOrDefault(u.getId(), 0L);
                activitiesByRep.add(BreakdownMetricDto.builder()
                        .id(u.getId().toString())
                        .label(u.getDisplayName())
                        .count(count)
                        .color(CHART_COLORS.get(actColorIdx % CHART_COLORS.size()))
                        .build());
                actColorIdx++;
            }
            activitiesByRep.sort(Comparator.comparingLong(BreakdownMetricDto::getCount).reversed());

            // 2. Deals for this team (EXCLUSIVELY assigned to this team)
            CriteriaBuilder cb = em.getCriteriaBuilder();
            CriteriaQuery<Deal> cqDeal = cb.createQuery(Deal.class);
            Root<Deal> rootDeal = cqDeal.from(Deal.class);

            List<Predicate> dealPreds = new ArrayList<>();
            dealPreds.add(visibilityScopeHelper.dealVisibilityPredicate(cb, cqDeal, rootDeal, vf));
            dealPreds.add(cb.equal(rootDeal.get("assignedTeam").get("id"), teamId));
            cqDeal.where(dealPreds.toArray(new Predicate[0]));

            List<Deal> teamDeals = em.createQuery(cqDeal).getResultList();

            // Deals by Rep & Deal Value by Rep (from deals assigned to this team)
            Map<UUID, List<Deal>> byOwner = teamDeals.stream()
                    .filter(d -> d.getDealOwner() != null)
                    .collect(Collectors.groupingBy(d -> d.getDealOwner().getId()));

            List<BreakdownMetricDto> dealsByRep = new ArrayList<>();
            List<BreakdownMetricDto> dealValueByRep = new ArrayList<>();
            int colorIdx = 0;
            for (TeamMember m : members) {
                User u = m.getUser();
                List<Deal> uDeals = byOwner.getOrDefault(u.getId(), Collections.emptyList());
                BigDecimal sum = uDeals.stream()
                        .map(d -> d.getTopLine() != null ? d.getTopLine() : (d.getAmount() != null ? d.getAmount() : BigDecimal.ZERO))
                        .reduce(BigDecimal.ZERO, BigDecimal::add);

                dealsByRep.add(BreakdownMetricDto.builder()
                        .id(u.getId().toString())
                        .label(u.getDisplayName())
                        .count(uDeals.size())
                        .color(CHART_COLORS.get(colorIdx % CHART_COLORS.size()))
                        .build());

                dealValueByRep.add(BreakdownMetricDto.builder()
                        .id(u.getId().toString())
                        .label(u.getDisplayName())
                        .count(uDeals.size())
                        .totalAmountRaw(sum.doubleValue())
                        .totalAmount(formatCurrency(sum))
                        .color(CHART_COLORS.get(colorIdx % CHART_COLORS.size()))
                        .build());
                colorIdx++;
            }
            dealsByRep.sort(Comparator.comparingLong(BreakdownMetricDto::getCount).reversed());
            dealValueByRep.sort(Comparator.comparingDouble(BreakdownMetricDto::getTotalAmountRaw).reversed());

            // Team Pipeline (stage distribution of deals assigned to this team)
            Map<String, List<Deal>> byStage = teamDeals.stream()
                    .collect(Collectors.groupingBy(d -> d.getDealStage() != null && !d.getDealStage().isBlank() ? d.getDealStage().trim() : "Lead"));

            List<StageMetricDto> teamPipeline = new ArrayList<>();
            long totalTeamDeals = teamDeals.size();
            for (String stage : STANDARD_STAGES) {
                List<Deal> sDeals = byStage.getOrDefault(stage, Collections.emptyList());
                BigDecimal sum = sDeals.stream()
                        .map(d -> d.getTopLine() != null ? d.getTopLine() : (d.getAmount() != null ? d.getAmount() : BigDecimal.ZERO))
                        .reduce(BigDecimal.ZERO, BigDecimal::add);
                double pct = totalTeamDeals > 0 ? (sDeals.size() * 100.0) / totalTeamDeals : 0.0;
                teamPipeline.add(StageMetricDto.builder()
                        .stage(stage)
                        .count(sDeals.size())
                        .totalAmount(sum)
                        .totalAmountFormatted(formatCurrency(sum))
                        .percentage(Math.round(pct * 10.0) / 10.0)
                        .color(STAGE_COLORS.getOrDefault(stage, "#3b82f6"))
                        .build());
            }

            // Team Creation Analytics: Companies, Contacts, Deals assigned to this team
            CriteriaQuery<Long> cqComp = cb.createQuery(Long.class);
            Root<Company> rootComp = cqComp.from(Company.class);
            List<Predicate> compPreds = new ArrayList<>();
            compPreds.add(visibilityScopeHelper.companyVisibilityPredicate(cb, cqComp, rootComp, vf));
            compPreds.add(cb.equal(rootComp.get("assignedTeam").get("id"), teamId));
            cqComp.where(compPreds.toArray(new Predicate[0]));
            cqComp.select(cb.count(rootComp));
            long compCreated = em.createQuery(cqComp).getSingleResult();

            CriteriaQuery<Long> cqCont = cb.createQuery(Long.class);
            Root<Contact> rootCont = cqCont.from(Contact.class);
            List<Predicate> contPreds = new ArrayList<>();
            contPreds.add(visibilityScopeHelper.contactVisibilityPredicate(cb, cqCont, rootCont, vf));
            contPreds.add(cb.equal(rootCont.get("assignedTeam").get("id"), teamId));
            cqCont.where(contPreds.toArray(new Predicate[0]));
            cqCont.select(cb.count(rootCont));
            long contCreated = em.createQuery(cqCont).getSingleResult();

            analyticsList.add(TeamAnalyticsDto.builder()
                    .teamId(teamId.toString())
                    .teamName(team.getName())
                    .activitiesByRep(activitiesByRep)
                    .dealsByRep(dealsByRep)
                    .dealValueByRep(dealValueByRep)
                    .teamPipeline(teamPipeline)
                    .companiesCreated(compCreated)
                    .contactsCreated(contCreated)
                    .dealsCreated(teamDeals.size())
                    .build());
        }

        return analyticsList;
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
        BigDecimal rounded = amount.setScale(2, RoundingMode.HALF_UP);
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

    private BigDecimal toBigDecimal(Object val) {
        if (val == null) return BigDecimal.ZERO;
        if (val instanceof BigDecimal bd) return bd;
        if (val instanceof Number n) return BigDecimal.valueOf(n.doubleValue());
        return BigDecimal.ZERO;
    }

    private String formatRoleName(String roleName) {
        if (roleName == null) return "Unknown";
        return switch (roleName.toUpperCase()) {
            case "SUPER_ADMIN" -> "Super Admin";
            case "ADMIN" -> "Admin";
            case "SALES_MANAGER" -> "Sales Manager";
            case "SALES_REPRESENTATIVE" -> "Sales Representative";
            case "MARKETING" -> "Marketing";
            case "REVOPS" -> "RevOps";
            case "REVOPS_ADMIN" -> "RevOps Admin";
            case "VIEWER" -> "Viewer";
            default -> roleName;
        };
    }
}

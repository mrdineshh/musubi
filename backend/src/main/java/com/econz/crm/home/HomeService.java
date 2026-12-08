package com.econz.crm.home;

import com.econz.crm.access.RecordAccessService;
import com.econz.crm.campaign.Campaign;
import com.econz.crm.campaign.CampaignReportService;
import com.econz.crm.campaign.CampaignRepository;
import com.econz.crm.campaign.CampaignStatus;
import com.econz.crm.company.CompanyRepository;
import com.econz.crm.contact.Contact;
import com.econz.crm.contact.ContactRepository;
import com.econz.crm.contract.Contract;
import com.econz.crm.contract.ContractCurrency;
import com.econz.crm.contract.ContractDashboardService;
import com.econz.crm.contract.ContractFxService;
import com.econz.crm.contract.ContractKind;
import com.econz.crm.contract.ContractRenewalService;
import com.econz.crm.contract.ContractRepository;
import com.econz.crm.contract.ContractStatus;
import com.econz.crm.contract.dto.ContractDtos;
import com.econz.crm.deal.DealRepository;
import com.econz.crm.googleauth.GoogleTokenService;
import com.econz.crm.home.HomeDtos.*;
import com.econz.crm.home.HomeFigures.DealRow;
import com.econz.crm.home.HomeFigures.Summary;
import com.econz.crm.issues.IssueStore;
import com.econz.crm.meeting.Meeting;
import com.econz.crm.meeting.MeetingAttendee;
import com.econz.crm.meeting.MeetingStatus;
import com.econz.crm.notification.Notification;
import com.econz.crm.notification.NotificationRepository;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.team.Team;
import com.econz.crm.team.TeamRepository;
import com.econz.crm.user.User;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.*;
import java.time.format.DateTimeFormatter;
import java.time.temporal.TemporalAdjusters;
import java.util.*;

/**
 * Builds the Home page. Every list is the person's own: meetings on their own calendar, deals they own, contracts that
 * wait on them, records they opened (checked again for access), and notifications sent to them. Team and business figures
 * are totals only, never names of deals the person could not open.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class HomeService {

    static final ZoneId ZONE = ZoneId.of("Asia/Kolkata");
    private static final DateTimeFormatter DAY = DateTimeFormatter.ofPattern("d MMM", Locale.ENGLISH);
    private static final int UNSIGNED_DAYS = 7;
    private static final int SENT_BACK_DAYS = 30;
    /** A team's deals: every deal whose Assigned team is the team, whoever owns it (user decision 2026-12-08). */
    static final String TEAM_DEALS = "d.assignedTeam.id = :p";
    private static final int TEAM_ROWS = 50;
    /** Notifications about the person's own records; reminders, admin notices and approval requests are left out. */
    static final List<String> CHANGE_TYPES = List.of("RECORD_ASSIGNED", "RECORD_REASSIGNED", "RECORD_SHARED", "NEW_DEAL",
            "DEAL_UPDATED", "DEAL_WON", "EMAIL_RECEIVED", "CAMPAIGN_LAUNCHED", "CAMPAIGN_UPDATED", "MEETING_UPDATED",
            "MEETING_CANCELLED", "CONTRACT_UPDATED");
    private static final int RECENT_DAYS = 30;
    private static final int RECENT_MAX = 8;
    private static final int CHANGES_MAX = 20;
    private static final int ATTENTION_MAX = 50;
    private static final int CHUNK = 1000;
    private static final List<ContractStatus> IN_PROGRESS = List.of(ContractStatus.PENDING_MANAGER_APPROVAL,
            ContractStatus.PENDING_APPROVAL, ContractStatus.APPROVED, ContractStatus.INTERNAL_SIGNED,
            ContractStatus.SENT_FOR_SIGNATURE, ContractStatus.CHANGES_REQUESTED, ContractStatus.CUSTOMER_SIGNED);

    @PersistenceContext
    private EntityManager em;

    private final RbacService rbac;
    private final RecordAccessService access;
    private final HomePreferenceService preferences;
    private final ContractRenewalService renewals;
    private final ContractDashboardService contractDashboard;
    private final ContractFxService fx;
    private final CampaignReportService campaignReport;
    private final IssueStore issues;
    private final GoogleTokenService google;
    private final NotificationRepository notifications;
    private final CompanyRepository companies;
    private final ContactRepository contacts;
    private final DealRepository deals;
    private final ContractRepository contracts;
    private final CampaignRepository campaigns;
    private final TeamRepository teams;

    /** What the page needs at once; only the sections the person shows are worked out. */
    @Transactional(readOnly = true)
    public HomeView home(User user, UUID teamId) {
        HomePreferenceService.Prefs prefs = preferences.prefs(user);
        Set<String> hidden = new HashSet<>(prefs.hiddenSections());
        List<String> allowed = preferences.availableActions(user);
        List<String> actions = prefs.quickActions().stream().filter(allowed::contains).toList();

        LocalDate today = LocalDate.now(ZONE);
        LocalDateTime nowUtc = LocalDateTime.now(ZoneOffset.UTC);
        Map<ContractCurrency, BigDecimal> rates = fx.currentRates();
        Ctx ctx = new Ctx(user, prefs.stalledDays(), today, nowUtc, rates);

        boolean showToday = !hidden.contains("today");
        List<MeetingItem> meetings = showToday ? meetings(user) : List.of();
        boolean synced = showToday && google.hasServerConnection(user);

        Attention attention = hidden.contains("attention") ? new Attention(List.of(), List.of()) : attention(ctx);
        Numbers numbers = hidden.contains("numbers") ? null : numbers(ctx, prefs, teamId);
        List<RecentItem> recent = hidden.contains("recent") ? List.of() : recent(user);
        List<ChangeItem> changes = hidden.contains("changes") ? List.of() : changes(user);

        return new HomeView(firstName(user), prefs.sectionOrder(), prefs.hiddenSections(), actions, meetings, synced,
                attention, numbers, recent, changes, prefs.stalledDays());
    }

    private record Ctx(User user, int stalledDays, LocalDate today, LocalDateTime nowUtc, Map<ContractCurrency, BigDecimal> rates) {}

    // ─── This week ───────────────────────────────────────────────────────────

    /** Customer meetings on the person's own Google calendar, from now to the end of Sunday (India time). */
    List<MeetingItem> meetings(User user) {
        Instant from = Instant.now();
        Instant to = LocalDate.now(ZONE).with(TemporalAdjusters.nextOrSame(DayOfWeek.SUNDAY)).plusDays(1)
                .atStartOfDay(ZONE).toInstant();
        List<Meeting> rows = em.createQuery("""
                SELECT DISTINCT m FROM MeetingEventRef r JOIN r.meeting m
                WHERE r.userId = :me AND m.deletedAt IS NULL AND m.status <> :cancelled
                  AND m.endTime >= :from AND m.startTime < :to
                ORDER BY m.startTime""", Meeting.class)
                .setParameter("me", user.getId()).setParameter("cancelled", MeetingStatus.CANCELLED)
                .setParameter("from", from).setParameter("to", to)
                .setMaxResults(40).getResultList();
        List<MeetingItem> out = new ArrayList<>();
        for (Meeting m : rows) {
            List<String> names = new ArrayList<>();
            String link = null;
            for (MeetingAttendee a : m.getAttendees()) {
                Contact c = a.getContact();
                if (c == null) continue;
                String n = (nz(c.getFirstName()) + " " + nz(c.getLastName())).trim();
                names.add(n.isEmpty() ? nz(a.getDisplayName()) : n);
                if (link == null && access.canViewContact(user, c)) link = "/contacts/" + c.getId();
            }
            String with = names.isEmpty() ? null : names.size() <= 3 ? "with " + String.join(", ", names)
                    : "with " + String.join(", ", names.subList(0, 3)) + " and " + (names.size() - 3) + " more";
            out.add(new MeetingItem(m.getId(), m.getTitle(), m.getStartTime(), m.getEndTime(), m.isAllDay(), with, link,
                    blankToNull(m.getGoogleMeetUrl())));
        }
        return out;
    }

    // ─── Needs your attention ────────────────────────────────────────────────

    Attention attention(Ctx ctx) {
        User me = ctx.user();
        List<Ranked> ranked = new ArrayList<>();
        Map<String, Long> counts = new LinkedHashMap<>();
        Map<String, String[]> counterText = new LinkedHashMap<>();

        // Orders and NDAs waiting for this person as the company's account manager (step 1 of approval)
        List<Contract> waitingManager = contractsIn(List.of(ContractStatus.PENDING_MANAGER_APPROVAL), null);
        for (Contract c : waitingManager) {
            User am = renewals.approvalManager(c);
            if (am == null || !am.getId().equals(me.getId())) continue;
            count(counts, "approve", counterText, "For your approval", "teal");
            ranked.add(new Ranked(new AttentionItem("approve", contractTitle(c),
                    join("You are the account manager", sentBy(c), contractValue(c, ctx.rates())), "Approve", "teal",
                    "/contracts/" + c.getId()), "approve", 0, dateOf(c.getManagerWaitSince(), c.getUpdatedAt())));
        }

        // Step 2: RevOps approval, for whoever holds contract.approve
        if (rbac.hasPermission(me, "contract.approve")) {
            for (Contract c : contractsIn(List.of(ContractStatus.PENDING_APPROVAL), null)) {
                count(counts, "approve", counterText, "For your approval", "teal");
                ranked.add(new Ranked(new AttentionItem("approve", contractTitle(c),
                        join(c.getManagerApproverId() != null ? "Account manager approved" : "No account manager step",
                                sentBy(c), contractValue(c, ctx.rates())), "Approve", "teal",
                        "/contracts/" + c.getId()), "approve", 0, dateOf(c.getUpdatedAt(), null)));
            }
        }

        // The person's own contracts that came back to them
        // (a rejection older than 30 days that nobody reopened or cancelled is no longer shown)
        LocalDateTime sentBackCutoff = ctx.nowUtc().minusDays(SENT_BACK_DAYS);
        for (Contract c : contractsIn(List.of(ContractStatus.REJECTED, ContractStatus.CHANGES_REQUESTED), me.getId())) {
            if (c.getStatus() == ContractStatus.REJECTED && c.getUpdatedAt() != null && c.getUpdatedAt().isBefore(sentBackCutoff)) continue;
            count(counts, "sentBack", counterText, "Sent back to you", "teal");
            ranked.add(new Ranked(new AttentionItem("sentBack", contractTitle(c),
                    "Your " + kindWord(c) + " · " + sentBackReason(c),
                    "Changes", "teal", "/contracts/" + c.getId()), "sentBack", 1, dateOf(c.getUpdatedAt(), null)));
        }

        // Sent for signature a week ago or more and still not signed: the person's own, or all of them for RevOps
        boolean revops = rbac.isRevOps(me);
        LocalDateTime unsignedCutoff = ctx.nowUtc().minusDays(UNSIGNED_DAYS);
        for (Contract c : contractsIn(List.of(ContractStatus.SENT_FOR_SIGNATURE), revops ? null : me.getId())) {
            if (c.getSentAt() == null || c.getSentAt().isAfter(unsignedCutoff)) continue;
            if (revops && !access.canViewContract(me, c)) continue;
            count(counts, "unsigned", counterText, "Unsigned " + UNSIGNED_DAYS + "+ days", "amber");
            ranked.add(new Ranked(new AttentionItem("unsigned", contractTitle(c),
                    "Sent for signature on " + day(c.getSentAt().toLocalDate()) + ", not signed yet", "Unsigned", "amber",
                    "/contracts/" + c.getId()), "unsigned", 3, c.getSentAt().toLocalDate()));
        }

        // Renewals coming up, for RevOps (the same list as the Contracts dashboard)
        if (revops && rbac.hasPermission(me, "contract.view")) {
            ContractDtos.Dashboard d = contractDashboard.dashboard(null, me);
            if (d.expiringSoonCount() > 0) {
                counts.put("renewal", d.expiringSoonCount());
                counterText.put("renewal", new String[]{"Renewals in 60 days", "red"});
            }
            for (ContractDtos.ExpiringItem e : d.expiring()) {
                ranked.add(new Ranked(new AttentionItem("renewal", e.customerName() + ", " + e.contractNumber(),
                        join(e.nonRenewing() ? "Not renewing" : "Renewal", "ends " + day(e.endDate()),
                                e.acv() == null ? null : HomeFigures.money(e.acv()) + " a year"),
                        "Renewal", "red", "/contracts/" + e.id()), "renewal", 4, e.endDate()));
            }
        }

        // The person's own open deals: past their close date, or nothing logged for N days
        if (rbac.hasPermission(me, "deal.view")) {
            List<DealRow> mine = dealRows("d.dealOwner.id = :p", me.getId());
            Map<UUID, LocalDateTime> last = lastActivity(mine);
            for (DealRow d : mine) {
                boolean past = HomeFigures.isPastDue(d, ctx.today());
                boolean stalled = HomeFigures.isStalled(d, last.get(d.id()), ctx.stalledDays(), ctx.nowUtc());
                if (!past && !stalled) continue;
                if (past) count(counts, "pastDue", counterText, "Deals past close date", "red");
                if (stalled) count(counts, "stalled", counterText, "Stalled " + ctx.stalledDays() + "+ days", "amber");
                LocalDateTime l = last.get(d.id());
                String quiet = l == null ? "nothing logged yet" : "nothing logged since " + day(l.toLocalDate());
                BigDecimal v = HomeFigures.inr(d, ctx.rates(), new HashSet<>());
                String meta = join("Your deal", past ? "close date was " + day(d.closeDate()) : null, stalled ? quiet : null,
                        v == null ? null : HomeFigures.money(v));
                ranked.add(new Ranked(new AttentionItem(past ? "pastDue" : "stalled", d.name(), meta,
                        past ? "Past date" : "Stalled", past ? "red" : "amber", "/deals/" + d.id()),
                        past ? "pastDue" : "stalled", past ? 2 : 5, past ? d.closeDate() : (l == null ? null : l.toLocalDate())));
            }
        }

        // Campaigns the person owns that are paused
        List<Campaign> paused = em.createQuery("SELECT c FROM Campaign c WHERE c.owner.id = :me AND c.status = :st ORDER BY c.updatedAt DESC",
                Campaign.class).setParameter("me", me.getId()).setParameter("st", CampaignStatus.PAUSED).getResultList();
        for (Campaign c : paused) {
            count(counts, "paused", counterText, "Paused campaigns", "red");
            ranked.add(new Ranked(new AttentionItem("paused", c.getName(), "Your campaign · paused", "Paused", "red",
                    "/campaigns/" + c.getId()), "paused", 2, dateOf(c.getUpdatedAt(), null)));
        }

        // Admins: people who signed in and still have no role
        if (rbac.isAdmin(me)) {
            List<User> waiting = em.createQuery("SELECT u FROM User u WHERE u.role IS NULL AND u.active = true ORDER BY u.createdAt DESC",
                    User.class).getResultList();
            for (User u : waiting) {
                count(counts, "noRole", counterText, "Waiting for a role", "teal");
                ranked.add(new Ranked(new AttentionItem("noRole", u.getDisplayName(),
                        "Joined " + day(u.getCreatedAt().toLocalDate()) + " and has no role yet", "Assign role", "teal",
                        "/admin/users"), "noRole", 1, u.getCreatedAt().toLocalDate()));
            }
        }

        // Super Admins: open issues found automatically
        if (rbac.isSuperAdmin(me)) {
            IssueStore.Summary s = issues.summary();
            if (s.open() > 0) {
                counts.put("issues", s.open());
                counterText.put("issues", new String[]{"Open issues", "amber"});
                ranked.add(new Ranked(new AttentionItem("issues", s.open() == 1 ? "1 open issue" : s.open() + " open issues",
                        s.highOpen() > 0 ? s.highOpen() + " of high severity · on the Bugs page" : "On the Bugs page",
                        "Review", "amber", "/bugs"), "issues", 3, null));
            }
        }

        ranked.sort(Comparator.comparingInt(Ranked::rank)
                .thenComparing(Ranked::date, Comparator.nullsLast(Comparator.naturalOrder())));
        List<AttentionItem> items = ranked.stream().limit(ATTENTION_MAX).map(Ranked::item).toList();
        List<Counter> counters = counts.entrySet().stream()
                .map(e -> new Counter(e.getKey(), e.getValue(), counterText.get(e.getKey())[0], counterText.get(e.getKey())[1]))
                .toList();
        return new Attention(counters, items);
    }

    // ─── Numbers ─────────────────────────────────────────────────────────────

    Numbers numbers(Ctx ctx, HomePreferenceService.Prefs prefs, UUID teamId) {
        User me = ctx.user();
        if (rbac.isAdmin(me)) return business(ctx);
        if (rbac.isRevOps(me) && rbac.hasPermission(me, "contract.view")) return contractNumbers(ctx);
        if (rbac.isMarketing(me)) return campaignNumbers(me);
        if (!rbac.hasPermission(me, "deal.view")) return null;
        if (rbac.isSalesManager(me)) {
            List<Team> mine = preferences.switcherTeams(me, prefs);
            if (!mine.isEmpty()) return teamNumbers(ctx, mine, teamId);
        }
        return ownNumbers(ctx);
    }

    private Numbers ownNumbers(Ctx ctx) {
        List<DealRow> rows = dealRows("d.dealOwner.id = :p", ctx.user().getId());
        Map<UUID, LocalDateTime> last = lastActivity(openOnly(rows));
        Summary s = HomeFigures.summarise(rows, ctx.today(), ctx.rates(), last, ctx.stalledDays(), ctx.nowUtc());
        List<HomeFigures.StageBar> stages = HomeFigures.byStage(rows, ctx.rates());
        return new Numbers("DEALS", "Your numbers this month", "Deals you own", "Open my deals", "/deals",
                dealStats(s, ctx.today(), "My open pipeline"), "My open deals by stage", stages.isEmpty() ? null : "bars",
                bars(stages), null, null, null, null, dealNotes(s));
    }

    private Numbers teamNumbers(Ctx ctx, List<Team> mine, UUID teamId) {
        Team team = mine.stream().filter(t -> t.getId().equals(teamId)).findFirst().orElse(mine.get(0));
        List<DealRow> rows = dealRows(TEAM_DEALS, team.getId());
        Map<UUID, LocalDateTime> last = lastActivity(openOnly(rows));
        Summary s = HomeFigures.summarise(rows, ctx.today(), ctx.rates(), last, ctx.stalledDays(), ctx.nowUtc());
        List<List<String>> table = teamDealRows(ctx, rows, last);
        List<TeamChoice> choices = mine.stream().map(t -> new TeamChoice(t.getId(), t.getName())).toList();
        return new Numbers("TEAM", "Your team this month", "Deals whose Assigned team is this team", "Open team",
                "/teams/" + team.getId(), dealStats(s, ctx.today(), "Open pipeline"), "Open deals in this team",
                table.isEmpty() ? null : "table", null,
                List.of("Deal", "Stage", "Value", "Close date", "Status"), table,
                choices, team.getId(), dealNotes(s));
    }

    /**
     * The team's open deals, soonest close date first (no date last). A row carries its link as an extra cell only when
     * the person may open that deal.
     */
    private List<List<String>> teamDealRows(Ctx ctx, List<DealRow> rows, Map<UUID, LocalDateTime> last) {
        List<DealRow> open = new ArrayList<>(openOnly(rows));
        open.sort(Comparator.comparing(DealRow::closeDate, Comparator.nullsLast(Comparator.naturalOrder())));
        if (open.size() > TEAM_ROWS) open = open.subList(0, TEAM_ROWS);
        Map<UUID, com.econz.crm.deal.Deal> loaded = new HashMap<>();
        deals.findAllById(open.stream().map(DealRow::id).toList()).forEach(d -> loaded.put(d.getId(), d));
        List<List<String>> out = new ArrayList<>();
        for (DealRow d : open) {
            BigDecimal v = HomeFigures.inr(d, ctx.rates(), new HashSet<>());
            String status = HomeFigures.isPastDue(d, ctx.today()) ? "Past date"
                    : HomeFigures.isStalled(d, last.get(d.id()), ctx.stalledDays(), ctx.nowUtc()) ? "Stalled" : "On track";
            List<String> cells = new ArrayList<>(List.of(nz(d.name()), nz(d.stage()).isBlank() ? "No stage" : d.stage(),
                    v == null ? "–" : HomeFigures.money(v), d.closeDate() == null ? "–" : day(d.closeDate()), status));
            com.econz.crm.deal.Deal deal = loaded.get(d.id());
            if (deal != null && access.canViewDeal(ctx.user(), deal)) cells.add("/deals/" + d.id());
            out.add(cells);
        }
        return out;
    }

    private Numbers business(Ctx ctx) {
        List<DealRow> rows = dealRows(null, null);
        Map<UUID, LocalDateTime> last = lastActivity(openOnly(rows));
        Summary s = HomeFigures.summarise(rows, ctx.today(), ctx.rates(), last, ctx.stalledDays(), ctx.nowUtc());
        List<Stat> stats = new ArrayList<>();
        stats.add(new Stat("Open pipeline", HomeFigures.money(s.openValue()), null, null, HomeFigures.count(s.openCount()) + " open deals"));
        stats.add(wonStat(s, ctx.today()));
        stats.add(winRateStat(s));
        List<String> notes = new ArrayList<>(dealNotes(s));
        if (rbac.hasPermission(ctx.user(), "contract.view")) {
            ContractDtos.Dashboard d = contractDashboard.dashboard(null, ctx.user());
            stats.add(arrStat(d));
            if (!d.missingRates().isEmpty()) notes.add(missingNote("Orders", d.missingRates().stream().map(Enum::name).toList()));
        }
        List<HomeFigures.GroupRow> byTeam = HomeFigures.groupBy(rows,
                d -> d.teamId() == null ? "" : d.teamId().toString(),
                d -> d.teamName() == null ? "No team set" : d.teamName(),
                ctx.today(), ctx.rates(), last, ctx.stalledDays(), ctx.nowUtc());
        return new Numbers("BUSINESS", "The business this month", "All deals and orders", "Open reports", "/reports",
                stats, "By team (deals whose Assigned team is that team)", byTeam.isEmpty() ? null : "table", null,
                List.of("Team", "Open pipeline", "Won this month", "Past date", "Stalled"), groupRows(byTeam),
                null, null, notes);
    }

    private Numbers contractNumbers(Ctx ctx) {
        User me = ctx.user();
        ContractDtos.Dashboard d = contractDashboard.dashboard(null, me);
        List<Stat> stats = new ArrayList<>();
        stats.add(arrStat(d));
        stats.add(new Stat("Orders in progress", HomeFigures.count(d.pipelineCount()) + " · " + HomeFigures.money(d.pipelineAcv()),
                null, null, "not signed yet"));
        List<ContractDtos.TrendPoint> trend = d.trend();
        BigDecimal booked = trend.isEmpty() ? BigDecimal.ZERO : trend.get(trend.size() - 1).booked();
        BigDecimal bookedPrev = trend.size() < 2 ? null : trend.get(trend.size() - 2).booked();
        String change = HomeFigures.percentChange(booked, bookedPrev);
        stats.add(new Stat("Booked this month", HomeFigures.money(booked), change, up(change),
                change == null ? "orders completed this month" : "vs " + HomeFigures.monthName(YearMonth.from(ctx.today()).minusMonths(1))));
        stats.add(new Stat("Renewals in 60 days", HomeFigures.count(d.expiringSoonCount()), null, null, "orders ending soon"));

        boolean approver = rbac.hasPermission(me, "contract.approve");
        List<Contract> open = em.createQuery("""
                SELECT c FROM Contract c JOIN FETCH c.company
                WHERE c.kind = :kind AND c.status IN :st ORDER BY c.updatedAt DESC""", Contract.class)
                .setParameter("kind", ContractKind.ORDER).setParameter("st", IN_PROGRESS).setMaxResults(60).getResultList();
        List<List<String>> rows = new ArrayList<>();
        for (Contract c : open) {
            if (rows.size() >= 20) break;
            if (!access.canViewContract(me, c)) continue;
            String stage = approver && c.getStatus() == ContractStatus.PENDING_APPROVAL ? "Waiting for you" : c.getStatus().label();
            String value = contractValue(c, ctx.rates());
            rows.add(List.of(c.getContractNumber(), nz(c.getCustomerName()), stage, value == null ? "–" : value,
                    day(c.getUpdatedAt().toLocalDate()), "/contracts/" + c.getId()));
        }
        List<String> notes = d.missingRates().isEmpty() ? List.of()
                : List.of(missingNote("Orders", d.missingRates().stream().map(Enum::name).toList()));
        return new Numbers("CONTRACTS", "Orders and renewals", "The same figures as the Contracts dashboard",
                "Open contracts dashboard", "/contracts", stats, "Orders in progress", rows.isEmpty() ? null : "table", null,
                List.of("Order", "Customer", "Stage", "Value", "Updated"), rows, null, null, notes);
    }

    private Numbers campaignNumbers(User me) {
        List<CampaignReportService.Row> mine = campaignReport.rows(me).stream()
                .filter(r -> r.campaign().getOwner() != null && r.campaign().getOwner().getId().equals(me.getId())).toList();
        long sent = 0, opened = 0, replied = 0, unsub = 0;
        for (CampaignReportService.Row r : mine) {
            sent += r.sent(); opened += r.opened(); replied += r.replied(); unsub += r.unsubscribed();
        }
        Double openRate = CampaignReportService.Row.percent(opened, sent);
        Double replyRate = CampaignReportService.Row.percent(replied, sent);
        Double unsubRate = CampaignReportService.Row.percent(unsub, sent);
        List<Stat> stats = List.of(
                new Stat("Emails sent", HomeFigures.count(sent), null, null, mine.size() + (mine.size() == 1 ? " campaign" : " campaigns")),
                new Stat("Open rate", openRate == null ? "–" : trimPct(openRate), null, null, "of emails sent"),
                new Stat("Reply rate", replyRate == null ? "–" : trimPct(replyRate), null, null, "of emails sent"),
                new Stat("Unsubscribed", HomeFigures.count(unsub), null, null, unsubRate == null ? null : trimPct(unsubRate) + " of sent"));
        Set<CampaignStatus> live = EnumSet.of(CampaignStatus.ACTIVE, CampaignStatus.SCHEDULED, CampaignStatus.PAUSED);
        List<List<String>> rows = new ArrayList<>();
        for (CampaignReportService.Row r : mine) {
            if (!live.contains(r.campaign().getStatus())) continue;
            Double o = CampaignReportService.Row.percent(r.opened(), r.sent());
            rows.add(List.of(r.campaign().getName(), statusWord(r.campaign().getStatus()), HomeFigures.count(r.sent()),
                    o == null ? "–" : trimPct(o), HomeFigures.count(r.replied()), "/campaigns/" + r.campaign().getId()));
        }
        return new Numbers("CAMPAIGNS", "Your campaigns", "Campaigns you own · all time", "Open campaigns", "/campaigns",
                stats, "Your live campaigns", rows.isEmpty() ? null : "table", null,
                List.of("Campaign", "Status", "Sent", "Opened", "Replied"), rows, null, null, List.of());
    }

    private List<Stat> dealStats(Summary s, LocalDate today, String openLabel) {
        String closingNote = s.closingPastDue() == 0 ? "none past their date"
                : s.closingPastDue() == 1 ? "1 past its date" : s.closingPastDue() + " past their date";
        return List.of(
                new Stat(openLabel, HomeFigures.money(s.openValue()), null, null,
                        HomeFigures.count(s.openCount()) + (s.openCount() == 1 ? " open deal" : " open deals")),
                new Stat("Closing this month", s.closingCount() + " · " + HomeFigures.money(s.closingValue()), null, null, closingNote),
                wonStat(s, today),
                winRateStat(s));
    }

    private Stat wonStat(Summary s, LocalDate today) {
        String change = HomeFigures.percentChange(s.wonThisMonth(), s.wonLastMonth());
        String prev = HomeFigures.monthName(YearMonth.from(today).minusMonths(1));
        return new Stat("Won this month", HomeFigures.money(s.wonThisMonth()), change, up(change),
                change == null ? "nothing won in " + prev + " to compare" : "vs " + prev);
    }

    private Stat winRateStat(Summary s) {
        String change = HomeFigures.pointsChange(s.winRateQuarter(), s.winRateLastQuarter());
        return new Stat("Win rate this quarter", HomeFigures.percent(s.winRateQuarter()), change, up(change),
                s.winRateQuarter() == null ? "no deals closed yet this quarter" : change == null ? "won of closed, by close date" : "vs last quarter");
    }

    private Stat arrStat(ContractDtos.Dashboard d) {
        String change = d.arrGrowthPercent() == null ? null
                : (d.arrGrowthPercent().signum() > 0 ? "+" : "") + d.arrGrowthPercent().setScale(0, java.math.RoundingMode.HALF_UP).toPlainString() + "%";
        return new Stat("ARR", HomeFigures.money(d.arr()), change, up(change), change == null ? "orders in force today" : "vs a year ago");
    }

    private static List<String> dealNotes(Summary s) {
        return s.missingRates().isEmpty() ? List.of() : List.of(missingNote("Deals", new ArrayList<>(s.missingRates())));
    }

    private static String missingNote(String what, List<String> currencies) {
        return what + " in " + String.join(", ", currencies) + " are left out of the money figures: no exchange rate is set.";
    }

    private static List<Bar> bars(List<HomeFigures.StageBar> stages) {
        BigDecimal max = stages.stream().map(HomeFigures.StageBar::value).max(Comparator.naturalOrder()).orElse(BigDecimal.ZERO);
        long maxCount = stages.stream().mapToLong(HomeFigures.StageBar::count).max().orElse(0);
        List<Bar> out = new ArrayList<>();
        for (HomeFigures.StageBar b : stages) {
            int pct = max.signum() > 0
                    ? b.value().multiply(BigDecimal.valueOf(100)).divide(max, 0, java.math.RoundingMode.HALF_UP).intValue()
                    : maxCount == 0 ? 0 : (int) Math.round(b.count() * 100.0 / maxCount);
            out.add(new Bar(b.stage(), HomeFigures.money(b.value()), b.count(), Math.max(pct, b.count() > 0 ? 2 : 0)));
        }
        return out;
    }

    private static List<List<String>> groupRows(List<HomeFigures.GroupRow> rows) {
        return rows.stream().map(r -> List.of(r.label(), HomeFigures.money(r.openValue()), HomeFigures.money(r.wonThisMonth()),
                Long.toString(r.pastDue()), Long.toString(r.stalled()))).toList();
    }

    // ─── Pick up where you left off ──────────────────────────────────────────

    /**
     * Records this person opened in the last 30 days, newest first. Each is looked up again and checked against what the
     * person may see today, so a record since deleted, or no longer shared with them, is left out.
     */
    List<RecentItem> recent(User user) {
        List<Object[]> rows = em.createQuery("""
                SELECT a.objectType, a.recordId, MAX(a.createdAt) FROM AuditLog a
                WHERE a.actor.id = :me AND a.action = 'RECORD_VIEWED' AND a.recordId IS NOT NULL AND a.createdAt >= :since
                GROUP BY a.objectType, a.recordId ORDER BY MAX(a.createdAt) DESC""", Object[].class)
                .setParameter("me", user.getId())
                .setParameter("since", LocalDateTime.now(ZoneOffset.UTC).minusDays(RECENT_DAYS))
                .setMaxResults(40).getResultList();
        List<RecentItem> out = new ArrayList<>();
        for (Object[] r : rows) {
            if (out.size() >= RECENT_MAX) break;
            RecentItem item = resolve(user, (String) r[0], (UUID) r[1], ((LocalDateTime) r[2]).toInstant(ZoneOffset.UTC));
            if (item != null) out.add(item);
        }
        return out;
    }

    private RecentItem resolve(User user, String objectType, UUID id, Instant at) {
        return switch (objectType) {
            case "COMPANIES" -> companies.findById(id).filter(c -> access.canViewCompany(user, c))
                    .map(c -> new RecentItem("COMPANY", id, c.getCompanyName(), "Company", "/companies/" + id, at)).orElse(null);
            case "CONTACTS" -> contacts.findById(id).filter(c -> access.canViewContact(user, c))
                    .map(c -> new RecentItem("CONTACT", id, (nz(c.getFirstName()) + " " + nz(c.getLastName())).trim(), "Contact",
                            "/contacts/" + id, at)).orElse(null);
            case "DEALS" -> deals.findById(id).filter(d -> access.canViewDeal(user, d))
                    .map(d -> new RecentItem("DEAL", id, d.getDealName(), "Deal", "/deals/" + id, at)).orElse(null);
            case "CONTRACTS" -> contracts.findById(id).filter(c -> access.canViewContract(user, c))
                    .map(c -> new RecentItem("CONTRACT", id, c.getContractNumber() + ", " + nz(c.getCustomerName()),
                            c.getKind() == ContractKind.NDA ? "NDA" : "Order", "/contracts/" + id, at)).orElse(null);
            case "CAMPAIGNS" -> campaigns.findById(id).filter(c -> access.canViewCampaign(user, c))
                    .map(c -> new RecentItem("CAMPAIGN", id, c.getName(), "Campaign", "/campaigns/" + id, at)).orElse(null);
            case "TEAMS" -> (rbac.isAdmin(user) || rbac.hasPermission(user, "team.view"))
                    ? teams.findById(id).map(t -> new RecentItem("TEAM", id, t.getName(), "Team", "/teams/" + id, at)).orElse(null)
                    : null;
            default -> null;
        };
    }

    // ─── What changed on your records ────────────────────────────────────────

    /**
     * The person's own notifications, newest first: changes other people made to their records (the CRM never notifies
     * someone of their own changes). For an email only the sender is shown, never its subject.
     */
    List<ChangeItem> changes(User user) {
        List<Notification> rows = notifications.findByUserIdAndTypeIn(user.getId(), CHANGE_TYPES,
                PageRequest.of(0, CHANGES_MAX, Sort.by(Sort.Direction.DESC, "createdAt"))).getContent();
        return rows.stream().map(n -> new ChangeItem(n.getId(), n.getType(),
                "EMAIL_RECEIVED".equals(n.getType()) ? n.getTitle() : nz(n.getMessage()).isBlank() ? n.getTitle() : n.getMessage(),
                n.getActorName(), n.getLinkUrl(), n.getCreatedAt().toInstant(ZoneOffset.UTC), n.getReadAt() == null)).toList();
    }

    // ─── Queries ─────────────────────────────────────────────────────────────

    /** Deals, with a filter on one parameter (or none for all deals). */
    List<DealRow> dealRows(String where, UUID param) {
        var q = em.createQuery("""
                SELECT d.id, d.dealName, d.amount, d.currency, d.dealStage, d.closeDate, o.id, o.name, o.email, d.createdAt,
                       t.id, t.name, c.companyName
                FROM Deal d LEFT JOIN d.dealOwner o LEFT JOIN d.assignedTeam t LEFT JOIN d.company c"""
                + (where == null ? "" : " WHERE " + where), Object[].class);
        if (where != null) q.setParameter("p", param);
        List<DealRow> out = new ArrayList<>();
        for (Object[] r : q.getResultList()) {
            String owner = r[7] != null && !((String) r[7]).isBlank() ? (String) r[7] : (String) r[8];
            out.add(new DealRow((UUID) r[0], (String) r[1], (BigDecimal) r[2], (String) r[3], (String) r[4], (LocalDate) r[5],
                    (UUID) r[6], owner, (LocalDateTime) r[9], (UUID) r[10], (String) r[11], (String) r[12]));
        }
        return out;
    }

    private static List<DealRow> openOnly(List<DealRow> rows) {
        return rows.stream().filter(HomeFigures::isOpen).toList();
    }

    /**
     * When each deal last had an email, call, meeting or note (tasks do not count), on the deal itself or on any of its
     * contacts. Links are read both ways, as associations can point either way, plus the deal's contact list.
     */
    Map<UUID, LocalDateTime> lastActivity(List<DealRow> rows) {
        Map<UUID, LocalDateTime> out = new HashMap<>();
        List<UUID> ids = rows.stream().filter(HomeFigures::isOpen).map(DealRow::id).toList();
        LocalDateTime now = LocalDateTime.now(ZoneOffset.UTC);
        for (int i = 0; i < ids.size(); i += CHUNK) {
            List<UUID> chunk = ids.subList(i, Math.min(ids.size(), i + CHUNK));
            Map<UUID, Set<UUID>> contactsOf = new HashMap<>();
            for (Object[] r : native_("""
                    SELECT deal_id, contact_id FROM deal_contacts WHERE deal_id IN (:ids)
                    UNION SELECT from_record_id, to_record_id FROM associations
                          WHERE from_object_type = 'DEAL' AND to_object_type = 'CONTACT' AND from_record_id IN (:ids)
                    UNION SELECT to_record_id, from_record_id FROM associations
                          WHERE to_object_type = 'DEAL' AND from_object_type = 'CONTACT' AND to_record_id IN (:ids)""", chunk, null)) {
                contactsOf.computeIfAbsent((UUID) r[0], k -> new HashSet<>()).add((UUID) r[1]);
            }
            Set<UUID> records = new HashSet<>(chunk);
            contactsOf.values().forEach(records::addAll);
            Map<UUID, LocalDateTime> lastOf = new HashMap<>();
            List<UUID> recordList = new ArrayList<>(records);
            for (int j = 0; j < recordList.size(); j += CHUNK) {
                for (Object[] r : native_("""
                        SELECT x.rec, MAX(LEAST(a.activity_date, :now)) FROM (
                            SELECT s.to_record_id AS rec, s.from_record_id AS act FROM associations s
                             WHERE s.from_object_type = 'ACTIVITY' AND s.to_record_id IN (:ids)
                            UNION ALL
                            SELECT s.from_record_id, s.to_record_id FROM associations s
                             WHERE s.to_object_type = 'ACTIVITY' AND s.from_record_id IN (:ids)
                        ) x JOIN activities a ON a.id = x.act
                        WHERE a.activity_type <> 'TASK'
                        GROUP BY x.rec""", recordList.subList(j, Math.min(recordList.size(), j + CHUNK)), now)) {
                    lastOf.put((UUID) r[0], toLdt(r[1]));
                }
            }
            for (UUID deal : chunk) {
                LocalDateTime best = lastOf.get(deal);
                for (UUID c : contactsOf.getOrDefault(deal, Set.of())) best = later(best, lastOf.get(c));
                if (best != null) out.put(deal, best);
            }
        }
        return out;
    }

    @SuppressWarnings("unchecked")
    private List<Object[]> native_(String sql, List<UUID> ids, LocalDateTime now) {
        var q = em.createNativeQuery(sql).setParameter("ids", ids);
        if (now != null) q.setParameter("now", now);
        return (List<Object[]>) q.getResultList();
    }

    /** Contracts in these statuses, optionally only one owner's; with company loaded. */
    private List<Contract> contractsIn(List<ContractStatus> statuses, UUID ownerId) {
        var q = em.createQuery("SELECT c FROM Contract c JOIN FETCH c.company WHERE c.status IN :st"
                + (ownerId == null ? "" : " AND c.owner.id = :owner") + " ORDER BY c.updatedAt", Contract.class)
                .setParameter("st", statuses);
        if (ownerId != null) q.setParameter("owner", ownerId);
        return q.getResultList();
    }

    // ─── Small helpers ───────────────────────────────────────────────────────

    private static void count(Map<String, Long> counts, String key, Map<String, String[]> text, String label, String tone) {
        counts.merge(key, 1L, Long::sum);
        text.putIfAbsent(key, new String[]{label, tone});
    }

    private static String contractTitle(Contract c) {
        return c.getContractNumber() + ", " + nz(c.getCustomerName());
    }

    /** Why a contract came back: the customer asked for changes, the customer declined, or it was rejected at approval. */
    static String sentBackReason(Contract c) {
        if (c.getStatus() == ContractStatus.CHANGES_REQUESTED) return "the customer asked for changes";
        String r = nz(c.getRejectionReason());
        if (r.startsWith("Declined by") || r.startsWith("The customer declined")) return "the customer declined to sign";
        return "rejected at approval, see the reason";
    }

    private static String kindWord(Contract c) {
        return c.getKind() == ContractKind.NDA ? "NDA" : "order";
    }

    private static String sentBy(Contract c) {
        return c.getOwner() == null ? null : "from " + c.getOwner().getDisplayName();
    }

    private static String contractValue(Contract c, Map<ContractCurrency, BigDecimal> rates) {
        if (c.getKind() == ContractKind.NDA || c.getAcv() == null || c.getCurrency() == null) return null;
        BigDecimal rate = c.getCurrency() == ContractCurrency.INR ? BigDecimal.ONE : rates.get(c.getCurrency());
        return rate == null ? null : HomeFigures.money(c.getAcv().multiply(rate));
    }

    private static String statusWord(CampaignStatus s) {
        return switch (s) {
            case ACTIVE -> "Sending";
            case SCHEDULED -> "Scheduled";
            case PAUSED -> "Paused";
            default -> s.name().charAt(0) + s.name().substring(1).toLowerCase(Locale.ROOT);
        };
    }

    private static String trimPct(double v) {
        return (v == Math.rint(v) ? Long.toString((long) v) : Double.toString(v)) + "%";
    }

    private static Boolean up(String change) {
        if (change == null) return null;
        if (change.startsWith("+")) return true;
        if (change.startsWith("-")) return false;
        return null;
    }

    private static String join(String... parts) {
        StringJoiner j = new StringJoiner(" · ");
        for (String p : parts) if (p != null && !p.isBlank()) j.add(p);
        return j.toString();
    }

    private static String day(LocalDate d) {
        return d == null ? "" : d.format(DAY);
    }

    private static LocalDate dateOf(LocalDateTime a, LocalDateTime b) {
        LocalDateTime v = a != null ? a : b;
        return v == null ? null : v.toLocalDate();
    }

    private static LocalDateTime later(LocalDateTime a, LocalDateTime b) {
        if (a == null) return b;
        if (b == null) return a;
        return a.isAfter(b) ? a : b;
    }

    private static LocalDateTime toLdt(Object o) {
        if (o == null) return null;
        if (o instanceof LocalDateTime l) return l;
        if (o instanceof Timestamp t) return t.toLocalDateTime();
        if (o instanceof Instant i) return LocalDateTime.ofInstant(i, ZoneOffset.UTC);
        if (o instanceof OffsetDateTime odt) return odt.withOffsetSameInstant(ZoneOffset.UTC).toLocalDateTime();
        return null;
    }

    private static String firstName(User u) {
        String n = u.getName();
        if (n == null || n.isBlank()) return null;
        return n.trim().split("\\s+")[0];
    }

    private static String nz(String s) {
        return s == null ? "" : s;
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s;
    }

}

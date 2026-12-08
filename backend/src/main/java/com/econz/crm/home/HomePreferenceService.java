package com.econz.crm.home;

import com.econz.crm.rbac.RbacService;
import com.econz.crm.team.Team;
import com.econz.crm.team.TeamRepository;
import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * A person's Home page choices: which sections show and in what order, which quick action buttons, the stalled-deal
 * threshold and (for managers) which managed teams the team switcher goes through. Everything a person sends is checked
 * here: unknown sections are refused, quick actions must be allowed by their permissions, teams must be ones they manage.
 */
@Service
@RequiredArgsConstructor
public class HomePreferenceService {

    /** The Home sections, in their default order. */
    public static final List<String> SECTIONS = List.of("today", "attention", "numbers", "recent", "changes");

    /** Quick actions and the permission each needs. Only actions that open a page are offered: none needs a record. */
    public static final Map<String, String> ACTION_PERMISSION = Map.of(
            "NEW_CONTACT", "contact.create",
            "NEW_COMPANY", "company.create",
            "NEW_DEAL", "deal.create",
            "NEW_ORDER", "contract.create",
            "NEW_NDA", "contract.create",
            "NEW_CAMPAIGN", "campaign.create",
            "NEW_TEAM", "team.create");

    /** The order actions are listed in (and picked from for a role's defaults). */
    static final List<String> ACTION_ORDER = List.of(
            "NEW_CONTACT", "NEW_COMPANY", "NEW_DEAL", "NEW_ORDER", "NEW_NDA", "NEW_CAMPAIGN", "NEW_TEAM");

    public static final int MAX_ACTIONS = 5;
    public static final Set<Integer> STALLED_DAYS = Set.of(7, 14, 30);
    public static final int DEFAULT_STALLED_DAYS = 14;

    private final HomePreferenceRepository repository;
    private final TeamRepository teams;
    private final RbacService rbac;

    /** What a person has chosen, or their role's defaults; filtered to what they may still use today. */
    public record Prefs(List<String> sectionOrder, List<String> hiddenSections, List<String> quickActions,
                        int stalledDays, List<UUID> teamIds) {}

    /** The choices plus what the person can choose from (for the Profile tab). */
    public record PrefsView(Prefs prefs, List<String> availableActions, List<TeamOption> managedTeams, boolean customised) {}

    public record TeamOption(UUID id, String name) {}

    public record PrefsRequest(List<String> sectionOrder, List<String> hiddenSections, List<String> quickActions,
                               Integer stalledDays, List<UUID> teamIds) {}

    @Transactional(readOnly = true)
    public Prefs prefs(User user) {
        return repository.findById(user.getId()).map(p -> fromRow(p, user)).orElseGet(() -> defaults(user));
    }

    @Transactional(readOnly = true)
    public PrefsView view(User user) {
        return new PrefsView(prefs(user), availableActions(user), managedTeams(user), repository.existsById(user.getId()));
    }

    @Transactional
    public PrefsView save(User user, PrefsRequest req) {
        if (req == null) throw new IllegalArgumentException("Nothing to save.");
        List<String> order = req.sectionOrder() == null ? SECTIONS : req.sectionOrder();
        if (order.size() != SECTIONS.size() || !new LinkedHashSet<>(order).containsAll(SECTIONS)) {
            throw new IllegalArgumentException("The section list must name each Home section once.");
        }
        List<String> hidden = req.hiddenSections() == null ? List.of() : req.hiddenSections();
        if (!SECTIONS.containsAll(hidden)) throw new IllegalArgumentException("Unknown Home section.");

        List<String> actions = req.quickActions() == null ? List.of() : req.quickActions();
        if (actions.size() > MAX_ACTIONS) throw new IllegalArgumentException("Pick at most " + MAX_ACTIONS + " quick actions.");
        List<String> allowed = availableActions(user);
        for (String a : actions) {
            if (!allowed.contains(a)) throw new IllegalArgumentException("That quick action is not available to you.");
        }
        int stalled = req.stalledDays() == null ? DEFAULT_STALLED_DAYS : req.stalledDays();
        if (!STALLED_DAYS.contains(stalled)) throw new IllegalArgumentException("Choose 7, 14 or 30 days.");

        List<UUID> managed = managedTeams(user).stream().map(TeamOption::id).toList();
        List<UUID> chosen = req.teamIds() == null ? List.of() : req.teamIds();
        if (!managed.containsAll(chosen)) throw new IllegalArgumentException("You can only pick teams you manage.");

        HomePreference p = repository.findById(user.getId()).orElseGet(HomePreference::new);
        p.setUserId(user.getId());
        p.setSectionOrder(String.join(",", order));
        p.setHiddenSections(String.join(",", new LinkedHashSet<>(hidden)));
        p.setQuickActions(String.join(",", new LinkedHashSet<>(actions)));
        p.setStalledDays(stalled);
        // every managed team ticked is stored as "all", so a team the person starts managing later shows up too
        p.setTeamIds(chosen.isEmpty() || new LinkedHashSet<>(chosen).containsAll(managed) ? ""
                : String.join(",", new LinkedHashSet<>(chosen).stream().map(UUID::toString).toList()));
        p.setUpdatedAt(LocalDateTime.now(ZoneOffset.UTC));
        repository.save(p);
        return view(user);
    }

    /** Back to the role's defaults. */
    @Transactional
    public PrefsView reset(User user) {
        repository.deleteById(user.getId());
        repository.flush();
        return new PrefsView(defaults(user), availableActions(user), managedTeams(user), false);
    }

    /** Quick actions this person's permissions allow, in display order. */
    public List<String> availableActions(User user) {
        return ACTION_ORDER.stream().filter(a -> rbac.hasPermission(user, ACTION_PERMISSION.get(a))).toList();
    }

    /** Active teams this person manages. */
    public List<TeamOption> managedTeams(User user) {
        return teams.findActiveByManagerId(user.getId(), null).stream().map(t -> new TeamOption(t.getId(), t.getName())).toList();
    }

    /** The teams the Home team switcher goes through: the chosen ones still managed, else all managed. */
    public List<Team> switcherTeams(User user, Prefs prefs) {
        List<Team> managed = teams.findActiveByManagerId(user.getId(), null);
        if (prefs.teamIds().isEmpty()) return managed;
        List<Team> picked = managed.stream().filter(t -> prefs.teamIds().contains(t.getId())).toList();
        return picked.isEmpty() ? managed : picked;
    }

    Prefs defaults(User user) {
        List<String> preferred = rbac.isMarketing(user) ? List.of("NEW_CAMPAIGN", "NEW_CONTACT", "NEW_COMPANY")
                : (rbac.isRevOps(user) || rbac.isRevOpsAdmin(user)) ? List.of("NEW_ORDER", "NEW_NDA", "NEW_COMPANY", "NEW_DEAL")
                : rbac.isAdmin(user) ? List.of("NEW_TEAM", "NEW_DEAL", "NEW_CONTACT", "NEW_COMPANY")
                : List.of("NEW_CONTACT", "NEW_COMPANY", "NEW_DEAL", "NEW_ORDER");
        List<String> allowed = availableActions(user);
        List<String> actions = preferred.stream().filter(allowed::contains).limit(MAX_ACTIONS).toList();
        return new Prefs(SECTIONS, List.of(), actions, DEFAULT_STALLED_DAYS, List.of());
    }

    private Prefs fromRow(HomePreference p, User user) {
        List<String> order = new ArrayList<>(split(p.getSectionOrder()).stream().filter(SECTIONS::contains).distinct().toList());
        for (String s : SECTIONS) if (!order.contains(s)) order.add(s);
        List<String> hidden = split(p.getHiddenSections()).stream().filter(SECTIONS::contains).toList();
        List<String> allowed = availableActions(user);
        List<String> actions = split(p.getQuickActions()).stream().filter(allowed::contains).limit(MAX_ACTIONS).toList();
        List<UUID> teamIds = new ArrayList<>();
        for (String s : split(p.getTeamIds())) {
            try { teamIds.add(UUID.fromString(s)); } catch (IllegalArgumentException ignored) { /* stale value */ }
        }
        int stalled = STALLED_DAYS.contains(p.getStalledDays()) ? p.getStalledDays() : DEFAULT_STALLED_DAYS;
        return new Prefs(List.copyOf(order), hidden, actions, stalled, List.copyOf(teamIds));
    }

    private static List<String> split(String s) {
        if (s == null || s.isBlank()) return List.of();
        return Arrays.stream(s.split(",")).map(String::trim).filter(x -> !x.isEmpty()).toList();
    }
}

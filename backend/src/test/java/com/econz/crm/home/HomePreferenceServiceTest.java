package com.econz.crm.home;

import com.econz.crm.rbac.RbacService;
import com.econz.crm.team.Team;
import com.econz.crm.team.TeamRepository;
import com.econz.crm.user.User;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;

import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class HomePreferenceServiceTest {

    @Mock HomePreferenceRepository repository;
    @Mock TeamRepository teams;
    @Mock RbacService rbac;
    @InjectMocks HomePreferenceService service;

    private User rep;
    private Team south;
    private Team west;

    @BeforeEach
    void setUp() {
        rep = User.builder().id(UUID.randomUUID()).name("Ravi Kumar").email("ravi@example.test").build();
        Set<String> granted = Set.of("contact.create", "company.create", "deal.create", "contract.create");
        when(rbac.hasPermission(any(), anyString())).thenAnswer(i -> granted.contains(i.getArgument(1, String.class)));
        south = team("Enterprise South");
        west = team("Mid-market West");
        when(teams.findActiveByManagerId(eq(rep.getId()), isNull())).thenReturn(List.of(south, west));
        when(repository.findById(rep.getId())).thenReturn(Optional.empty());
    }

    private static Team team(String name) {
        Team t = new Team();
        t.setId(UUID.randomUUID());
        t.setName(name);
        return t;
    }

    private static HomePreferenceService.PrefsRequest req(List<String> order, List<String> hidden, List<String> actions,
                                                          Integer days, List<UUID> teams) {
        return new HomePreferenceService.PrefsRequest(order, hidden, actions, days, teams);
    }

    @Test
    void defaultsKeepOnlyActionsThePersonMayUse() {
        HomePreferenceService.Prefs p = service.prefs(rep);
        assertThat(p.sectionOrder()).isEqualTo(HomePreferenceService.SECTIONS);
        assertThat(p.quickActions()).containsExactly("NEW_CONTACT", "NEW_COMPANY", "NEW_DEAL", "NEW_ORDER");
        assertThat(p.stalledDays()).isEqualTo(14);
        assertThat(service.availableActions(rep)).doesNotContain("NEW_CAMPAIGN", "NEW_TEAM");
    }

    @Test
    void refusesWhatThePersonMayNotChoose() {
        List<String> order = HomePreferenceService.SECTIONS;
        assertThatThrownBy(() -> service.save(rep, req(List.of("today", "today", "attention", "numbers", "recent"), null, null, 14, null)))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> service.save(rep, req(order, List.of("tasks"), null, 14, null)))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> service.save(rep, req(order, null, List.of("NEW_CAMPAIGN"), 14, null)))
                .as("no campaign.create").isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> service.save(rep, req(order, null,
                List.of("NEW_CONTACT", "NEW_COMPANY", "NEW_DEAL", "NEW_ORDER", "NEW_NDA", "NEW_CONTACT"), 14, null)))
                .as("more than five").isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> service.save(rep, req(order, null, null, 10, null)))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> service.save(rep, req(order, null, null, 14, List.of(UUID.randomUUID()))))
                .as("a team they do not manage").isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void savesChoicesAndStoresAllTeamsAsEmpty() {
        List<String> order = List.of("numbers", "today", "attention", "recent", "changes");
        service.save(rep, req(order, List.of("changes"), List.of("NEW_DEAL"), 30, List.of(south.getId(), west.getId())));
        ArgumentCaptor<HomePreference> saved = ArgumentCaptor.forClass(HomePreference.class);
        verify(repository).save(saved.capture());
        assertThat(saved.getValue().getSectionOrder()).isEqualTo("numbers,today,attention,recent,changes");
        assertThat(saved.getValue().getHiddenSections()).isEqualTo("changes");
        assertThat(saved.getValue().getQuickActions()).isEqualTo("NEW_DEAL");
        assertThat(saved.getValue().getStalledDays()).isEqualTo(30);
        assertThat(saved.getValue().getTeamIds()).as("every managed team ticked").isEmpty();
    }

    @Test
    void switcherUsesChosenTeamsStillManaged() {
        HomePreferenceService.Prefs one = new HomePreferenceService.Prefs(HomePreferenceService.SECTIONS, List.of(), List.of(), 14,
                List.of(west.getId()));
        assertThat(service.switcherTeams(rep, one)).containsExactly(west);
        HomePreferenceService.Prefs gone = new HomePreferenceService.Prefs(HomePreferenceService.SECTIONS, List.of(), List.of(), 14,
                List.of(UUID.randomUUID()));
        assertThat(service.switcherTeams(rep, gone)).as("falls back to all managed").containsExactly(south, west);
    }
}

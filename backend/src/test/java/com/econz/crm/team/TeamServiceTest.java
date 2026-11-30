package com.econz.crm.team;

import com.econz.crm.common.exception.ForbiddenException;
import com.econz.crm.company.CompanyRepository;
import com.econz.crm.contact.ContactRepository;
import com.econz.crm.deal.DealRepository;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.rbac.Role;
import com.econz.crm.team.dto.*;
import com.econz.crm.user.User;
import com.econz.crm.user.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
public class TeamServiceTest {

    @Test
    @DisplayName("Someone without a role sees every active team and can open any of them")
    void viewOnlyPersonSeesAllTeams() {
        User newcomer = User.builder().id(UUID.randomUUID()).email("new@econz.net").name("New Person").build();
        Team team = Team.builder().id(UUID.randomUUID()).name("North").manager(managerUser).build();
        when(rbacService.hasNoRole(newcomer)).thenReturn(true);
        when(teamRepository.findActiveWithSearch(null)).thenReturn(List.of(team));
        when(teamRepository.findByIdWithManager(team.getId())).thenReturn(Optional.of(team));
        when(teamMemberRepository.findByTeamId(team.getId())).thenReturn(List.of());

        assertEquals(1, teamService.getTeams(null, true, newcomer).size());
        assertEquals("North", teamService.getTeamById(team.getId(), newcomer).name());
        verify(teamRepository, never()).findAllWithSearch(any());
    }

    @Mock
    private TeamRepository teamRepository;

    @Mock
    private TeamMemberRepository teamMemberRepository;

    @Mock
    private UserRepository userRepository;

    @Mock
    private RbacService rbacService;

    @Mock
    private CompanyRepository companyRepository;

    @Mock
    private ContactRepository contactRepository;

    @Mock
    private DealRepository dealRepository;

    @Mock
    private com.econz.crm.sharing.RecordTeamAccessRepository recordTeamAccessRepository;

    @Mock
    private com.econz.crm.audit.AuditLogService auditLogService;

    @InjectMocks
    private TeamService teamService;

    private User adminActor;
    private User managerUser;
    private User repUser;
    private Role adminRole;
    private Role managerRole;
    private Role repRole;

    @BeforeEach
    void setUp() {
        adminRole = Role.builder().id(UUID.randomUUID()).name("ADMIN").build();
        managerRole = Role.builder().id(UUID.randomUUID()).name("SALES_MANAGER").build();
        repRole = Role.builder().id(UUID.randomUUID()).name("SALES_REPRESENTATIVE").build();

        adminActor = User.builder()
                .id(UUID.randomUUID())
                .email("admin@econz.net")
                .name("Admin User")
                .role(adminRole)
                .build();

        managerUser = User.builder()
                .id(UUID.randomUUID())
                .email("manager@econz.net")
                .name("Manager User")
                .role(managerRole)
                .build();

        repUser = User.builder()
                .id(UUID.randomUUID())
                .email("rep@econz.net")
                .name("Rep User")
                .role(repRole)
                .build();
    }

    @Test
    @DisplayName("createTeam - creates team and adds manager as member")
    void createTeam_success() {
        TeamCreateRequest req = new TeamCreateRequest("North America Sales", "NA Team", managerUser.getId());

        when(teamRepository.existsByNameIgnoreCase("North America Sales")).thenReturn(false);
        when(userRepository.findById(managerUser.getId())).thenReturn(Optional.of(managerUser));

        Team savedTeam = Team.builder()
                .id(UUID.randomUUID())
                .name("North America Sales")
                .description("NA Team")
                .manager(managerUser)
                .isActive(true)
                .build();

        when(teamRepository.save(any(Team.class))).thenReturn(savedTeam);
        when(teamMemberRepository.findByTeamId(savedTeam.getId())).thenReturn(List.of());

        TeamDetailResponse response = teamService.createTeam(req, adminActor);

        assertNotNull(response);
        assertEquals("North America Sales", response.name());
        assertEquals(managerUser.getId(), response.manager().id());
        verify(teamMemberRepository).save(any(TeamMember.class));
    }

    @Test
    @DisplayName("createTeam - duplicate name throws exception")
    void createTeam_duplicateName_throwsException() {
        TeamCreateRequest req = new TeamCreateRequest("North America Sales", "NA Team", managerUser.getId());

        when(teamRepository.existsByNameIgnoreCase("North America Sales")).thenReturn(true);

        assertThrows(com.econz.crm.common.exception.RelationshipConflictException.class, () -> teamService.createTeam(req, adminActor));
        verify(teamRepository, never()).save(any());
    }

    @Test
    @DisplayName("createTeam - manager with non-SALES_MANAGER role throws exception")
    void createTeam_invalidRole_throwsException() {
        TeamCreateRequest req = new TeamCreateRequest("North America Sales", "NA Team", repUser.getId());

        when(teamRepository.existsByNameIgnoreCase("North America Sales")).thenReturn(false);
        when(userRepository.findById(repUser.getId())).thenReturn(Optional.of(repUser));

        assertThrows(com.econz.crm.common.exception.RelationshipConflictException.class, () -> teamService.createTeam(req, adminActor));
    }

    @Test
    @DisplayName("setTeamActive - deactivation clears primary flags for all members")
    void setTeamActive_deactivate_clearsPrimaryFlags() {
        UUID teamId = UUID.randomUUID();
        Team team = Team.builder()
                .id(teamId)
                .name("Team A")
                .manager(managerUser)
                .isActive(true)
                .build();

        when(teamRepository.findByIdWithManager(teamId)).thenReturn(Optional.of(team));
        when(teamRepository.save(any(Team.class))).thenAnswer(inv -> inv.getArgument(0));
        when(teamMemberRepository.findByTeamId(teamId)).thenReturn(List.of());

        TeamStatusRequest req = new TeamStatusRequest(false);
        TeamDetailResponse res = teamService.setTeamActive(teamId, req, adminActor);

        assertFalse(res.isActive());
        verify(teamMemberRepository).clearPrimaryFlagsForTeam(teamId);
    }

    @Test
    @DisplayName("removeMember - cannot remove the current team manager")
    void removeMember_manager_throwsException() {
        UUID teamId = UUID.randomUUID();
        Team team = Team.builder()
                .id(teamId)
                .name("Team A")
                .manager(managerUser)
                .isActive(true)
                .build();

        when(teamRepository.findByIdWithManager(teamId)).thenReturn(Optional.of(team));

        assertThrows(com.econz.crm.common.exception.RelationshipConflictException.class, () ->
                teamService.removeMember(teamId, managerUser.getId(), adminActor));
    }

    @Test
    @DisplayName("removeMember - removes non-manager member successfully")
    void removeMember_nonManager_success() {
        UUID teamId = UUID.randomUUID();
        Team team = Team.builder()
                .id(teamId)
                .name("Team A")
                .manager(managerUser)
                .isActive(true)
                .build();

        TeamMember member = TeamMember.builder()
                .id(UUID.randomUUID())
                .team(team)
                .user(repUser)
                .build();

        when(teamRepository.findByIdWithManager(teamId)).thenReturn(Optional.of(team));
        when(teamMemberRepository.findByTeamIdAndUserId(teamId, repUser.getId())).thenReturn(Optional.of(member));

        teamService.removeMember(teamId, repUser.getId(), adminActor);

        verify(teamMemberRepository).delete(member);
    }

    @Test
    @DisplayName("addMember - Sales Manager cannot add to team they don't manage")
    void addMember_salesManagerNotManaging_throwsForbidden() {
        UUID teamId = UUID.randomUUID();
        User otherManager = User.builder()
                .id(UUID.randomUUID())
                .name("Other Manager")
                .role(managerRole)
                .build();

        Team team = Team.builder()
                .id(teamId)
                .name("Team Other")
                .manager(otherManager)
                .isActive(true)
                .build();

        when(teamRepository.findByIdWithManager(teamId)).thenReturn(Optional.of(team));
        when(rbacService.isSalesManager(managerUser)).thenReturn(true);

        AddTeamMemberRequest req = new AddTeamMemberRequest(repUser.getId());

        assertThrows(ForbiddenException.class, () ->
                teamService.addMember(teamId, req, managerUser));
    }

    @Test
    @DisplayName("addMember - a Marketing user cannot be put in a team")
    void addMember_marketingUser_isRefused() {
        UUID teamId = UUID.randomUUID();
        User marketing = User.builder().id(UUID.randomUUID()).name("Marketer")
                .role(Role.builder().id(UUID.randomUUID()).name("MARKETING").build()).build();
        Team team = Team.builder().id(teamId).name("Team").manager(managerUser).isActive(true).build();
        when(teamRepository.findByIdWithManager(teamId)).thenReturn(Optional.of(team));
        when(userRepository.findById(marketing.getId())).thenReturn(Optional.of(marketing));
        when(rbacService.isMarketing(marketing)).thenReturn(true);

        IllegalArgumentException e = assertThrows(IllegalArgumentException.class, () ->
                teamService.addMember(teamId, new AddTeamMemberRequest(marketing.getId()), adminActor));
        assertTrue(e.getMessage().contains("Marketing users cannot be in a team"));
    }

    @Test
    @DisplayName("deleteTeam - Admin deletes team, cleans up records, memberships, and shares")
    void deleteTeam_admin_success() {
        UUID teamId = UUID.randomUUID();
        Team team = Team.builder()
                .id(teamId)
                .name("Team To Delete")
                .manager(managerUser)
                .isActive(true)
                .build();

        when(rbacService.isAdmin(adminActor)).thenReturn(true);
        when(teamRepository.findByIdWithManager(teamId)).thenReturn(Optional.of(team));

        teamService.deleteTeam(teamId, adminActor);

        verify(companyRepository).clearAssignedTeam(teamId);
        verify(contactRepository).clearAssignedTeam(teamId);
        verify(dealRepository).clearAssignedTeam(teamId);
        verify(recordTeamAccessRepository).deleteByTeamId(teamId);
        verify(teamMemberRepository).deleteByTeamId(teamId);
        verify(teamRepository).delete(team);
    }

    @Test
    @DisplayName("deleteTeam - Non-admin without team.delete permission throws ForbiddenException")
    void deleteTeam_nonAdmin_checksPermission() {
        UUID teamId = UUID.randomUUID();
        when(rbacService.isAdmin(repUser)).thenReturn(false);
        doThrow(new ForbiddenException("Access denied")).when(rbacService).requirePermission(repUser, "team.delete");

        assertThrows(ForbiddenException.class, () -> teamService.deleteTeam(teamId, repUser));
        verify(teamRepository, never()).delete(any());
    }
}

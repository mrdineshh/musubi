package com.econz.crm.team;

import com.econz.crm.common.exception.RelationshipConflictException;
import com.econz.crm.common.exception.ForbiddenException;
import com.econz.crm.common.exception.ResourceNotFoundException;
import com.econz.crm.audit.AuditLogService;
import com.econz.crm.company.CompanyRepository;
import com.econz.crm.company.dto.CompanyResponse;
import com.econz.crm.contact.ContactRepository;
import com.econz.crm.contact.dto.ContactResponse;
import com.econz.crm.deal.DealRepository;
import com.econz.crm.deal.dto.DealResponse;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.team.dto.*;
import com.econz.crm.user.User;
import com.econz.crm.user.UserRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * Core business logic for team lifecycle, membership, and primary team management.
 *
 * Authorization summary:
 *   - SUPER_ADMIN / ADMIN: full access to all operations.
 *   - SALES_MANAGER: view/manage only their own teams (scoped at service layer).
 *   - SALES_REPRESENTATIVE / VIEWER: read-only (view/view_members) on their own teams.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class TeamService {

    private final TeamRepository teamRepository;
    private final TeamMemberRepository teamMemberRepository;
    private final UserRepository userRepository;
    private final RbacService rbacService;
    private final CompanyRepository companyRepository;
    private final ContactRepository contactRepository;
    private final DealRepository dealRepository;
    private final com.econz.crm.sharing.RecordTeamAccessRepository recordTeamAccessRepository;
    private final AuditLogService auditLogService;

    // ─── Team Lifecycle ───────────────────────────────────────────────────────

    /**
     * Creates a new team.
     * Requires: team.create permission (SUPER_ADMIN / ADMIN only by role mapping).
     * Atomically creates the team and adds the manager as the first member.
     */
    @Transactional
    public TeamDetailResponse createTeam(TeamCreateRequest req, User actor) {
        rbacService.requirePermission(actor, "team.create");

        // Validate name uniqueness globally (active + inactive)
        if (teamRepository.existsByNameIgnoreCase(req.name().trim())) {
            throw new RelationshipConflictException("A team with the name '" + req.name().trim() + "' already exists.");
        }

        // Validate manager
        User manager = resolveAndValidateManager(req.managerUserId());

        Team team = Team.builder()
                .name(req.name().trim())
                .description(req.description())
                .manager(manager)
                .isActive(true)
                .createdBy(actor)
                .updatedBy(actor)
                .build();
        team = teamRepository.save(team);

        // Auto-add manager as a team member
        TeamMember managerMembership = TeamMember.builder()
                .team(team)
                .user(manager)
                .isPrimary(false)
                .build();
        teamMemberRepository.save(managerMembership);

        log.info("Team created: id={} name={} manager={} by={}", team.getId(), team.getName(),
                manager.getEmail(), actor.getEmail());

        auditLogService.log(actor, "TEAM_CREATED", "TEAM", team.getId(),
                "Team created: " + team.getName() + " (manager: " + manager.getDisplayName() + ")",
                null,
                java.util.Map.of("name", team.getName(), "managerId", manager.getId().toString()),
                null);

        List<TeamMemberResponse> members = buildMemberResponses(team.getId(), team.getManager().getId());
        return TeamDetailResponse.from(team, members);
    }

    /**
     * Updates team name and/or description.
     * Requires: team.edit permission.
     */
    @Transactional
    public TeamDetailResponse updateTeam(UUID teamId, TeamUpdateRequest req, User actor) {
        rbacService.requirePermission(actor, "team.edit");
        Team team = findTeamOrThrow(teamId);

        if (req.name() != null) {
            String trimmed = req.name().trim();
            if (teamRepository.existsByNameIgnoreCaseAndIdNot(trimmed, teamId)) {
                throw new RelationshipConflictException("A team with the name '" + trimmed + "' already exists.");
            }
            team.setName(trimmed);
        }
        if (req.description() != null) {
            team.setDescription(req.description());
        }
        team.setUpdatedBy(actor);
        team = teamRepository.save(team);

        log.info("Team updated: id={} by={}", teamId, actor.getEmail());
        auditLogService.log(actor, "TEAM_UPDATED", "TEAM", teamId,
                "Team updated: " + team.getName(),
                null, null, null);
        List<TeamMemberResponse> members = buildMemberResponses(team.getId(), team.getManager().getId());
        return TeamDetailResponse.from(team, members);
    }

    /**
     * Changes the manager of an existing team.
     * Requires: team.assign_manager permission.
     * The previous manager retains ordinary membership; they are not auto-removed.
     */
    @Transactional
    public TeamDetailResponse changeManager(UUID teamId, TeamManagerChangeRequest req, User actor) {
        rbacService.requirePermission(actor, "team.assign_manager");
        Team team = findTeamOrThrow(teamId);

        User newManager = resolveAndValidateManager(req.managerUserId());

        // Add new manager as a member if not already
        if (!teamMemberRepository.existsByTeamIdAndUserId(teamId, newManager.getId())) {
            TeamMember membership = TeamMember.builder()
                    .team(team)
                    .user(newManager)
                    .isPrimary(false)
                    .build();
            teamMemberRepository.save(membership);
        }

        // Previous manager retains membership; no automatic removal.
        User previousManager = team.getManager();
        team.setManager(newManager);
        team.setUpdatedBy(actor);
        team = teamRepository.save(team);

        log.info("Team manager changed: teamId={} from={} to={} by={}",
                teamId, previousManager.getEmail(), newManager.getEmail(), actor.getEmail());
        auditLogService.log(actor, "TEAM_MANAGER_CHANGED", "TEAM", teamId,
                "Team manager changed from " + previousManager.getDisplayName() + " to " + newManager.getDisplayName() + " on team " + team.getName(),
                java.util.Map.of("previousManagerId", previousManager.getId().toString()),
                java.util.Map.of("newManagerId", newManager.getId().toString()),
                null);

        List<TeamMemberResponse> members = buildMemberResponses(team.getId(), team.getManager().getId());
        return TeamDetailResponse.from(team, members);
    }

    /**
     * Activates or deactivates a team.
     * Deactivating a team clears is_primary for all its members.
     * Requires: team.activate or team.deactivate permission.
     */
    @Transactional
    public TeamDetailResponse setTeamActive(UUID teamId, TeamStatusRequest req, User actor) {
        String requiredPermission = Boolean.TRUE.equals(req.isActive()) ? "team.activate" : "team.deactivate";
        rbacService.requirePermission(actor, requiredPermission);

        Team team = findTeamOrThrow(teamId);

        if (!req.isActive() && team.isActive()) {
            // Clear primary flags for all members of this team
            int cleared = teamMemberRepository.clearPrimaryFlagsForTeam(teamId);
            if (cleared > 0) {
                log.info("Cleared {} primary team flags on deactivation of teamId={}", cleared, teamId);
            }
        }

        team.setActive(req.isActive());
        team.setUpdatedBy(actor);
        team = teamRepository.save(team);

        log.info("Team status changed: id={} isActive={} by={}", teamId, req.isActive(), actor.getEmail());
        auditLogService.log(actor, req.isActive() ? "TEAM_ACTIVATED" : "TEAM_DEACTIVATED", "TEAM", teamId,
                "Team " + (req.isActive() ? "activated" : "deactivated") + ": " + team.getName(),
                null, null, null);
        List<TeamMemberResponse> members = buildMemberResponses(team.getId(), team.getManager().getId());
        return TeamDetailResponse.from(team, members);
    }

    /**
     * Permanently deletes a team and removes all connections:
     *   - Unassigns primary team assignment from companies, contacts, and deals.
     *   - Removes all team-level record access shares (record_team_access).
     *   - Removes all team memberships (team_members).
     *   - Deletes the team entity.
     * Requires: team.delete permission (Admin and Super Admin only).
     */
    @Transactional
    public void deleteTeam(UUID teamId, User actor) {
        if (!rbacService.isAdmin(actor)) {
            rbacService.requirePermission(actor, "team.delete");
        }
        Team team = findTeamOrThrow(teamId);

        // 1. Unassign primary team from all records
        companyRepository.clearAssignedTeam(teamId);
        contactRepository.clearAssignedTeam(teamId);
        dealRepository.clearAssignedTeam(teamId);

        // 2. Remove all record_team_access shares for this team
        recordTeamAccessRepository.deleteByTeamId(teamId);

        // 3. Remove all team memberships
        teamMemberRepository.deleteByTeamId(teamId);

        // 4. Delete the team entity
        String teamName = team.getName();
        teamRepository.delete(team);

        log.info("Team deleted permanently: id={} name={} by={}", teamId, teamName, actor.getEmail());
        auditLogService.log(actor, "TEAM_DELETED", "TEAM", teamId,
                "Team permanently deleted: " + teamName,
                java.util.Map.of("id", teamId.toString(), "name", teamName),
                null, null);
    }

    // ─── Membership ───────────────────────────────────────────────────────────

    /**
     * Adds a user to a team.
     * Requires: team.manage_members.
     * SALES_MANAGER: can only add members to their own managed teams.
     */
    @Transactional
    public TeamMemberResponse addMember(UUID teamId, AddTeamMemberRequest req, User actor) {
        rbacService.requirePermission(actor, "team.manage_members");

        Team team = findTeamOrThrow(teamId);
        assertActiveTeam(team);
        assertActorManagesTeamIfSalesManager(actor, team);

        User targetUser = userRepository.findById(req.userId())
                .orElseThrow(() -> new ResourceNotFoundException("User not found: " + req.userId()));

        targetUser.requireActive();
        if (rbacService.isMarketing(targetUser)) {
            throw new IllegalArgumentException("Marketing users cannot be in a team: " + targetUser.getEmail());
        }
        if (teamMemberRepository.existsByTeamIdAndUserId(teamId, req.userId())) {
            throw new RelationshipConflictException("User " + targetUser.getEmail() + " is already a member of this team.");
        }

        TeamMember membership = TeamMember.builder()
                .team(team)
                .user(targetUser)
                .isPrimary(false)
                .build();
        membership = teamMemberRepository.save(membership);

        log.info("Member added: teamId={} userId={} by={}", teamId, req.userId(), actor.getEmail());
        auditLogService.log(actor, "TEAM_MEMBER_ADDED", "TEAM", teamId,
                "Member added to team " + team.getName() + ": " + targetUser.getDisplayName() + " (" + targetUser.getEmail() + ")",
                null,
                java.util.Map.of("userId", targetUser.getId().toString(), "userEmail", targetUser.getEmail()),
                null);
        return TeamMemberResponse.from(membership, team.getManager().getId());
    }

    /**
     * Removes a user from a team.
     * Requires: team.manage_members.
     * SALES_MANAGER: can only remove members from their own managed teams.
     * The team manager cannot be removed without first changing the team manager.
     * Removing a member who had isPrimary=TRUE automatically clears it (row is deleted).
     */
    @Transactional
    public void removeMember(UUID teamId, UUID userId, User actor) {
        rbacService.requirePermission(actor, "team.manage_members");

        Team team = findTeamOrThrow(teamId);
        assertActorManagesTeamIfSalesManager(actor, team);

        // Block direct removal of the current manager
        if (userId.equals(team.getManager().getId())) {
            throw new RelationshipConflictException(
                    "Cannot remove the team manager. Reassign the manager first via PATCH /api/v1/teams/" + teamId + "/manager.");
        }

        TeamMember membership = teamMemberRepository.findByTeamIdAndUserId(teamId, userId)
                .orElseThrow(() -> new ResourceNotFoundException(
                        "User " + userId + " is not a member of team " + teamId));

        teamMemberRepository.delete(membership);
        log.info("Member removed: teamId={} userId={} by={}", teamId, userId, actor.getEmail());
        auditLogService.log(actor, "TEAM_MEMBER_REMOVED", "TEAM", teamId,
                "Member removed from team " + team.getName() + ": user " + userId,
                java.util.Map.of("userId", userId.toString()),
                null, null);
    }

    /**
     * Sets or clears a user's primary team.
     *
     * Authorization:
     *   - Actor == targetUser: any active role, no special permission needed (self-management).
     *   - Actor != targetUser: requires team.manage_primary_team permission.
     *
     * Business rules:
     *   - teamId must be non-null and user must be an active member of that team.
     *   - teamId=null clears the primary team.
     *   - At most one primary team per user (enforced by DB index and this service).
     */
    @Transactional
    public void setPrimaryTeam(UUID targetUserId, SetPrimaryTeamRequest req, User actor) {
        // Authorization
        if (!actor.getId().equals(targetUserId)) {
            rbacService.requirePermission(actor, "team.manage_primary_team");
        }

        User targetUser = userRepository.findById(targetUserId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found: " + targetUserId));


        // Clear existing primary flag for this user (regardless of which team)
        teamMemberRepository.clearPrimaryForUser(targetUserId);

        if (req.teamId() != null) {
            Team team = findTeamOrThrow(req.teamId());

            if (!team.isActive()) {
                throw new RelationshipConflictException("Cannot set an inactive team as primary team.");
            }

            TeamMember membership = teamMemberRepository.findByTeamIdAndUserId(req.teamId(), targetUserId)
                    .orElseThrow(() -> new IllegalStateException(
                            "User " + targetUserId + " is not a member of team " + req.teamId()
                            + ". Add the user to the team before setting it as their primary team."));

            membership.setPrimary(true);
            teamMemberRepository.save(membership);
            log.info("Primary team set: userId={} teamId={} by={}", targetUserId, req.teamId(), actor.getEmail());
            auditLogService.log(actor, "TEAM_PRIMARY_SET", "USER", targetUserId,
                    "Primary team set to " + team.getName() + " for " + targetUser.getEmail(),
                    null, java.util.Map.of("teamId", team.getId().toString(), "teamName", team.getName()), null);
        } else {
            log.info("Primary team cleared: userId={} by={}", targetUserId, actor.getEmail());
            auditLogService.log(actor, "TEAM_PRIMARY_CLEARED", "USER", targetUserId,
                    "Primary team cleared for " + targetUser.getEmail(), null, null, null);
        }
    }

    // ─── Queries ─────────────────────────────────────────────────────────────

    /**
     * Returns teams scoped to the actor's role and visibility rules.
     */
    @Transactional(readOnly = true)
    public List<TeamDetailResponse> getTeams(String search, boolean includeInactive, User actor) {
        String searchParam = (search == null || search.isBlank()) ? null : search.trim();
        List<Team> teams;

        if (rbacService.isAdmin(actor)) {
            // SUPER_ADMIN / ADMIN: all teams with optional inactive filter
            teams = includeInactive
                    ? teamRepository.findAllWithSearch(searchParam)
                    : teamRepository.findActiveWithSearch(searchParam);
        } else if (rbacService.hasNoRole(actor)) {
            // Not given a role yet: may look at every active team (changing anything is refused elsewhere)
            teams = teamRepository.findActiveWithSearch(searchParam);
        } else if (rbacService.isSalesManager(actor)) {
            // SALES_MANAGER: only active teams they manage (includeInactive ignored)
            teams = teamRepository.findActiveByManagerId(actor.getId(), searchParam);
        } else {
            // SALES_REPRESENTATIVE / VIEWER: only active teams they're a member of
            teams = teamRepository.findActiveTeamsForUser(actor.getId(), searchParam);
        }

        return teams.stream()
                .map(t -> TeamDetailResponse.fromList(t, teamMemberRepository.countByTeamId(t.getId())))
                .collect(Collectors.toList());
    }

    /**
     * Returns full team detail (with members) scoped by actor's visibility.
     */
    @Transactional(readOnly = true)
    public TeamDetailResponse getTeamById(UUID teamId, User actor) {
        Team team = findTeamOrThrow(teamId);
        assertActorCanViewTeam(actor, team);

        List<TeamMemberResponse> members = buildMemberResponses(teamId, team.getManager().getId());
        return TeamDetailResponse.from(team, members);
    }

    /**
     * Returns all members of a team, scoped by actor's visibility.
     */
    @Transactional(readOnly = true)
    public List<TeamMemberResponse> getTeamMembers(UUID teamId, User actor) {
        Team team = findTeamOrThrow(teamId);
        assertActorCanViewTeam(actor, team);
        return buildMemberResponses(teamId, team.getManager().getId());
    }

    /**
     * Returns active teams as summaries — scoped by actor's role.
     * SUPER_ADMIN / ADMIN, and someone not given a role yet (view only): all active teams.
     * SALES_MANAGER: only teams they manage.
     * SALES_REPRESENTATIVE / VIEWER: empty list (they cannot assign teams).
     */
    @Transactional(readOnly = true)
    public List<TeamSummaryResponse> getActiveTeamSummaries(User actor) {
        if (rbacService.isSuperAdmin(actor) || rbacService.isAdmin(actor) || rbacService.hasNoRole(actor)) {
            return teamRepository.findAllActive().stream()
                    .map(t -> new TeamSummaryResponse(t.getId(), t.getName(), t.isActive()))
                    .collect(Collectors.toList());
        }
        if (rbacService.isSalesManager(actor)) {
            return teamRepository.findActiveByManagerId(actor.getId(), null).stream()
                    .map(t -> new TeamSummaryResponse(t.getId(), t.getName(), t.isActive()))
                    .collect(Collectors.toList());
        }
        // SALES_REPRESENTATIVE and VIEWER cannot assign teams — return empty list
        return List.of();
    }

    /**
     * Returns all active users who have the SALES_MANAGER role.
     */
    @Transactional(readOnly = true)
    public List<TeamDetailResponse.ManagerInfo> getEligibleManagers() {
        return userRepository.findAll().stream()
                .filter(u -> u.isActive() && u.getRole() != null && "SALES_MANAGER".equalsIgnoreCase(u.getRole().getName()))
                .map(u -> new TeamDetailResponse.ManagerInfo(u.getId(), u.getDisplayName(), u.getEmail(), u.getProfilePicture()))
                .sorted(java.util.Comparator.comparing(TeamDetailResponse.ManagerInfo::name, java.util.Comparator.nullsLast(String::compareToIgnoreCase)))
                .collect(Collectors.toList());
    }

    /**
     * Returns records assigned to a team, scoped to actor's visibility.
     */
    @Transactional(readOnly = true)
    public Object getRecordsAssignedToTeam(UUID teamId, String type, User actor) {
        Team team = findTeamOrThrow(teamId);
        assertActorCanViewTeam(actor, team);

        String recordType = type != null ? type.trim().toUpperCase() : "COMPANY";
        return switch (recordType) {
            case "COMPANY", "COMPANIES" -> companyRepository.findByAssignedTeamId(teamId).stream()
                    .map(CompanyResponse::from)
                    .collect(Collectors.toList());
            case "CONTACT", "CONTACTS" -> contactRepository.findByAssignedTeamId(teamId).stream()
                    .map(ContactResponse::from)
                    .collect(Collectors.toList());
            case "DEAL", "DEALS" -> dealRepository.findByAssignedTeamId(teamId).stream()
                    .map(DealResponse::from)
                    .collect(Collectors.toList());
            default -> throw new IllegalArgumentException("Unsupported record type: " + type + ". Supported: COMPANY, CONTACT, DEAL");
        };
    }

    // ─── Helpers ─────────────────────────────────────────────────────────────

    private Team findTeamOrThrow(UUID teamId) {
        return teamRepository.findByIdWithManager(teamId)
                .orElseThrow(() -> new ResourceNotFoundException("Team not found: " + teamId));
    }

    private User resolveAndValidateManager(UUID managerUserId) {
        User manager = userRepository.findById(managerUserId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found: " + managerUserId));
        manager.requireActive();
        if (manager.getRole() == null || !"SALES_MANAGER".equalsIgnoreCase(manager.getRole().getName())) {
            throw new RelationshipConflictException(
                    "Team manager must have the SALES_MANAGER role. User " + manager.getEmail()
                    + " has role: " + (manager.getRole() != null ? manager.getRole().getName() : "none"));
        }
        return manager;
    }

    private void assertActiveTeam(Team team) {
        if (!team.isActive()) {
            throw new RelationshipConflictException("Cannot add members to an inactive team: " + team.getName());
        }
    }

    private void assertActorManagesTeamIfSalesManager(User actor, Team team) {
        if (rbacService.isSalesManager(actor) && !team.getManager().getId().equals(actor.getId())) {
            throw new ForbiddenException("You can only manage members of teams you manage.");
        }
    }

    private void assertActorCanViewTeam(User actor, Team team) {
        if (rbacService.isAdmin(actor) || rbacService.hasNoRole(actor)) return;
        if (rbacService.isSalesManager(actor) && team.getManager().getId().equals(actor.getId())) return;
        if (teamMemberRepository.existsByTeamIdAndUserId(team.getId(), actor.getId())) return;
        throw new ForbiddenException("You do not have access to this team.");
    }

    private List<TeamMemberResponse> buildMemberResponses(UUID teamId, UUID managerUserId) {
        return teamMemberRepository.findByTeamId(teamId).stream()
                .map(tm -> TeamMemberResponse.from(tm, managerUserId))
                .collect(Collectors.toList());
    }
}

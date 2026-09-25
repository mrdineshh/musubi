package com.econz.crm.team;

import com.econz.crm.auth.CurrentUser;
import com.econz.crm.common.response.ApiResponse;
import com.econz.crm.team.dto.*;
import com.econz.crm.user.User;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

/**
 * REST controller for team management.
 *
 * All permission checks and scope enforcement happen in TeamService.
 * The controller is thin — it only maps HTTP to service calls.
 */
@RestController
@RequestMapping("/api/v1/teams")
@RequiredArgsConstructor
public class TeamController {

    private final TeamService teamService;

    // ─── Team CRUD ────────────────────────────────────────────────────────────

    /**
     * GET /api/v1/teams
     * Lists teams visible to the current user (role-scoped).
     * SUPER_ADMIN / ADMIN: all teams; can filter by includeInactive=true.
     * SALES_MANAGER: active teams they manage.
     * SALES_REPRESENTATIVE / VIEWER: active teams they are a member of.
     */
    @GetMapping
    public ResponseEntity<ApiResponse<List<TeamDetailResponse>>> getTeams(
            @RequestParam(required = false) String search,
            @RequestParam(defaultValue = "false") boolean includeInactive,
            @CurrentUser User actor) {
        return ResponseEntity.ok(ApiResponse.of(teamService.getTeams(search, includeInactive, actor)));
    }

    /**
     * POST /api/v1/teams
     * Creates a new team. Requires team.create (SUPER_ADMIN / ADMIN).
     */
    @PostMapping
    public ResponseEntity<ApiResponse<TeamDetailResponse>> createTeam(
            @RequestBody @Valid TeamCreateRequest req,
            @CurrentUser User actor) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.of(teamService.createTeam(req, actor)));
    }

    /**
     * GET /api/v1/teams/{id}
     * Returns full team detail including members. Scoped by role.
     */
    @GetMapping("/{id}")
    public ResponseEntity<ApiResponse<TeamDetailResponse>> getTeamById(
            @PathVariable UUID id,
            @CurrentUser User actor) {
        return ResponseEntity.ok(ApiResponse.of(teamService.getTeamById(id, actor)));
    }

    /**
     * PATCH /api/v1/teams/{id}
     * Updates team name or description. Requires team.edit.
     */
    @PatchMapping("/{id}")
    public ResponseEntity<ApiResponse<TeamDetailResponse>> updateTeam(
            @PathVariable UUID id,
            @RequestBody @Valid TeamUpdateRequest req,
            @CurrentUser User actor) {
        return ResponseEntity.ok(ApiResponse.of(teamService.updateTeam(id, req, actor)));
    }

    /**
     * PATCH /api/v1/teams/{id}/manager
     * Changes the team manager. Requires team.assign_manager.
     * Previous manager retains membership.
     */
    @PatchMapping("/{id}/manager")
    public ResponseEntity<ApiResponse<TeamDetailResponse>> changeManager(
            @PathVariable UUID id,
            @RequestBody @Valid TeamManagerChangeRequest req,
            @CurrentUser User actor) {
        return ResponseEntity.ok(ApiResponse.of(teamService.changeManager(id, req, actor)));
    }

    /**
     * PATCH /api/v1/teams/{id}/status
     * Activates or deactivates a team. Requires team.activate or team.deactivate.
     * Deactivation clears is_primary for all members.
     */
    @PatchMapping("/{id}/status")
    public ResponseEntity<ApiResponse<TeamDetailResponse>> setTeamStatus(
            @PathVariable UUID id,
            @RequestBody @Valid TeamStatusRequest req,
            @CurrentUser User actor) {
        return ResponseEntity.ok(ApiResponse.of(teamService.setTeamActive(id, req, actor)));
    }

    /**
     * DELETE /api/v1/teams/{id}
     * Permanently deletes a team and removes all memberships and record connections.
     * Admin and Super Admin only.
     */
    @DeleteMapping("/{id}")
    public ResponseEntity<ApiResponse<Void>> deleteTeam(
            @PathVariable UUID id,
            @CurrentUser User actor) {
        teamService.deleteTeam(id, actor);
        return ResponseEntity.ok(ApiResponse.of(null));
    }

    // ─── Members ─────────────────────────────────────────────────────────────

    /**
     * GET /api/v1/teams/{id}/members
     * Returns the team member list. Requires team.view_members and visibility.
     */
    @GetMapping("/{id}/members")
    public ResponseEntity<ApiResponse<List<TeamMemberResponse>>> getTeamMembers(
            @PathVariable UUID id,
            @CurrentUser User actor) {
        return ResponseEntity.ok(ApiResponse.of(teamService.getTeamMembers(id, actor)));
    }

    /**
     * POST /api/v1/teams/{id}/members
     * Adds a user to the team. Requires team.manage_members.
     * SALES_MANAGER: scoped to their own managed teams.
     */
    @PostMapping("/{id}/members")
    public ResponseEntity<ApiResponse<TeamMemberResponse>> addMember(
            @PathVariable UUID id,
            @RequestBody @Valid AddTeamMemberRequest req,
            @CurrentUser User actor) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.of(teamService.addMember(id, req, actor)));
    }

    /**
     * DELETE /api/v1/teams/{id}/members/{userId}
     * Removes a user from the team. Requires team.manage_members.
     * Cannot remove the current team manager — reassign manager first.
     */
    @DeleteMapping("/{id}/members/{userId}")
    public ResponseEntity<ApiResponse<Void>> removeMember(
            @PathVariable UUID id,
            @PathVariable UUID userId,
            @CurrentUser User actor) {
        teamService.removeMember(id, userId, actor);
        return ResponseEntity.ok(ApiResponse.of(null));
    }

    // ─── Active team picker (for dropdowns) ──────────────────────────────────

    /**
     * GET /api/v1/teams/summaries
     * Returns all active teams as lightweight summaries for frontend pickers.
     * Accessible to any authenticated user with team.view permission.
     */
    @GetMapping("/summaries")
    public ResponseEntity<ApiResponse<List<TeamSummaryResponse>>> getActiveTeamSummaries(
            @CurrentUser User actor) {
        // Role-scoped: ADMIN=all, SALES_MANAGER=their teams, SALES_REP/VIEWER=empty
        return ResponseEntity.ok(ApiResponse.of(teamService.getActiveTeamSummaries(actor)));
    }

    /**
     * GET /api/v1/teams/eligible-managers
     * Returns all active users who hold the SALES_MANAGER role.
     */
    @GetMapping("/eligible-managers")
    public ResponseEntity<ApiResponse<List<TeamDetailResponse.ManagerInfo>>> getEligibleManagers() {
        return ResponseEntity.ok(ApiResponse.of(teamService.getEligibleManagers()));
    }

    /**
     * GET /api/v1/teams/{id}/records?type=COMPANY|CONTACT|DEAL
     * Returns records assigned to the team. Scoped by role.
     */
    @GetMapping("/{id}/records")
    public ResponseEntity<ApiResponse<Object>> getTeamRecords(
            @PathVariable UUID id,
            @RequestParam(defaultValue = "COMPANY") String type,
            @CurrentUser User actor) {
        return ResponseEntity.ok(ApiResponse.of(teamService.getRecordsAssignedToTeam(id, type, actor)));
    }
}

package com.econz.crm.user;

import com.econz.crm.auth.CurrentUser;
import com.econz.crm.common.response.ApiResponse;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.team.Team;
import com.econz.crm.team.TeamMember;
import com.econz.crm.team.TeamMemberRepository;
import com.econz.crm.team.TeamService;
import com.econz.crm.team.dto.SetPrimaryTeamRequest;
import com.econz.crm.user.dto.UpdateUserProfileRequest;
import com.econz.crm.user.dto.UserProfileResponse;
import com.econz.crm.user.dto.UserTeamMembershipDto;
import com.econz.crm.user.dto.UserVisibilityConfigResponse;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Set;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/users")
@RequiredArgsConstructor
public class UserController {

    private final UserRepository userRepository;
    private final RbacService rbacService;
    private final TeamService teamService;
    private final TeamMemberRepository teamMemberRepository;
    private final UserVisibilityService userVisibilityService;
    private final com.econz.crm.audit.AuditLogService auditLogService;

    /**
     * GET /api/v1/users/me — returns the authenticated user's profile, role and permissions.
     * Used by the frontend RbacService to bootstrap role-aware UI.
     */
    @GetMapping("/me")
    public ApiResponse<CurrentUserResponse> getMe(@CurrentUser User currentUser) {
        String roleName = currentUser.getRole() != null ? currentUser.getRole().getName() : "NO_ROLE";
        Set<String> permissions = rbacService.getEffectivePermissions(currentUser);

        return ApiResponse.of(new CurrentUserResponse(
                currentUser.getId().toString(),
                currentUser.getDisplayName(),
                currentUser.getEmail(),
                currentUser.getProfilePicture(),
                currentUser.getPhone(),
                currentUser.getJobRole(),
                currentUser.getLocation(),
                roleName,
                permissions,
                currentUser.isActive()
        ));
    }

    /**
     * GET /api/v1/users/me/profile — returns rich profile details including teams,
     * visibility configuration, effective permissions, and timestamps.
     */
    @GetMapping("/me/profile")
    @Transactional(readOnly = true)
    public ApiResponse<UserProfileResponse> getMyProfile(@CurrentUser User currentUser) {
        return ApiResponse.of(buildUserProfile(currentUser));
    }

    /**
     * PATCH /api/v1/users/me/profile — updates the authenticated user's profile information (name, avatar, phone, jobRole, location).
     */
    @PatchMapping("/me/profile")
    @Transactional
    public ApiResponse<UserProfileResponse> updateMyProfile(
            @Valid @RequestBody UpdateUserProfileRequest req,
            @CurrentUser User currentUser) {
        currentUser.setName(req.name().trim());
        if (req.profilePicture() != null) {
            currentUser.setProfilePicture(req.profilePicture().trim().isEmpty() ? null : req.profilePicture().trim());
        }
        if (req.phone() != null) {
            currentUser.setPhone(req.phone().trim().isEmpty() ? null : req.phone().trim());
        }
        if (req.jobRole() != null) {
            currentUser.setJobRole(req.jobRole().trim().isEmpty() ? null : req.jobRole().trim());
        }
        if (req.location() != null) {
            currentUser.setLocation(req.location().trim().isEmpty() ? null : req.location().trim());
        }
        User saved = userRepository.save(currentUser);
        auditLogService.log(saved, "PROFILE_UPDATED", "USER", saved.getId(),
                "Profile updated by " + saved.getEmail(), null, null, null);
        return ApiResponse.of(buildUserProfile(saved));
    }

    private UserProfileResponse buildUserProfile(User user) {
        String roleName = user.getRole() != null ? user.getRole().getName() : "NO_ROLE";
        Set<String> permissions = rbacService.getEffectivePermissions(user);
        UserVisibilityConfigResponse visibility = userVisibilityService.getVisibilityConfig(user.getId(), user);

        List<TeamMember> memberships = teamMemberRepository.findByUserId(user.getId());
        List<UserTeamMembershipDto> teamDtos = memberships.stream()
                .map(tm -> {
                    Team team = tm.getTeam();
                    boolean isManager = team.getManager() != null && team.getManager().getId().equals(user.getId());
                    String managerName = team.getManager() != null ? team.getManager().getDisplayName() : "None";
                    return new UserTeamMembershipDto(
                            team.getId(),
                            team.getName(),
                            team.getDescription(),
                            tm.isPrimary(),
                            isManager,
                            managerName,
                            team.isActive(),
                            tm.getJoinedAt()
                    );
                })
                .toList();

        return new UserProfileResponse(
                user.getId(),
                user.getName(),
                user.getEmail(),
                user.getProfilePicture(),
                user.getPhone(),
                user.getJobRole(),
                user.getLocation(),
                roleName,
                user.isActive(),
                user.getCreatedAt(),
                user.getUpdatedAt(),
                teamDtos,
                visibility,
                permissions
        );
    }

    /**
     * GET /api/v1/users — returns CRM users (name + id + email + active status) for dropdowns/pickers.
     * Supports ?activeOnly=true
     */
    @GetMapping
    public ApiResponse<List<UserDto>> getAllUsers(
            @RequestParam(required = false) Boolean activeOnly,
            @CurrentUser User currentUser) {
        rbacService.requirePermission(currentUser, "company.view");
        List<User> list = Boolean.TRUE.equals(activeOnly)
                ? userRepository.findByIsActiveTrueOrderByNameAsc()
                : userRepository.findAll();
        List<UserDto> users = list.stream()
                .map(u -> new UserDto(u.getId().toString(), u.getDisplayName(), u.getEmail(), u.isActive(), u.getRole() != null ? u.getRole().getName() : null))
                .toList();
        return ApiResponse.of(users);
    }

    /** GET /api/v1/users/campaign-senders — the active users who may own a campaign or send its emails: admins and Marketing. */
    @GetMapping("/campaign-senders")
    public ApiResponse<List<UserDto>> getCampaignSenders(@CurrentUser User currentUser) {
        rbacService.requirePermission(currentUser, "campaign.view");
        List<UserDto> users = userRepository.findByIsActiveTrueOrderByNameAsc().stream()
                .filter(rbacService::canRunCampaigns)
                .map(u -> new UserDto(u.getId().toString(), u.getDisplayName(), u.getEmail(), u.isActive(), u.getRole() != null ? u.getRole().getName() : null))
                .toList();
        return ApiResponse.of(users);
    }

    /** GET /api/v1/users/contract-owners — the active users who may own a contract: admins and people who can work on contracts, never Marketing. */
    @GetMapping("/contract-owners")
    public ApiResponse<List<UserDto>> getContractOwners(@CurrentUser User currentUser) {
        rbacService.requirePermission(currentUser, "contract.view");
        List<UserDto> users = userRepository.findByIsActiveTrueOrderByNameAsc().stream()
                .filter(rbacService::canOwnContracts)
                .map(u -> new UserDto(u.getId().toString(), u.getDisplayName(), u.getEmail(), u.isActive(), u.getRole() != null ? u.getRole().getName() : null))
                .toList();
        return ApiResponse.of(users);
    }

    /**
     * GET /api/v1/users/assignable — returns users eligible for record ownership assignment,
     * scoped by the current user's role:
     * SUPER_ADMIN / ADMIN: all active users.
     * SALES_MANAGER: active members of teams they manage.
     * SALES_REPRESENTATIVE: only themselves.
     * VIEWER: only themselves.
     */
    @GetMapping("/assignable")
    public ApiResponse<List<UserDto>> getAssignableUsers(@CurrentUser User currentUser) {
        rbacService.requirePermission(currentUser, "company.view");
        // Marketing users do not own companies, contacts or deals, so they are not offered as owners.
        List<UserDto> users = userRepository.findByIsActiveTrueOrderByNameAsc().stream()
                .filter(u -> !rbacService.isMarketing(u))
                .map(u -> new UserDto(u.getId().toString(), u.getDisplayName(), u.getEmail(), u.isActive(), u.getRole() != null ? u.getRole().getName() : null))
                .toList();
        return ApiResponse.of(users);
    }

    /**
     * PATCH /api/v1/users/{userId}/primary-team
     * Sets or clears a user's primary team.
     * Self-management: any active authenticated user (no special permission needed).
     * Managing another user: requires team.manage_primary_team (enforced in TeamService).
     */
    @PatchMapping("/{userId}/primary-team")
    public ApiResponse<Void> setPrimaryTeam(
            @PathVariable UUID userId,
            @RequestBody SetPrimaryTeamRequest req,
            @CurrentUser User currentUser) {
        teamService.setPrimaryTeam(userId, req, currentUser);
        return ApiResponse.of(null);
    }

    public record UserDto(String id, String name, String email, boolean isActive, String roleName) {
        public UserDto(String id, String name, String email) {
            this(id, name, email, true, null);
        }
    }

    public record CurrentUserResponse(
        String id,
        String name,
        String email,
        String profilePicture,
        String phone,
        String jobRole,
        String location,
        String role,
        Set<String> permissions,
        boolean isActive
    ) {}
}

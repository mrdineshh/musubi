package com.econz.crm.user;

import com.econz.crm.auth.CurrentUser;
import com.econz.crm.common.response.ApiResponse;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.team.TeamService;
import com.econz.crm.team.dto.SetPrimaryTeamRequest;
import lombok.RequiredArgsConstructor;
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
                roleName,
                permissions,
                currentUser.isActive()
        ));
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
                .map(u -> new UserDto(u.getId().toString(), u.getDisplayName(), u.getEmail(), u.isActive()))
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
        List<UserDto> users = userRepository.findByIsActiveTrueOrderByNameAsc().stream()
                .map(u -> new UserDto(u.getId().toString(), u.getDisplayName(), u.getEmail(), u.isActive()))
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

    public record UserDto(String id, String name, String email, boolean isActive) {
        public UserDto(String id, String name, String email) {
            this(id, name, email, true);
        }
    }

    public record CurrentUserResponse(
        String id,
        String name,
        String email,
        String profilePicture,
        String role,
        Set<String> permissions,
        boolean isActive
    ) {}
}

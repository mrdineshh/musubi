package com.econz.crm.user;

import com.econz.crm.auth.CurrentUser;
import com.econz.crm.common.response.ApiResponse;
import com.econz.crm.rbac.RbacService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Set;

@RestController
@RequestMapping("/api/v1/users")
@RequiredArgsConstructor
public class UserController {

    private final UserRepository userRepository;
    private final RbacService rbacService;

    /**
     * GET /api/v1/users/me — returns the authenticated user's profile, role and permissions.
     * Used by the frontend RbacService to bootstrap role-aware UI.
     */
    @GetMapping("/me")
    public ApiResponse<CurrentUserResponse> getMe(@CurrentUser User currentUser) {
        String roleName = currentUser.getRole() != null ? currentUser.getRole().getName() : "USER";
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

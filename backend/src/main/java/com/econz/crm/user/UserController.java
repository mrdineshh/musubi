package com.econz.crm.user;

import com.econz.crm.auth.CurrentUser;
import com.econz.crm.common.response.ApiResponse;
import com.econz.crm.rbac.RbacService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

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
        Set<String> permissions = new java.util.HashSet<>();
        if (currentUser.getRole() != null) {
            permissions.addAll(currentUser.getRole().getPermissionNames());
        }
        if ("ADMIN".equals(roleName)) {
            permissions.addAll(Set.of("company.view","company.create","company.edit","company.delete",
                    "contact.view","contact.create","contact.edit","contact.delete",
                    "deal.view","deal.create","deal.edit","deal.delete",
                    "activity.view","activity.create","activity.edit","activity.delete",
                    "activity.email.send","email.thread.view","email.thread.reply",
                    "report.view","report.export","dashboard.view","admin.manage"));
        } else if ("USER".equals(roleName) || currentUser.getRole() == null) {
            permissions.addAll(Set.of("company.view","company.create","company.edit","company.delete",
                    "contact.view","contact.create","contact.edit","contact.delete",
                    "deal.view","deal.create","deal.edit","deal.delete",
                    "activity.view","activity.create","activity.edit","activity.delete",
                    "activity.email.send","email.thread.view","email.thread.reply",
                    "report.view","report.export","dashboard.view"));
        } else if ("VIEWER".equals(roleName)) {
            permissions.addAll(Set.of("company.view", "contact.view", "deal.view",
                    "activity.view", "email.thread.view", "report.view", "dashboard.view"));
        }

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
     * GET /api/v1/users — returns all CRM users (name + id) for dropdowns.
     * Requires company.view permission — effectively any USER or ADMIN.
     */
    @GetMapping
    public ApiResponse<List<UserDto>> getAllUsers(@CurrentUser User currentUser) {
        rbacService.requirePermission(currentUser, "company.view");
        List<UserDto> users = userRepository.findAll().stream()
            .map(u -> new UserDto(u.getId().toString(), u.getDisplayName(), u.getEmail()))
            .toList();
        return ApiResponse.of(users);
    }

    public record UserDto(String id, String name, String email) {}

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

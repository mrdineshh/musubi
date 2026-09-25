package com.econz.crm.user;

import com.econz.crm.auth.CurrentUser;
import com.econz.crm.common.response.ApiResponse;
import com.econz.crm.user.dto.UpdateVisibilityRequest;
import com.econz.crm.user.dto.UserVisibilityConfigResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

/**
 * REST endpoints for managing per-user visibility configuration.
 *
 * GET  /api/v1/users/{userId}/visibility  — anyone can read their own; Admin reads any
 * PUT  /api/v1/users/{userId}/visibility  — Admin / Super Admin only;
 *                                          cannot update Admin/Super Admin targets (returns 403)
 */
@RestController
@RequestMapping("/api/v1/users/{userId}/visibility")
@RequiredArgsConstructor
public class UserVisibilityController {

    private final UserVisibilityService userVisibilityService;

    @GetMapping
    public ApiResponse<UserVisibilityConfigResponse> getVisibilityConfig(
            @PathVariable UUID userId,
            @CurrentUser User actor) {

        UserVisibilityConfigResponse response = userVisibilityService.getVisibilityConfig(userId, actor);
        return ApiResponse.of(response);
    }

    @PutMapping
    public ApiResponse<UserVisibilityConfigResponse> updateVisibilityConfig(
            @PathVariable UUID userId,
            @RequestBody UpdateVisibilityRequest request,
            @CurrentUser User actor) {

        UserVisibilityConfigResponse response =
                userVisibilityService.updateVisibilityConfig(userId, request, actor);
        return ApiResponse.of(response);
    }
}

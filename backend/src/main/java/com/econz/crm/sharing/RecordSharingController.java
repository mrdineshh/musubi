package com.econz.crm.sharing;

import com.econz.crm.auth.CurrentUser;
import com.econz.crm.common.response.ApiResponse;
import com.econz.crm.sharing.dto.*;
import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

/**
 * REST endpoints for record-level sharing configuration.
 *
 * Base path: /api/v1/{objectType}/{recordId}/sharing
 *   objectType = company | contact | deal  (case-insensitive, normalised to uppercase in service)
 *
 * Team access endpoints:
 *   POST   /sharing/teams               → add/update team access (Admin / Sales Manager scoped)
 *   PATCH  /sharing/teams/{teamId}      → update team flags only
 *   DELETE /sharing/teams/{teamId}      → remove team
 *
 * User share endpoints:
 *   POST   /sharing/users               → add/update user share (Admin / Primary Owner only)
 *   PATCH  /sharing/users/{userId}      → update user flags/title
 *   DELETE /sharing/users/{userId}      → remove user share
 *
 * Read:
 *   GET    /sharing                     → get all teams + users for this record
 */
@RestController
@RequestMapping("/api/v1/{objectType}/{recordId}/sharing")
@RequiredArgsConstructor
public class RecordSharingController {

    private final RecordSharingService sharingService;

    // ─── Read ─────────────────────────────────────────────────────────────────

    @GetMapping
    public ApiResponse<SharingInfoResponse> getSharingInfo(
            @PathVariable String objectType,
            @PathVariable UUID recordId,
            @CurrentUser User actor) {

        return ApiResponse.of(sharingService.getSharingInfo(objectType, recordId, actor));
    }

    // ─── Team Access ──────────────────────────────────────────────────────────

    @PostMapping("/teams")
    @ResponseStatus(HttpStatus.CREATED)
    public ApiResponse<TeamAccessSummary> addOrUpdateTeamAccess(
            @PathVariable String objectType,
            @PathVariable UUID recordId,
            @RequestBody AddTeamAccessRequest request,
            @CurrentUser User actor) {

        return ApiResponse.of(
                sharingService.addOrUpdateTeamAccess(objectType, recordId, request, actor));
    }

    @PatchMapping("/teams/{teamId}")
    public ApiResponse<TeamAccessSummary> updateTeamAccess(
            @PathVariable String objectType,
            @PathVariable UUID recordId,
            @PathVariable UUID teamId,
            @RequestBody UpdateTeamAccessRequest request,
            @CurrentUser User actor) {

        return ApiResponse.of(
                sharingService.updateTeamAccess(objectType, recordId, teamId, request, actor));
    }

    @DeleteMapping("/teams/{teamId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void removeTeamAccess(
            @PathVariable String objectType,
            @PathVariable UUID recordId,
            @PathVariable UUID teamId,
            @CurrentUser User actor) {

        sharingService.removeTeamAccess(objectType, recordId, teamId, actor);
    }

    // ─── Individual User Shares ────────────────────────────────────────────────

    @PostMapping("/users")
    @ResponseStatus(HttpStatus.CREATED)
    public ApiResponse<UserShareSummary> addOrUpdateUserShare(
            @PathVariable String objectType,
            @PathVariable UUID recordId,
            @RequestBody AddUserShareRequest request,
            @CurrentUser User actor) {

        return ApiResponse.of(
                sharingService.addOrUpdateUserShare(objectType, recordId, request, actor));
    }

    @PatchMapping("/users/{userId}")
    public ApiResponse<UserShareSummary> updateUserShare(
            @PathVariable String objectType,
            @PathVariable UUID recordId,
            @PathVariable UUID userId,
            @RequestBody UpdateUserShareRequest request,
            @CurrentUser User actor) {

        return ApiResponse.of(
                sharingService.updateUserShare(objectType, recordId, userId, request, actor));
    }

    @DeleteMapping("/users/{userId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void removeUserShare(
            @PathVariable String objectType,
            @PathVariable UUID recordId,
            @PathVariable UUID userId,
            @CurrentUser User actor) {

        sharingService.removeUserShare(objectType, recordId, userId, actor);
    }
}

package com.econz.crm.view;

import com.econz.crm.auth.CurrentUser;
import com.econz.crm.common.response.ApiResponse;
import com.econz.crm.user.User;
import com.econz.crm.view.dto.*;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

/**
 * REST endpoints for Saved Views.
 *
 * Base path: /api/v1/views
 *
 * GET    /api/v1/views?objectType=COMPANY             list views accessible to user
 * GET    /api/v1/views/{id}                           get view definition
 * POST   /api/v1/views                                create view
 * PUT    /api/v1/views/{id}                           update view
 * DELETE /api/v1/views/{id}                           delete view
 * POST   /api/v1/views/{id}/clone                     clone view
 * POST   /api/v1/views/{id}/default?objectType=...    set as user default
 * PUT    /api/v1/views/{id}/sharing                   manage sharing
 *
 * GET    /api/v1/views/preferences?objectType=...     get user's pinned tabs+defaults
 * PUT    /api/v1/views/{id}/preferences?objectType=... update pinned/order for a view
 */
@RestController
@RequestMapping("/api/v1/views")
@RequiredArgsConstructor
public class SavedViewController {

    private final SavedViewService viewService;

    // ─── List ─────────────────────────────────────────────────────────────────

    @GetMapping
    public ApiResponse<List<SavedViewResponse>> list(
            @RequestParam String objectType,
            @CurrentUser User actor) {
        return ApiResponse.of(viewService.list(objectType.toUpperCase(), actor));
    }

    // ─── Preferences ──────────────────────────────────────────────────────────

    @GetMapping("/preferences")
    public ApiResponse<List<SavedViewResponse>> getPreferences(
            @RequestParam String objectType,
            @CurrentUser User actor) {
        return ApiResponse.of(viewService.getPreferencesForUser(objectType.toUpperCase(), actor));
    }

    // ─── Get single ───────────────────────────────────────────────────────────

    @GetMapping("/{id}")
    public ApiResponse<SavedViewResponse> getById(
            @PathVariable UUID id,
            @CurrentUser User actor) {
        return ApiResponse.of(viewService.getById(id, actor));
    }

    // ─── Create ───────────────────────────────────────────────────────────────

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public ApiResponse<SavedViewResponse> create(
            @RequestBody @Valid SavedViewCreateRequest req,
            @CurrentUser User actor) {
        return ApiResponse.of(viewService.create(req, actor));
    }

    // ─── Update ───────────────────────────────────────────────────────────────

    @PutMapping("/{id}")
    public ApiResponse<SavedViewResponse> update(
            @PathVariable UUID id,
            @RequestBody @Valid SavedViewUpdateRequest req,
            @CurrentUser User actor) {
        return ApiResponse.of(viewService.update(id, req, actor));
    }

    // ─── Delete ───────────────────────────────────────────────────────────────

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable UUID id, @CurrentUser User actor) {
        viewService.delete(id, actor);
    }

    // ─── Clone ────────────────────────────────────────────────────────────────

    @PostMapping("/{id}/clone")
    @ResponseStatus(HttpStatus.CREATED)
    public ApiResponse<SavedViewResponse> clone(
            @PathVariable UUID id,
            @CurrentUser User actor) {
        return ApiResponse.of(viewService.clone(id, actor));
    }

    // ─── Set Default ──────────────────────────────────────────────────────────

    @PostMapping("/{id}/default")
    public ApiResponse<Void> setDefault(
            @PathVariable UUID id,
            @RequestParam String objectType,
            @CurrentUser User actor) {
        viewService.setDefault(id, objectType.toUpperCase(), actor);
        return ApiResponse.of(null);
    }

    // ─── Manage Sharing ───────────────────────────────────────────────────────

    @PutMapping("/{id}/sharing")
    public ApiResponse<SavedViewResponse> updateSharing(
            @PathVariable UUID id,
            @RequestParam String sharingLevel,
            @RequestBody(required = false) List<@Valid SavedViewShareRequest> shares,
            @CurrentUser User actor) {
        return ApiResponse.of(viewService.updateSharing(id, sharingLevel.toUpperCase(), shares, actor));
    }

    // ─── Preference update ────────────────────────────────────────────────────

    @PutMapping("/{id}/preferences")
    public ApiResponse<Void> updatePreference(
            @PathVariable UUID id,
            @RequestParam String objectType,
            @RequestParam(defaultValue = "true") boolean isPinned,
            @RequestParam(defaultValue = "0") int pinOrder,
            @CurrentUser User actor) {
        viewService.updatePreference(id, objectType.toUpperCase(), isPinned, pinOrder, actor);
        return ApiResponse.of(null);
    }
}

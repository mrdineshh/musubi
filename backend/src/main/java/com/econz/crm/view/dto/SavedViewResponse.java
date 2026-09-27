package com.econz.crm.view.dto;

import com.econz.crm.view.*;

import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

/**
 * Read-only DTO returned for a SavedView.
 * Includes filter groups, columns, shares, and preference data.
 */
public record SavedViewResponse(
    UUID id,
    String objectType,
    String name,
    boolean isSystem,
    String sharingLevel,
    String sortField,
    String sortDirection,
    List<FilterGroupResponse> filterGroups,
    List<String> columns,
    List<ShareResponse> shares,
    String createdByName,
    UUID createdById,
    LocalDateTime createdAt,
    LocalDateTime updatedAt,

    /** Populated when caller passes their preferences — may be null. */
    Boolean isDefault,
    Boolean isPinned,
    Integer pinOrder,

    /** Property keys that referenced deleted/inactive custom properties. */
    List<String> invalidFilters
) {

    // ── Nested response types ──────────────────────────────────────────────────

    public record FilterGroupResponse(
        UUID id,
        int groupOrder,
        List<ConditionResponse> conditions
    ) {}

    public record ConditionResponse(
        UUID id,
        String propertyKey,
        String operator,
        String value,
        int filterOrder
    ) {}

    public record ShareResponse(
        UUID id,
        String shareType,
        UUID userId,
        String userName,
        UUID teamId,
        String teamName
    ) {}

    // ── Factories ──────────────────────────────────────────────────────────────

    public static SavedViewResponse from(SavedView view) {
        return from(view, null, null);
    }

    public static SavedViewResponse from(
            SavedView view,
            UserViewPreference pref,
            List<String> invalidFilters) {

        List<FilterGroupResponse> groups = view.getFilterGroups() == null ? List.of() :
            view.getFilterGroups().stream().map(g -> new FilterGroupResponse(
                g.getId(),
                g.getGroupOrder(),
                g.getFilters() == null ? List.of() : g.getFilters().stream().map(f ->
                    new ConditionResponse(f.getId(), f.getPropertyKey(), f.getOperator(), f.getValue(), f.getFilterOrder())
                ).toList()
            )).toList();

        List<String> columns = view.getColumns() == null ? List.of() :
            view.getColumns().stream().map(SavedViewColumn::getPropertyKey).toList();

        List<ShareResponse> shares = view.getShares() == null ? List.of() :
            view.getShares().stream().map(s -> new ShareResponse(
                s.getId(),
                s.getShareType(),
                s.getUser() != null ? s.getUser().getId() : null,
                s.getUser() != null ? s.getUser().getName() : null,
                s.getTeam() != null ? s.getTeam().getId() : null,
                s.getTeam() != null ? s.getTeam().getName() : null
            )).toList();

        String creatorName = view.getCreatedBy() != null ? view.getCreatedBy().getName() : null;
        UUID creatorId = view.getCreatedBy() != null ? view.getCreatedBy().getId() : null;

        return new SavedViewResponse(
            view.getId(),
            view.getObjectType(),
            view.getName(),
            view.isSystem(),
            view.getSharingLevel(),
            view.getSortField(),
            view.getSortDirection(),
            groups,
            columns,
            shares,
            creatorName,
            creatorId,
            view.getCreatedAt(),
            view.getUpdatedAt(),
            pref != null ? pref.isDefault() : null,
            pref != null ? pref.isPinned() : null,
            pref != null ? pref.getPinOrder() : null,
            invalidFilters != null ? invalidFilters : List.of()
        );
    }
}

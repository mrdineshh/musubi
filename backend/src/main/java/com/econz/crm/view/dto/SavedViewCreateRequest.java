package com.econz.crm.view.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.List;

/**
 * Request body for creating a new SavedView.
 */
public record SavedViewCreateRequest(

    @NotNull
    String objectType,

    @NotBlank
    @Size(max = 255)
    String name,

    /** PRIVATE | EVERYONE | TEAM | CUSTOM. Defaults to PRIVATE. */
    String sharingLevel,

    /** Sorted list of property keys for columns. Empty = default columns. */
    List<String> columns,

    List<@Valid FilterGroupDto> filterGroups,

    String sortField,
    String sortDirection,

    /** User/team share targets (used when sharingLevel = TEAM or CUSTOM). */
    List<@Valid SavedViewShareRequest> shares
) {}

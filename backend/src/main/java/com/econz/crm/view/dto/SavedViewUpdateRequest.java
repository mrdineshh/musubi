package com.econz.crm.view.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Size;

import java.util.List;

/**
 * Request body for updating an existing SavedView.
 * All fields are optional — only non-null fields are applied.
 */
public record SavedViewUpdateRequest(

    @Size(max = 255)
    String name,

    /** PRIVATE | EVERYONE | TEAM | CUSTOM */
    String sharingLevel,

    List<String> columns,

    List<@Valid FilterGroupDto> filterGroups,

    String sortField,
    String sortDirection,

    List<@Valid SavedViewShareRequest> shares
) {}

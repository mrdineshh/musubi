package com.econz.crm.view.dto;

import jakarta.validation.constraints.NotBlank;

import java.util.UUID;

/**
 * One share row in a view sharing request.
 * shareType must be "USER" or "TEAM".
 * Exactly one of userId / teamId must be non-null.
 */
public record SavedViewShareRequest(
    @NotBlank String shareType,
    UUID userId,
    UUID teamId
) {}

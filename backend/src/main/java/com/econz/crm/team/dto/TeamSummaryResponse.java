package com.econz.crm.team.dto;

import java.util.UUID;

/** Lightweight team reference included in record responses and user profiles. */
public record TeamSummaryResponse(UUID id, String name, boolean isActive) {}

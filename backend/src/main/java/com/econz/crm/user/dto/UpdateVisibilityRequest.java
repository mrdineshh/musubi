package com.econz.crm.user.dto;

public record UpdateVisibilityRequest(
        boolean canSeeCreated,
        boolean canSeeOwned,
        boolean canSeeShared,
        boolean canSeeTeam,
        boolean canSeeAll
) {}

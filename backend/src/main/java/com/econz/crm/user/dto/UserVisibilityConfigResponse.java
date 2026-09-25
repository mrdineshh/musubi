package com.econz.crm.user.dto;

import java.time.LocalDateTime;
import java.util.UUID;

public record UserVisibilityConfigResponse(
        UUID userId,
        boolean canSeeCreated,
        boolean canSeeOwned,
        boolean canSeeShared,
        boolean canSeeTeam,
        boolean canSeeAll,
        boolean isAdminLocked,   // true when user is ADMIN or SUPER_ADMIN — UI shows read-only
        LocalDateTime updatedAt
) {}

package com.econz.crm.sharing.dto;

import java.time.LocalDateTime;
import java.util.UUID;

public record UserShareSummary(
        UUID userId,
        String userName,
        String userEmail,
        String shareTitle,
        boolean canView,
        boolean canEdit,
        boolean canActivity,
        String grantedByName,
        LocalDateTime createdAt
) {}

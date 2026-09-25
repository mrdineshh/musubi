package com.econz.crm.sharing.dto;

import java.time.LocalDateTime;
import java.util.UUID;

public record TeamAccessSummary(
        UUID teamId,
        String teamName,
        boolean isActive,
        boolean canView,
        boolean canEdit,
        boolean canActivity,
        String grantedByName,
        LocalDateTime createdAt
) {}

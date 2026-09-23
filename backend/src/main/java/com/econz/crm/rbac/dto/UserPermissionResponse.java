package com.econz.crm.rbac.dto;

import java.time.LocalDateTime;
import java.util.UUID;

public record UserPermissionResponse(
        UUID id,
        UUID userId,
        UUID permissionId,
        String permissionName,
        String module,
        String description,
        boolean granted,
        LocalDateTime createdAt,
        LocalDateTime updatedAt
) {}

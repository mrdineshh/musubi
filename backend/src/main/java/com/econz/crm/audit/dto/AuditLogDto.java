package com.econz.crm.audit.dto;

import java.time.LocalDateTime;
import java.util.UUID;

public record AuditLogDto(
        UUID id,
        UUID actorId,
        String actorName,
        String actorEmail,
        String action,
        String objectType,
        UUID recordId,
        String description,
        String beforeData,
        String afterData,
        String metadata,
        String ipAddress,
        String userAgent,
        LocalDateTime createdAt
) {}

package com.econz.crm.audit.dto;

import java.time.Instant;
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
        /** Always an absolute UTC instant (serialised with a trailing Z) so clients can show it in any zone, e.g. IST. */
        Instant createdAt
) {}

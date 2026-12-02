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
        Instant createdAt,
        /** The pill: Added, Changed, Removed, Opened, Action, Refused, Failed, System or Assistant. */
        String kind,
        /** Its colour: added, changed, removed, opened or system. */
        String tone,
        /** Which "what" filter group the entry belongs to: CHANGES, OPENED, ACCESS, REQUESTS or SYSTEM. */
        String group,
        /** One sentence about what happened, without the person's name (the entry as a person would tell it). */
        String summary,
        /** What it was done to: the type ("Campaign") and name, when the entry is about a record that exists. */
        String targetType,
        String targetName,
        /** Where that record is in the application, or null. */
        String targetRoute
) {}

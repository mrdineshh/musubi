package com.econz.crm.property.dto;

import com.econz.crm.property.DataType;
import com.econz.crm.property.EntityType;

import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

public record CustomPropertyResponse(
        UUID id,
        EntityType entityType,
        String label,
        String internalName,        // read-only in the UI — immutable after creation
        DataType dataType,
        List<String> enumOptions,   // non-null only for ENUM type
        boolean isActive,
        int displayOrder,
        String description,
        LocalDateTime createdAt,
        LocalDateTime updatedAt
) {}

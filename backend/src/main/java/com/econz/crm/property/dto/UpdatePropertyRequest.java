package com.econz.crm.property.dto;

import jakarta.validation.constraints.Size;

import java.util.List;

/**
 * All fields are optional (null = no change).
 * Note: internal_name and data_type are NEVER updatable.
 */
public record UpdatePropertyRequest(
        @Size(max = 255) String label,
        List<String> enumOptions,
        Boolean isActive,
        @Size(max = 2000) String description,
        Integer displayOrder
) {}

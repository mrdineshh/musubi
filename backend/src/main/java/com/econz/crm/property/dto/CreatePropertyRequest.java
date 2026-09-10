package com.econz.crm.property.dto;

import com.econz.crm.property.DataType;
import com.econz.crm.property.EntityType;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.List;

public record CreatePropertyRequest(
        @NotNull EntityType entityType,
        @NotBlank @Size(max = 255) String label,
        @NotNull DataType dataType,
        List<String> enumOptions,          // required when dataType == ENUM
        @Size(max = 2000) String description,
        int displayOrder
) {}

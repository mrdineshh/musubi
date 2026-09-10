package com.econz.crm.property.dto;

import com.econz.crm.property.DataType;

import java.util.UUID;

/**
 * A single custom property with its current value for a specific entity record.
 * The frontend uses dataType to decide which form control to render.
 * The value is typed (String / Number / Boolean / etc.) based on dataType.
 */
public record CustomPropertyValueResponse(
        UUID propertyId,
        String internalName,
        String label,
        DataType dataType,
        java.util.List<String> enumOptions,
        int displayOrder,
        String description,
        Object value               // typed: null if no value has been set yet
) {}

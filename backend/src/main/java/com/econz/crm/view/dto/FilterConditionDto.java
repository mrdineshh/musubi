package com.econz.crm.view.dto;


/**
 * DTO for one filter condition.
 *
 * propertyKey: standard field name OR "__cp_<internalName>" OR system sentinel.
 * operator:    see SavedViewFilter javadoc.
 * value:       JSON-encoded string (null for is_known / is_unknown).
 */
public record FilterConditionDto(
    String propertyKey,
    String operator,
    String value
) {}

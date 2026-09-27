package com.econz.crm.view.dto;

import java.util.List;

/**
 * DTO for one AND-group of filter conditions.
 * Multiple groups are ORed together.
 */
public record FilterGroupDto(
    List<FilterConditionDto> conditions
) {}

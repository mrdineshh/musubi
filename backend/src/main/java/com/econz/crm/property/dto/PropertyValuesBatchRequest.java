package com.econz.crm.property.dto;

import com.econz.crm.property.EntityType;

import java.util.List;
import java.util.UUID;

/** The records whose custom property values a list page wants in one call. */
public record PropertyValuesBatchRequest(EntityType entityType, List<UUID> ids) {}

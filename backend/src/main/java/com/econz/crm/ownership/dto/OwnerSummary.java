package com.econz.crm.ownership.dto;

import java.util.UUID;

/** Compact owner representation embedded in Company, Contact, and Deal responses. */
public record OwnerSummary(UUID id, String name, String email) {}

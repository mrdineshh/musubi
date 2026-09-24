package com.econz.crm.deal.dto;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Size;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/**
 * PATCH DTO — all fields optional.
 * If contactIds is supplied, it REPLACES the current contact associations (must have ≥ 1).
 * If companyId is changed alongside new contactIds, both are validated together.
 */
@Data
public class DealUpdateRequest {

    private String dealName;
    private UUID companyId;

    @Size(min = 1, message = "At least one contact is required when updating contacts.")
    private List<UUID> contactIds;

    @DecimalMin(value = "0.0", inclusive = true, message = "Amount cannot be negative.")
    private BigDecimal amount;

    private String pipeline;
    private String dealStage;
    private LocalDate closeDate;
    private UUID dealOwnerId;
    private String dealType;

    @DecimalMin(value = "0.0", inclusive = true, message = "Top line cannot be negative.")
    private BigDecimal topLine;

    @DecimalMin(value = "0.0", inclusive = true, message = "Bottom line cannot be negative.")
    private BigDecimal bottomLine;

    private String currency;
    private String description;

    private UUID assignedTeamId;
    private Boolean unassignTeam;
}

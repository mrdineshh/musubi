package com.econz.crm.deal.dto;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

@Data
public class DealCreateRequest {

    @NotBlank(message = "Deal name is required.")
    private String dealName;

    @NotNull(message = "Company ID is required.")
    private UUID companyId;

    @NotEmpty(message = "At least one contact is required.")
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
}

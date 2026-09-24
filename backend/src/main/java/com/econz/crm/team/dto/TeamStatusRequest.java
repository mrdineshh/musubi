package com.econz.crm.team.dto;

import jakarta.validation.constraints.NotNull;

/** Request body for activating or deactivating a team. */
public record TeamStatusRequest(

        @NotNull(message = "isActive value is required")
        Boolean isActive
) {}

package com.econz.crm.team.dto;

import jakarta.validation.constraints.NotNull;

import java.util.UUID;

/** Request body for changing the manager of an existing team. */
public record TeamManagerChangeRequest(

        @NotNull(message = "New manager user ID is required")
        UUID managerUserId
) {}

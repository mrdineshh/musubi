package com.econz.crm.team.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.UUID;

/** Request body for creating a new team. */
public record TeamCreateRequest(

        @NotBlank(message = "Team name is required")
        @Size(max = 150, message = "Team name must not exceed 150 characters")
        String name,

        String description,

        @NotNull(message = "Manager user ID is required")
        UUID managerUserId
) {}

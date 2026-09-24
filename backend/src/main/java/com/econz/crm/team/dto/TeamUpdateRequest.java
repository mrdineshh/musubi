package com.econz.crm.team.dto;

import jakarta.validation.constraints.Size;

/** Request body for updating team name or description. Manager changes use TeamManagerChangeRequest. */
public record TeamUpdateRequest(

        @Size(max = 150, message = "Team name must not exceed 150 characters")
        String name,

        String description
) {}

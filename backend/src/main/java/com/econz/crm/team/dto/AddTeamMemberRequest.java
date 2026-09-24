package com.econz.crm.team.dto;

import jakarta.validation.constraints.NotNull;

import java.util.UUID;

/** Request body for adding a user to a team. */
public record AddTeamMemberRequest(

        @NotNull(message = "User ID is required")
        UUID userId
) {}

package com.econz.crm.team.dto;

import java.util.UUID;

/**
 * Request body for setting a user's primary team.
 * teamId may be null to clear the user's primary team.
 */
public record SetPrimaryTeamRequest(UUID teamId) {}

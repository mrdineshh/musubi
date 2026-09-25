package com.econz.crm.sharing.dto;

import java.util.UUID;

/**
 * Request body for adding or updating team access on a record.
 * canView is NOT accepted here — it is always forced to TRUE by the service.
 */
public record AddTeamAccessRequest(
        UUID teamId,
        boolean canEdit,
        boolean canActivity
) {}

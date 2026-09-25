package com.econz.crm.sharing.dto;

/**
 * Request body for updating existing team access flags on a record.
 * canView is NOT accepted here — it is always forced to TRUE by the service.
 */
public record UpdateTeamAccessRequest(
        boolean canEdit,
        boolean canActivity
) {}

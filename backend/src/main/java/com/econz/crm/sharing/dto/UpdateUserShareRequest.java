package com.econz.crm.sharing.dto;

/**
 * Request body for updating an existing user share's flags and title.
 * canView is NOT accepted here — it is always forced to TRUE by the service.
 */
public record UpdateUserShareRequest(
        String shareTitle,
        boolean canEdit,
        boolean canActivity
) {}

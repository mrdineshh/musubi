package com.econz.crm.sharing.dto;

import java.util.UUID;

/**
 * Request body for adding or updating an individual user share on a record.
 * canView is NOT accepted here — it is always forced to TRUE by the service.
 */
public record AddUserShareRequest(
        UUID userId,
        String shareTitle,
        boolean canEdit,
        boolean canActivity
) {}

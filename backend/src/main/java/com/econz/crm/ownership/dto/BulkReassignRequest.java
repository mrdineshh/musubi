package com.econz.crm.ownership.dto;

import java.util.List;
import java.util.UUID;

public record BulkReassignRequest(
        String objectType,
        List<UUID> recordIds,
        UUID currentOwnerId,
        UUID newOwnerId,
        String changeReason,
        boolean dryRun
) {}

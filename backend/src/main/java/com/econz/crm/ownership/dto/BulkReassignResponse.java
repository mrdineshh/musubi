package com.econz.crm.ownership.dto;

import java.util.List;

public record BulkReassignResponse(
        int matchedCount,
        int updatedCount,
        boolean dryRun,
        List<String> affectedRecordSummaries,
        List<String> errors
) {}

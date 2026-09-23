package com.econz.crm.ownership.dto;

import java.util.UUID;

public record OwnershipTransferRequest(
        UUID targetOwnerId,
        String changeReason
) {}

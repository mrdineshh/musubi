package com.econz.crm.ownership.dto;

import java.util.UUID;

public record OwnershipTransferRequest(
        UUID targetOwnerId,
        String changeReason,
        /** Who gets the companies, contacts and deals when they cannot go to targetOwnerId (e.g. a Marketing user); optional. */
        UUID recordsOwnerId
) {
    public OwnershipTransferRequest(UUID targetOwnerId, String changeReason) {
        this(targetOwnerId, changeReason, null);
    }
}

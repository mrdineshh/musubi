package com.econz.crm.ownership.dto;

import lombok.Data;

import java.util.UUID;

@Data
public class AssignOwnerRequest {
    /** Null to remove the owner. */
    private UUID ownerId;
    private String changeReason;
}

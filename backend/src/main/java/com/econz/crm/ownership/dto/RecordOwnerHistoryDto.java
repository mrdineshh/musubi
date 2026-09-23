package com.econz.crm.ownership.dto;

import com.econz.crm.ownership.RecordOwnerHistory;

import java.time.LocalDateTime;
import java.util.UUID;

public record RecordOwnerHistoryDto(
        UUID id,
        String objectType,
        UUID recordId,
        UUID previousOwnerId,
        String previousOwnerName,
        UUID newOwnerId,
        String newOwnerName,
        UUID changedById,
        String changedByName,
        String changeReason,
        LocalDateTime createdAt
) {
    public static RecordOwnerHistoryDto from(RecordOwnerHistory h) {
        return new RecordOwnerHistoryDto(
                h.getId(),
                h.getObjectType(),
                h.getRecordId(),
                h.getPreviousOwner() != null ? h.getPreviousOwner().getId() : null,
                h.getPreviousOwner() != null ? h.getPreviousOwner().getDisplayName() : null,
                h.getNewOwner() != null ? h.getNewOwner().getId() : null,
                h.getNewOwner() != null ? h.getNewOwner().getDisplayName() : null,
                h.getChangedBy().getId(),
                h.getChangedBy().getDisplayName(),
                h.getChangeReason(),
                h.getCreatedAt()
        );
    }
}

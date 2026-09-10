package com.econz.crm.association.dto;

import com.econz.crm.association.ObjectType;
import lombok.*;

import java.time.LocalDateTime;
import java.util.UUID;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class AssociationResponse {

    private UUID id;
    private ObjectType fromObjectType;
    private UUID fromRecordId;
    private ObjectType toObjectType;
    private UUID toRecordId;
    private String associationType;
    private LocalDateTime createdAt;
    
    // Optional display name/label for the target record
    private String targetDisplayName;
}

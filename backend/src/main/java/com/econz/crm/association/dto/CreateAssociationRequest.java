package com.econz.crm.association.dto;

import com.econz.crm.association.ObjectType;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import lombok.*;

import java.util.UUID;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class CreateAssociationRequest {

    @NotNull(message = "fromObjectType is required")
    private ObjectType fromObjectType;

    @NotNull(message = "fromRecordId is required")
    private UUID fromRecordId;

    @NotNull(message = "toObjectType is required")
    private ObjectType toObjectType;

    @NotNull(message = "toRecordId is required")
    private UUID toRecordId;

    @NotBlank(message = "associationType is required")
    private String associationType;
}

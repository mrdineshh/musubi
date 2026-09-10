package com.econz.crm.association.dto;

import com.econz.crm.association.ObjectType;
import jakarta.validation.constraints.NotNull;
import lombok.*;

import java.util.UUID;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class AssociationRef {

    @NotNull(message = "Object type is required")
    private ObjectType objectType;

    @NotNull(message = "Record ID is required")
    private UUID recordId;

    private String associationType;
}

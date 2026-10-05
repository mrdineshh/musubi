package com.econz.crm.user.signature.dto;

import jakarta.validation.constraints.Size;
import lombok.*;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class UserSignatureUpdateRequest {

    @Size(max = 100, message = "Signature name must not exceed 100 characters")
    private String name;

    private String htmlContent;

    private Boolean isDefault;
}

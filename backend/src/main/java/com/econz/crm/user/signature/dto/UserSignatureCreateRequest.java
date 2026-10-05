package com.econz.crm.user.signature.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.*;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class UserSignatureCreateRequest {

    @NotBlank(message = "Signature name is required")
    @Size(max = 100, message = "Signature name must not exceed 100 characters")
    private String name;

    @NotBlank(message = "HTML content is required")
    private String htmlContent;

    private Boolean isDefault;
}

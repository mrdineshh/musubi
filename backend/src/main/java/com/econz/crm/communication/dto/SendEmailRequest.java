package com.econz.crm.communication.dto;

import com.econz.crm.association.dto.AssociationRef;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import lombok.*;

import java.util.List;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class SendEmailRequest {

    /** Google OAuth2 access token with gmail.send scope, provided by the frontend. */
    @NotBlank(message = "googleAccessToken is required to send via Gmail")
    private String googleAccessToken;

    @NotBlank(message = "to address is required")
    private String to;

    private String cc;
    private String bcc;

    @NotBlank(message = "subject is required")
    private String subject;

    /** Plain-text or HTML body. */
    @NotBlank(message = "body is required")
    private String body;

    /**
     * CRM associations the resulting EMAIL activity should be linked to.
     * At least one is required.
     */
    @NotEmpty(message = "At least one CRM association is required")
    private List<AssociationRef> associations;
}

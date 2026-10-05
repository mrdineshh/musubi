package com.econz.crm.email.extension.dto;

import jakarta.validation.constraints.NotBlank;
import lombok.*;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class ExtensionAutoSyncRequest {
    @NotBlank(message = "senderEmail is required")
    private String senderEmail;
    @NotBlank(message = "gmailThreadId is required")
    private String gmailThreadId;
    private String gmailMessageId;
    private String subject;
    private String bodySnippet;
    private String bodyText;
    private String bodyHtml;
    private String toAddresses;
    private java.time.LocalDateTime sentAt;
}

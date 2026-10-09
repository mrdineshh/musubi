package com.econz.crm.email.extension.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.UUID;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class ExtensionCreateContactRequest {

    @NotBlank(message = "First name is required")
    private String firstName;

    @NotBlank(message = "Last name is required")
    private String lastName;

    @NotBlank(message = "Email is required")
    @Email(message = "Invalid email format")
    private String email;

    /** Existing CRM Company UUID — takes priority over companyName when provided. */
    private UUID companyId;

    /** Company name text — used only if companyId is null (creates a new company if not found). */
    private String companyName;

    /** Company domain text — used when creating a new company. */
    private String companyDomain;

    private String phone;

    private String jobTitle;

    /**
     * Optional Gmail thread ID. If provided, the thread will immediately be
     * stored in CRM and associated with this newly created contact.
     */
    private String gmailThreadId;

    private String triggerGmailMessageId;
    private String subject;
    private String bodySnippet;
    private String bodyText;
    private String bodyHtml;
    private String toAddresses;
    private java.time.LocalDateTime sentAt;
}

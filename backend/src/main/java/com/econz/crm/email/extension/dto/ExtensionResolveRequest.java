package com.econz.crm.email.extension.dto;

import jakarta.validation.constraints.NotBlank;
import lombok.*;

/**
 * Request body for POST /api/v1/email/extension/resolve
 *
 * The Chrome extension sends the sender's email address and the current
 * Gmail message/thread identifiers. The backend resolves the Contact,
 * owner, and CRM state, returning an {@link ExtensionResolveResponse}.
 *
 * Spec §14.1 / §9.3 (Contact Resolution Algorithm).
 */
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ExtensionResolveRequest {

    /**
     * Email address of the Gmail message sender (or primary recipient for
     * outgoing messages). Normalized to lowercase by the backend before lookup.
     */
    @NotBlank(message = "senderEmail is required")
    private String senderEmail;

    /**
     * Gmail's message ID for the currently open message.
     * Optional: used to check whether this message is already tracked in CRM.
     */
    private String gmailMessageId;

    /**
     * Gmail's thread ID for the currently open conversation.
     * Optional: used to check whether the thread is already tracked in CRM.
     */
    private String gmailThreadId;

    /**
     * Optional list of all participant emails (sender, to, cc) in the open thread.
     */
    private java.util.List<String> participantEmails;
}

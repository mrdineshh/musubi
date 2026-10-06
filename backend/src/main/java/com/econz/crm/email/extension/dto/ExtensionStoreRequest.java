package com.econz.crm.email.extension.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import lombok.*;

import java.util.UUID;

/**
 * Request body for POST /api/v1/email/extension/store
 *
 * Sent when the user clicks "Store in CRM" on a Gmail thread
 * that is not yet tracked. The backend imports the complete Gmail
 * thread and links it to the resolved Contact (spec §5.4 / §3.2).
 *
 * Idempotent: if the thread is already tracked the backend returns
 * the existing CRM thread with status ALREADY_STORED.
 */
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ExtensionStoreRequest {

    /** Gmail thread ID of the conversation to import. */
    @NotBlank(message = "gmailThreadId is required")
    private String gmailThreadId;

    /**
     * CRM Contact UUID to associate the thread with (initial association).
     * Must have been resolved by /resolve before calling /store.
     */
    @NotNull(message = "contactId is required")
    private UUID contactId;

    /**
     * Client-supplied idempotency key (UUID string).
     * Used to guard against duplicate submission from the extension.
     */
    private String idempotencyKey;

    /**
     * Optional: the specific Gmail message ID that triggered the store action.
     * If provided, the backend will ensure this message is included in the import.
     */
    private String triggerGmailMessageId;
    private String subject;
    private String bodySnippet;
    private String bodyText;
    private String bodyHtml;
    private String toAddresses;
    private java.time.LocalDateTime sentAt;
    /**
     * True when the CRM user is the email sender (Sent box context).
     * Affects message direction: SENT vs RECEIVED.
     */
    private boolean sentByActor;
}

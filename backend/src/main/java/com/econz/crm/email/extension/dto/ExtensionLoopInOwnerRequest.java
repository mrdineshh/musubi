package com.econz.crm.email.extension.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import lombok.*;

import java.util.UUID;

/**
 * Request body for POST /api/v1/email/extension/loop-in-owner
 *
 * Sent when the current user (non-owner) clicks "Loop In Owner" on a
 * Gmail message whose Contact is owned by another CRM user (spec §5.3).
 *
 * The backend ensures the owner's Gmail receives the original email and
 * records the routing event in the CRM outbox.
 */
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ExtensionLoopInOwnerRequest {

    /** Gmail thread ID of the conversation. */
    @NotBlank(message = "gmailThreadId is required")
    private String gmailThreadId;

    /**
     * CRM Contact UUID whose primary owner should receive the thread.
     * The backend re-validates the owner from the Contact record;
     * the extension-supplied contactId is not trusted as the owner source.
     */
    @NotNull(message = "contactId is required")
    private UUID contactId;

    /**
     * Optional idempotency key (UUID string) to prevent duplicate routing
     * if the extension submits the request more than once.
     */
    private String idempotencyKey;
}

package com.econz.crm.email.extension.dto;

import lombok.*;

import java.util.UUID;

/**
 * Response for POST /api/v1/email/extension/loop-in-owner
 *
 * routingStatus values:
 * <ul>
 *   <li>{@code OWNER_ROUTED}     — Owner successfully notified/routed.</li>
 *   <li>{@code ALREADY_ROUTED}   — This thread/owner pair was already routed (idempotent).</li>
 *   <li>{@code NO_OWNER}         — Contact has no primary owner; routing not possible.</li>
 * </ul>
 */
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ExtensionLoopInOwnerResponse {

    /** Result of the routing attempt. */
    private String routingStatus;  // OWNER_ROUTED | ALREADY_ROUTED | NO_OWNER

    /** UUID of the owner who was routed the conversation. */
    private UUID ownerUserId;

    /** Display name of the owner. */
    private String ownerName;

    /** Email of the owner (for extension display). */
    private String ownerEmail;

    /** CRM Contact UUID. */
    private UUID contactId;

    /** Gmail thread ID echoed back. */
    private String gmailThreadId;
}

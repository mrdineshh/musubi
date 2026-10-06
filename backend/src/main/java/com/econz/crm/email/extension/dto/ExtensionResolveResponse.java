package com.econz.crm.email.extension.dto;

import lombok.*;

import java.util.UUID;

/**
 * Response for POST /api/v1/email/extension/resolve
 *
 * Returns the CRM routing decision for a Gmail message context.
 * The Chrome extension uses {@code routingStatus} to decide which
 * action panel to display.
 *
 * Routing status values (spec §9.3):
 * <ul>
 *   <li>{@code AUTO_LOG}           — Contact exists; current user is primary owner.
 *                                    Mail is/will be auto-logged.</li>
 *   <li>{@code CONTACT_NOT_FOUND}  — No Contact matches the sender email.
 *                                    Extension shows Add Contact.</li>
 *   <li>{@code CONTACT_NO_OWNER}   — Contact exists but has no primary owner.
 *                                    Extension allows assign/store flow.</li>
 *   <li>{@code OWNER_MISMATCH}     — Contact exists and is owned by another user.
 *                                    Extension shows Loop In Owner.</li>
 *   <li>{@code ALREADY_TRACKED}    — Gmail message is already stored in CRM.
 *                                    Extension shows CRM state.</li>
 * </ul>
 */
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ExtensionResolveResponse {

    /** Routing decision. Extension uses this to choose the action panel. */
    private String routingStatus;

    // ── Contact info (non-null when routingStatus != CONTACT_NOT_FOUND) ───────

    /** CRM Contact UUID if a Contact was matched. */
    private UUID contactId;

    /** Contact display name (firstName + lastName). */
    private String contactName;

    /** Contact email address (normalized). */
    private String contactEmail;

    // ── Owner info (non-null when an owner exists) ────────────────────────────

    /** UUID of the Contact's current primary owner. */
    private UUID ownerUserId;

    /** Display name of the Contact owner (for Loop In Owner panel). */
    private String ownerName;

    /** Email of the Contact owner. */
    private String ownerEmail;

    // ── CRM thread state (non-null when ALREADY_TRACKED or AUTO_LOG) ─────────

    /** CRM thread UUID if this Gmail thread is already tracked. */
    private UUID crmThreadId;

    /** Gmail thread ID mirrored back for extension convenience. */
    private String gmailThreadId;

    /** True when the specific Gmail message is already persisted in CRM. */
    private boolean messageAlreadyTracked;

    private MatchedParticipantDto sender;
    private java.util.List<MatchedParticipantDto> crmContactParticipants;
    private java.util.List<MatchedParticipantDto> crmUserParticipants;
    private java.util.List<MatchedParticipantDto> externalParticipants;
    private java.util.List<MatchedParticipantDto> participants;
}

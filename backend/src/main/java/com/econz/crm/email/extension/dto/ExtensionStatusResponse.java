package com.econz.crm.email.extension.dto;

import lombok.*;

import java.util.UUID;

/**
 * Response for GET /api/v1/email/extension/status?gmailThreadId={id}
 *
 * Returns the current CRM tracking state of a Gmail thread.
 * Used by the extension to show the "tracked / not tracked" indicator
 * without triggering a full resolution flow.
 */
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ExtensionStatusResponse {

    /** Gmail thread ID that was queried. */
    private String gmailThreadId;

    /** True if this Gmail thread is tracked in CRM. */
    private boolean tracked;

    /** CRM thread UUID if tracked; null otherwise. */
    private UUID crmThreadId;

    /** CRM thread status (ACTIVE / DELETED / SYNC_ERROR) if tracked. */
    private String threadStatus;

    /** Number of CRM messages recorded for this thread. */
    private int messageCount;

    /** Primary Contact UUID linked to this thread. */
    private UUID primaryContactId;

    /** Primary Contact display name. */
    private String primaryContactName;
}

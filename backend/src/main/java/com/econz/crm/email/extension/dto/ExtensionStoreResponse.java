package com.econz.crm.email.extension.dto;

import lombok.*;

import java.util.UUID;

/**
 * Response for POST /api/v1/email/extension/store
 *
 * storeStatus values:
 * <ul>
 *   <li>{@code STORED}         — Thread was successfully imported and linked.</li>
 *   <li>{@code ALREADY_STORED} — Thread was already tracked; no duplicate created.</li>
 *   <li>{@code SYNC_PENDING}   — Thread import queued; content fetch in progress.</li>
 * </ul>
 */
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ExtensionStoreResponse {

    /** Result of the store operation. */
    private String storeStatus;   // STORED | ALREADY_STORED | SYNC_PENDING

    /** CRM thread UUID (new or existing). */
    private UUID crmThreadId;

    /** Gmail thread ID echoed back. */
    private String gmailThreadId;

    /** Number of messages imported (0 if ALREADY_STORED). */
    private int messagesImported;

    /** CRM Contact UUID the thread was associated with. */
    private UUID contactId;
}

package com.econz.crm.email.extension.dto;

import lombok.*;
import java.util.UUID;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class ExtensionAutoSyncResponse {
    /** Routing status: AUTO_LOG, OWNER_MISMATCH, CONTACT_NOT_FOUND, CONTACT_NO_OWNER, ALREADY_TRACKED */
    private String routingStatus;
    private String syncStatus;   // SYNCED, ALREADY_SYNCED, SYNC_FAILED
    private UUID contactId;
    private String contactName;
    private String contactEmail;
    private UUID ownerUserId;
    private String ownerName;
    private String ownerEmail;
    private UUID crmThreadId;
    private String gmailThreadId;
    private int messagesImported;
    private boolean autoSynced;
    /** True when the sender email matches a CRM User (internal team member). */
    private boolean internalSender;
    private String internalSenderName;

    private MatchedParticipantDto sender;
    private java.util.List<MatchedParticipantDto> crmContactParticipants;
    private java.util.List<MatchedParticipantDto> crmUserParticipants;
    private java.util.List<MatchedParticipantDto> externalParticipants;
    private java.util.List<MatchedParticipantDto> participants;
}

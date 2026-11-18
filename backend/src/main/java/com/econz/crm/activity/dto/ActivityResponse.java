package com.econz.crm.activity.dto;

import com.econz.crm.activity.Activity;
import com.econz.crm.activity.ActivityType;
import com.econz.crm.association.dto.AssociationResponse;
import lombok.*;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ActivityResponse {

    private UUID id;
    private ActivityType activityType;
    private String subject;
    private String body;
    private LocalDateTime activityDate;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;

    private UUID createdById;
    private String createdByName;
    private UUID updatedById;
    private String updatedByName;

    // TASK fields
    private String status;
    private String priority;

    // CALL fields
    private Integer durationSeconds;
    private String outcome;
    private String direction;

    // EMAIL fields
    private String emailFrom;
    private String emailTo;
    private String emailCc;
    private String emailBcc;

    // EMAIL threading fields (Phase 7)
    private String gmailMessageId;
    private String gmailThreadId;
    private String emailDirection;  // "SENT" | "RECEIVED"
    private String bodyHtml;
    private String attachmentMetadata;
    /** The mailbox owner deleted this email in Gmail; the CRM keeps its copy and shows it as deleted there. */
    private Boolean deletedInGmail;
    /** Set when a campaign sent this email; the timeline marks it as a campaign email. */
    private UUID campaignId;
    private String campaignName;

    private Map<String, Object> metadata;

    private List<AssociationResponse> associations;

    private com.econz.crm.meeting.dto.MeetingResponse meeting;

    public static ActivityResponse from(Activity a, List<AssociationResponse> associations) {
        return ActivityResponse.builder()
                .id(a.getId())
                .activityType(a.getActivityType())
                .subject(a.getSubject())
                .body(a.getBody())
                .activityDate(a.getActivityDate())
                .createdAt(a.getCreatedAt())
                .updatedAt(a.getUpdatedAt())
                .createdById(a.getCreatedBy() != null ? a.getCreatedBy().getId() : null)
                .createdByName(a.getCreatedBy() != null ? a.getCreatedBy().getDisplayName() : null)
                .updatedById(a.getUpdatedBy() != null ? a.getUpdatedBy().getId() : null)
                .updatedByName(a.getUpdatedBy() != null ? a.getUpdatedBy().getDisplayName() : null)
                .status(a.getStatus())
                .priority(a.getPriority())
                .durationSeconds(a.getDurationSeconds())
                .outcome(a.getOutcome())
                .direction(a.getDirection())
                .emailFrom(a.getEmailFrom())
                .emailTo(a.getEmailTo())
                .emailCc(a.getEmailCc())
                .emailBcc(a.getEmailBcc())
                .gmailMessageId(a.getGmailMessageId())
                .gmailThreadId(a.getGmailThreadId())
                .emailDirection(a.getEmailDirection())
                .campaignId(a.getCampaignId())
                .metadata(a.getMetadata())
                .associations(associations)
                .build();
    }
}

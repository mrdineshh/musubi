package com.econz.crm.activity.dto;

import com.econz.crm.activity.ActivityType;
import com.econz.crm.association.dto.AssociationRef;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import lombok.*;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ActivityCreateRequest {

    @NotNull(message = "Activity type is required")
    private ActivityType activityType;

    private String subject;
    private String body;
    private LocalDateTime activityDate;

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

    // EMAIL rich content fields
    private String bodyHtml;
    private String attachmentMetadata;

    private Map<String, Object> metadata;

    @NotEmpty(message = "At least one association is required for an activity")
    private List<AssociationRef> associations;
}

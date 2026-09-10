package com.econz.crm.activity.dto;

import com.econz.crm.association.dto.AssociationRef;
import lombok.*;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ActivityUpdateRequest {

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

    private Map<String, Object> metadata;

    private List<AssociationRef> associations;
}

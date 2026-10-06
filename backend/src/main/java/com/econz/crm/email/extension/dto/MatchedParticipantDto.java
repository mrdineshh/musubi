package com.econz.crm.email.extension.dto;

import lombok.*;
import java.util.UUID;

@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class MatchedParticipantDto {
    private String email;
    private String displayName;
    private String resolutionType; // CRM_CONTACT, CRM_USER, EXTERNAL_UNKNOWN
    private UUID contactId;
    private UUID userId;
    private String jobTitle;
    private String companyName;
    private String phone;
    private boolean sender;
}

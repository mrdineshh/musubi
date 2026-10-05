package com.econz.crm.meeting.dto;

import lombok.*;

/** Request to update just the CRM business outcome of a Meeting. */
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class MeetingOutcomeUpdateRequest {
    /** SCHEDULED | COMPLETED | CANCELLED | NO_SHOW | RESCHEDULED */
    private String outcome;
}

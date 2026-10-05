package com.econz.crm.meeting.dto;

import lombok.*;

import java.time.Instant;
import java.util.List;

/** PATCH request to update a Meeting from the CRM UI. All fields are optional. */
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class MeetingUpdateRequest {

    /** Required when updating Google Calendar. Null = don't update Calendar. */
    private String googleAccessToken;

    private String title;
    private String description;
    private String internalNote;
    private Instant startTime;
    private Instant endTime;
    private String timeZone;
    private String location;
    private String locationType;
    private Boolean addGoogleMeet;

    private List<MeetingCreateRequest.AttendeeRequest> attendees;
}

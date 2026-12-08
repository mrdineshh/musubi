package com.econz.crm.meeting.dto;

import com.econz.crm.association.dto.AssociationRef;
import lombok.*;

import java.time.Instant;
import java.util.List;

/** PATCH request to update a Meeting from the CRM UI. All fields are optional. */
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
// Tabs still running an older frontend may send the removed googleAccessToken field: ignore it.
@com.fasterxml.jackson.annotation.JsonIgnoreProperties(ignoreUnknown = true)
public class MeetingUpdateRequest {

    /** Required when updating Google Calendar. Null = don't update Calendar. */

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

    /** Polymorphic CRM associations: Contacts, Companies, Deals to link to this Meeting. */
    private List<AssociationRef> associations;
}


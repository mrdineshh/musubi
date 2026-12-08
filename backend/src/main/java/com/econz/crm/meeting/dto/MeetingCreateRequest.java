package com.econz.crm.meeting.dto;

import com.econz.crm.association.dto.AssociationRef;
import com.econz.crm.meeting.AttendeeType;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import lombok.*;

import java.time.Instant;
import java.util.List;

/**
 * Request DTO for creating a Meeting from the CRM UI.
 * The Google OAuth access token is required to create the Google Calendar event.
 */
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
// Tabs still running an older frontend may send the removed googleAccessToken field: ignore it.
@com.fasterxml.jackson.annotation.JsonIgnoreProperties(ignoreUnknown = true)
public class MeetingCreateRequest {

    /** Google OAuth2 access token with calendar.events scope. Optional — backend will fallback to stored token. */

    @NotBlank(message = "Meeting title is required")
    private String title;

    /** Shared calendar-facing description. Not for CRM internal notes — use internalNote for that. */
    private String description;

    /** CRM-only internal note. Stored in Activity.body. Never copied to Google Calendar. */
    private String internalNote;

    @NotNull(message = "Start time is required")
    private Instant startTime;

    @NotNull(message = "End time is required")
    private Instant endTime;

    @Builder.Default
    private String timeZone = "UTC";

    private String location;

    private String locationType; // PHYSICAL | GOOGLE_MEET | PHONE | VIRTUAL_OTHER

    /** If true, create a Google Meet conference for this meeting. */
    private boolean addGoogleMeet;

    /** Attendees to invite. Email is required per attendee. */
    private List<AttendeeRequest> attendees;

    /** Polymorphic CRM associations: Contacts, Companies, Deals to link to this Meeting. */
    private List<AssociationRef> associations;

    @Getter
    @Setter
    @NoArgsConstructor
    @AllArgsConstructor
    @Builder
    public static class AttendeeRequest {
        @NotBlank
        @Email
        private String email;
        private String displayName;
        @Builder.Default
        private AttendeeType attendeeType = AttendeeType.REQUIRED;
    }
}

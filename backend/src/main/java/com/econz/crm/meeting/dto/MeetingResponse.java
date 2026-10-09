package com.econz.crm.meeting.dto;

import com.econz.crm.meeting.*;
import lombok.*;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Response DTO for a CRM Meeting, returned from all Meeting API endpoints.
 *
 * Attendees are split into three lists that mirror the attendee resolution rules:
 *   - crmContactAttendees  → matched CRM Contacts (auto-associated; shown in CRM timeline).
 *   - crmUserAttendees     → internal CRM team members (NOT shown in extension; shown in CRM UI).
 *   - unknownAttendees     → external people not in CRM (listed in extension for optional add).
 */
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class MeetingResponse {

    private UUID id;
    private UUID activityId;

    // Google Calendar fields
    private String googleEventId;
    private String googleCalendarId;
    private String icalUid;
    private String organizerEmail;

    // Core meeting details
    private String title;
    private String description;         // Shared calendar description
    private Instant startTime;
    private Instant endTime;
    private String timeZone;
    private String location;
    private String locationType;
    private String googleMeetUrl;

    // Status (two separate concepts)
    private String status;              // Calendar status: CONFIRMED | TENTATIVE | CANCELLED
    private String outcome;             // CRM outcome: SCHEDULED | COMPLETED | CANCELLED | NO_SHOW | RESCHEDULED

    private boolean allDay;
    private String recurrenceRule;
    private String source;              // CRM | GOOGLE_CALENDAR

    // Attendees split by resolution type
    private List<AttendeeDto> crmContactAttendees;    // Matched CRM Contacts
    private List<AttendeeDto> crmUserAttendees;       // Internal CRM Users (not in extension)
    private List<AttendeeDto> unknownAttendees;       // Unknown external (shown in extension)

    private Instant createdAt;
    private Instant updatedAt;

    /**
     * True if the current requesting user is the organizer/host of this meeting.
     */
    private boolean isHost;

    /**
     * Outcome of pushing the last CRM change to Google Calendar (set by update/sync endpoints only):
     * SYNCED | NOT_LINKED | NO_TOKEN | AUTH_EXPIRED | FAILED | SYNC_FAILED. Null otherwise.
     */
    private String calendarSyncStatus;

    /**
     * DTO for a single attendee, with enough info to render in both the CRM timeline
     * and the Chrome extension sidebar.
     */
    @Getter
    @Setter
    @NoArgsConstructor
    @AllArgsConstructor
    @Builder
    public static class AttendeeDto {
        private UUID id;
        private String email;
        private String displayName;
        private String attendeeType;     // REQUIRED | OPTIONAL | RESOURCE
        private String responseStatus;  // NEEDS_ACTION | ACCEPTED | DECLINED | TENTATIVE
        private boolean organizer;

        // Populated when this attendee is a CRM Contact
        private UUID contactId;
        private String contactName;
        private String companyName;
        private String jobTitle;
        private String phone;

        // Populated when this attendee is a CRM User
        private UUID crmUserId;
        private String crmUserName;

        /** Convenience flag for frontend/extension rendering. */
        private String resolutionType;  // CRM_CONTACT | CRM_USER | EXTERNAL_UNKNOWN
    }

    /** Builds an AttendeeDto from a MeetingAttendee entity. */
    public static AttendeeDto toAttendeeDto(MeetingAttendee a) {
        String resolution;
        UUID contactId = null;
        String contactName = null;
        String companyName = null;
        String jobTitle = null;
        String phone = null;
        UUID crmUserId = null;
        String crmUserName = null;
        String effDisplayName = com.econz.crm.meeting.MeetingContactMatcher.cleanDisplayName(a.getDisplayName());

        if (a.isCrmContact() && a.getContact() != null) {
            resolution = "CRM_CONTACT";
            contactId = a.getContact().getId();
            contactName = (a.getContact().getFirstName() + (a.getContact().getLastName() != null && !a.getContact().getLastName().isBlank() ? " " + a.getContact().getLastName() : "")).trim();
            jobTitle = a.getContact().getJobTitle();
            companyName = a.getContact().getCompany() != null ? a.getContact().getCompany().getCompanyName() : null;
            phone = a.getContact().getPhone() != null ? a.getContact().getPhone() : a.getContact().getMobilePhone();
            effDisplayName = contactName;
        } else if (a.isCrmUser() && a.getCrmUser() != null) {
            resolution = "CRM_USER";
            crmUserId = a.getCrmUser().getId();
            crmUserName = a.getCrmUser().getDisplayName() != null && !a.getCrmUser().getDisplayName().isBlank() ? a.getCrmUser().getDisplayName() : a.getCrmUser().getEmail();
            effDisplayName = crmUserName;
        } else {
            resolution = "EXTERNAL_UNKNOWN";
        }

        return AttendeeDto.builder()
                .id(a.getId())
                .email(a.getEmail())
                .displayName(effDisplayName)
                .attendeeType(a.getAttendeeType().name())
                .responseStatus(a.getResponseStatus().name())
                .organizer(a.isOrganizer())
                .contactId(contactId)
                .contactName(contactName)
                .companyName(companyName)
                .jobTitle(jobTitle)
                .phone(phone)
                .crmUserId(crmUserId)
                .crmUserName(crmUserName)
                .resolutionType(resolution)
                .build();
    }
}

package com.econz.crm.meeting;

/** Indicates whether this CRM Meeting was initiated from CRM or synchronized from Google Calendar. */
public enum MeetingSource {
    /** Meeting was created in Econz CRM and pushed to Google Calendar. */
    CRM,
    /** Meeting was created in Google Calendar and synchronized into CRM. */
    GOOGLE_CALENDAR
}

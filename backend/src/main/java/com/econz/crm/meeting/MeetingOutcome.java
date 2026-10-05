package com.econz.crm.meeting;

/**
 * CRM business outcome for a Meeting (CRM-owned, separate from Calendar status).
 * Per spec §32: "Calendar status and CRM outcome are separate."
 */
public enum MeetingOutcome {
    SCHEDULED,
    COMPLETED,
    CANCELLED,
    NO_SHOW,
    RESCHEDULED
}

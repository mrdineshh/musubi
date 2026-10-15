package com.econz.crm.meeting;

import java.time.Instant;

/**
 * Identity of a real calendar event, shared by every attendee's copy of it.
 *
 * Google gives each attendee their own copy of an event, and the event id of the copies is not guaranteed to match
 * (it usually differs across domains). The iCalUID is the same in all of them, so it identifies the event. An
 * occurrence of a recurring event is the series' iCalUID plus the occurrence's original start time.
 */
public final class EventKeys {

    private EventKeys() {}

    public static String of(String icalUid, String calendarId, String eventId, String recurringEventId, Instant originalStart) {
        if (icalUid != null && !icalUid.isBlank()) {
            String uid = icalUid.trim();
            if (recurringEventId != null && !recurringEventId.isBlank() && originalStart != null) {
                return uid + "|" + originalStart.toEpochMilli();
            }
            return uid;
        }
        if (eventId == null || eventId.isBlank()) return null;
        return (calendarId == null || calendarId.isBlank() ? "primary" : calendarId.trim()) + "|" + eventId.trim();
    }
}

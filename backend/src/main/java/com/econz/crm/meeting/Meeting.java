package com.econz.crm.meeting;

import com.econz.crm.activity.Activity;
import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * Meeting entity — the MEETING-specific extension of a generic CRM Activity.
 *
 * Relationship to Activity:
 *   Activity (activity_type=MEETING) ←──1:1──── Meeting
 *   Meeting ────1:N──── MeetingAttendee
 *
 * Source of truth:
 *   - Google Calendar owns: scheduling, invitations, RSVP, timing, Meet link, recurrence.
 *   - Econz CRM owns: activity record, associations, outcome, internal notes, authorization.
 *
 * Idempotency:
 *   - A unique constraint on (google_calendar_id, google_event_id) prevents duplicate
 *     CRM Meetings from being created by duplicate webhook deliveries.
 */
@Entity
@Table(name = "meetings",
        uniqueConstraints = {
                @UniqueConstraint(name = "uq_meetings_activity_id", columnNames = {"activity_id"}),
                @UniqueConstraint(name = "uq_meetings_google_event",  columnNames = {"google_calendar_id", "google_event_id"})
        })
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Meeting {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    /** 1:1 to the generic Activity record (activity_type = MEETING). */
    @OneToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "activity_id", nullable = false, unique = true)
    private Activity activity;

    // ── Google Calendar identifiers ───────────────────────────────────────────

    /** Google Calendar event ID. Null when meeting not yet pushed to Calendar. */
    @Column(name = "google_event_id", length = 255)
    private String googleEventId;

    /** Google Calendar ID (e.g. "primary" or user@gmail.com). */
    @Column(name = "google_calendar_id", length = 255)
    private String googleCalendarId;

    /** iCalendar UID — stable across event updates and calendar migrations. */
    @Column(name = "ical_uid", length = 255)
    private String icalUid;

    /** Identity of the real event across all attendees' calendars (see {@link EventKeys}). */
    @Column(name = "event_key", length = 700)
    private String eventKey;

    /** For an occurrence of a recurring event: the series' event id. */
    @Column(name = "recurring_event_id", length = 255)
    private String recurringEventId;

    /** Email of the Google Calendar event organizer. */
    @Column(name = "organizer_email", nullable = false, length = 255)
    private String organizerEmail;

    // ── Core meeting fields ───────────────────────────────────────────────────

    @Column(nullable = false, length = 500)
    private String title;

    /**
     * Shared calendar-facing description.
     * NEVER use this field for CRM internal notes — store those in Activity.body.
     */
    @Column(columnDefinition = "TEXT")
    private String description;

    @Column(name = "start_time", nullable = false)
    private Instant startTime;

    @Column(name = "end_time", nullable = false)
    private Instant endTime;

    @Column(name = "time_zone", nullable = false, length = 100)
    @Builder.Default
    private String timeZone = "UTC";

    // ── Location ──────────────────────────────────────────────────────────────

    @Column(length = 500)
    private String location;

    @Enumerated(EnumType.STRING)
    @Column(name = "location_type", nullable = false, length = 30)
    @Builder.Default
    private MeetingLocationType locationType = MeetingLocationType.PHYSICAL;

    /** Google Meet join URL — set when locationType == GOOGLE_MEET. */
    @Column(name = "google_meet_url", length = 500)
    private String googleMeetUrl;

    // ── Status (two separate concepts per spec §32) ───────────────────────────

    /**
     * Calendar-level event status (Google Calendar-owned).
     * CONFIRMED | TENTATIVE | CANCELLED
     */
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    @Builder.Default
    private MeetingStatus status = MeetingStatus.CONFIRMED;

    /**
     * CRM business outcome (Econz CRM-owned, editable after the meeting).
     * SCHEDULED | COMPLETED | CANCELLED | NO_SHOW | RESCHEDULED
     */
    @Enumerated(EnumType.STRING)
    @Column(name = "meeting_outcome", nullable = false, length = 20)
    @Builder.Default
    private MeetingOutcome outcome = MeetingOutcome.SCHEDULED;

    // ── Recurrence & flags ────────────────────────────────────────────────────

    @Column(name = "is_all_day", nullable = false)
    @Builder.Default
    private boolean allDay = false;

    /** RFC 5545 RRULE string. Preserved but not fully expanded in V1. */
    @Column(name = "recurrence_rule", columnDefinition = "TEXT")
    private String recurrenceRule;

    /**
     * Whether this CRM Meeting was created from CRM (CRM) or synchronized
     * from Google Calendar (GOOGLE_CALENDAR).
     */
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    @Builder.Default
    private MeetingSource source = MeetingSource.CRM;

    // ── Attendees ─────────────────────────────────────────────────────────────

    @OneToMany(mappedBy = "meeting", cascade = CascadeType.ALL, orphanRemoval = true)
    @Builder.Default
    private List<MeetingAttendee> attendees = new ArrayList<>();

    // ── Audit timestamps ──────────────────────────────────────────────────────

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    /** Soft-delete timestamp. Non-null = logically deleted. */
    @Column(name = "deleted_at")
    private Instant deletedAt;
}

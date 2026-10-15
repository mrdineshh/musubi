package com.econz.crm.meeting;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.CreationTimestamp;

import java.time.Instant;
import java.util.UUID;

/**
 * The id a given user's own calendar uses for a meeting's event. Event ids differ between users' calendars, so the
 * context lookup and cancellations arriving from a user's calendar resolve the meeting through this table.
 */
@Entity
@Table(name = "meeting_event_refs",
        uniqueConstraints = @UniqueConstraint(name = "uq_meeting_event_ref", columnNames = {"user_id", "google_event_id"}))
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class MeetingEventRef {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "meeting_id", nullable = false)
    private Meeting meeting;

    @Column(name = "user_id", nullable = false)
    private UUID userId;

    @Column(name = "google_calendar_id", nullable = false, length = 255)
    private String googleCalendarId;

    @Column(name = "google_event_id", nullable = false, length = 255)
    private String googleEventId;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;
}

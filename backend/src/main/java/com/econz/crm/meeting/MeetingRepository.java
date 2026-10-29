package com.econz.crm.meeting;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface MeetingRepository extends JpaRepository<Meeting, UUID> {

    Optional<Meeting> findByActivityId(UUID activityId);

    /** Live meetings that start inside the window; drives the reminder notifications. */
    @Query("""
        SELECT m FROM Meeting m
        WHERE m.deletedAt IS NULL
          AND m.status <> com.econz.crm.meeting.MeetingStatus.CANCELLED
          AND m.startTime > :from AND m.startTime <= :to
        """)
    List<Meeting> findStartingBetween(@Param("from") Instant from, @Param("to") Instant to);

    /**
     * Primary idempotency lookup: find an existing CRM Meeting for a
     * given Google Calendar event. Prevents duplicate Meetings from
     * duplicate webhook deliveries or retry processing.
     */
    Optional<Meeting> findByGoogleCalendarIdAndGoogleEventId(String googleCalendarId, String googleEventId);

    Optional<Meeting> findByGoogleEventId(String googleEventId);

    Optional<Meeting> findByEventKey(String eventKey);

    boolean existsByGoogleCalendarIdAndGoogleEventId(String googleCalendarId, String googleEventId);

    @Query("""
        SELECT m FROM Meeting m
        WHERE m.organizerEmail = :email
          AND m.deletedAt IS NULL
        ORDER BY m.startTime DESC
        """)
    List<Meeting> findActiveByOrganizerEmail(@Param("email") String email);

    /** Meetings that still have an attendee who is neither a Contact nor a CRM user. */
    @Query("""
        SELECT DISTINCT m FROM Meeting m
        JOIN MeetingAttendee a ON a.meeting.id = m.id
        WHERE a.contact IS NULL AND a.crmUser IS NULL
          AND m.deletedAt IS NULL
        """)
    List<Meeting> findMeetingsWithUnknownAttendees();

    List<Meeting> findByTitleIgnoreCase(String title);

    List<Meeting> findByTitleIgnoreCaseAndOrganizerEmailIgnoreCase(String title, String organizerEmail);

    /**
     * Find all meetings where a specific CRM Contact is an attendee.
     * Used by the extension sidebar to show meetings for a given Contact.
     * Orders by startTime DESC (most recent first).
     */
    @Query("""
        SELECT DISTINCT m FROM Meeting m
        JOIN MeetingAttendee a ON a.meeting.id = m.id
        WHERE a.contact.id = :contactId
          AND m.deletedAt IS NULL
        ORDER BY m.startTime DESC
        """)
    List<Meeting> findByContactId(@Param("contactId") UUID contactId);
}

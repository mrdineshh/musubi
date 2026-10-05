package com.econz.crm.meeting;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface MeetingRepository extends JpaRepository<Meeting, UUID> {

    Optional<Meeting> findByActivityId(UUID activityId);

    /**
     * Primary idempotency lookup: find an existing CRM Meeting for a
     * given Google Calendar event. Prevents duplicate Meetings from
     * duplicate webhook deliveries or retry processing.
     */
    Optional<Meeting> findByGoogleCalendarIdAndGoogleEventId(String googleCalendarId, String googleEventId);

    Optional<Meeting> findByGoogleEventId(String googleEventId);

    boolean existsByGoogleCalendarIdAndGoogleEventId(String googleCalendarId, String googleEventId);

    @Query("""
        SELECT m FROM Meeting m
        WHERE m.organizerEmail = :email
          AND m.deletedAt IS NULL
        ORDER BY m.startTime DESC
        """)
    List<Meeting> findActiveByOrganizerEmail(@Param("email") String email);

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

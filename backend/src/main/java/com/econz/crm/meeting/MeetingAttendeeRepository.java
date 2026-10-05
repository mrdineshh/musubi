package com.econz.crm.meeting;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface MeetingAttendeeRepository extends JpaRepository<MeetingAttendee, UUID> {

    List<MeetingAttendee> findByMeetingId(UUID meetingId);

    Optional<MeetingAttendee> findByMeetingIdAndEmail(UUID meetingId, String email);

    boolean existsByMeetingIdAndEmail(UUID meetingId, String email);

    /**
     * Returns all attendees who are matched CRM Contacts for a given Meeting.
     * These are automatically associated with the Meeting via the Association framework.
     */
    @Query("SELECT a FROM MeetingAttendee a WHERE a.meeting.id = :meetingId AND a.contact IS NOT NULL")
    List<MeetingAttendee> findContactAttendeesByMeetingId(@Param("meetingId") UUID meetingId);

    /**
     * Returns only UNKNOWN EXTERNAL attendees (contact_id = null AND crm_user_id = null).
     * These are the attendees shown in the Chrome extension for optional Contact creation.
     * CRM Users are intentionally excluded from this list.
     */
    @Query("""
        SELECT a FROM MeetingAttendee a
        WHERE a.meeting.id = :meetingId
          AND a.contact IS NULL
          AND a.crmUser IS NULL
        ORDER BY a.displayName ASC
        """)
    List<MeetingAttendee> findUnknownExternalAttendees(@Param("meetingId") UUID meetingId);

    /**
     * Returns all attendees who are internal CRM Users.
     * These are NOT shown in the Chrome extension.
     */
    @Query("SELECT a FROM MeetingAttendee a WHERE a.meeting.id = :meetingId AND a.crmUser IS NOT NULL")
    List<MeetingAttendee> findCrmUserAttendees(@Param("meetingId") UUID meetingId);

    @Modifying
    @Query("DELETE FROM MeetingAttendee a WHERE a.meeting.id = :meetingId AND a.email NOT IN :keepEmails")
    void deleteRemovedAttendees(@Param("meetingId") UUID meetingId, @Param("keepEmails") List<String> keepEmails);
}

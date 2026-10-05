package com.econz.crm.meeting;

import com.econz.crm.contact.Contact;
import com.econz.crm.user.User;
import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.Instant;
import java.util.UUID;

/**
 * Tracks every attendee for a Meeting.
 *
 * Attendee resolution — exactly one of these three states applies:
 *
 *   crm_user_id  IS NOT NULL → Internal CRM User.
 *                               DO NOT show in Chrome extension; CRM users are not tracked there.
 *
 *   contact_id   IS NOT NULL → Existing CRM Contact (matched by normalized email).
 *                               Automatically associated with the Meeting via the Association framework.
 *
 *   BOTH NULL               → Unknown external attendee (not in CRM).
 *                               Listed in Chrome extension so the user can optionally add them.
 *                               Never auto-created as a Contact.
 */
@Entity
@Table(name = "meeting_attendees",
        uniqueConstraints = @UniqueConstraint(
                name = "uq_meeting_attendee_email",
                columnNames = {"meeting_id", "email"}))
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class MeetingAttendee {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "meeting_id", nullable = false)
    private Meeting meeting;

    /**
     * Normalized (LOWER-trimmed) email address.
     * Used as the primary identity key for attendee matching and idempotent sync.
     */
    @Column(nullable = false, length = 255)
    private String email;

    @Column(name = "display_name", length = 255)
    private String displayName;

    @Enumerated(EnumType.STRING)
    @Column(name = "attendee_type", nullable = false, length = 20)
    @Builder.Default
    private AttendeeType attendeeType = AttendeeType.REQUIRED;

    /** RSVP status from Google Calendar. Updated on each incremental sync. */
    @Enumerated(EnumType.STRING)
    @Column(name = "response_status", nullable = false, length = 20)
    @Builder.Default
    private ResponseStatus responseStatus = ResponseStatus.NEEDS_ACTION;

    @Column(name = "is_organizer", nullable = false)
    @Builder.Default
    private boolean organizer = false;

    /**
     * Set when this attendee is an existing CRM Contact (matched by email).
     * When set, an Association record (ACTIVITY → CONTACT) is also created.
     * Null for CRM Users and unknown external attendees.
     */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "contact_id")
    private Contact contact;

    /**
     * Set when this attendee is an internal CRM User (matched by email in users table).
     * Internal users are NOT shown in the Chrome extension attendee list.
     * Null for CRM Contacts and unknown external attendees.
     */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "crm_user_id")
    private User crmUser;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    // ── Convenience predicates ────────────────────────────────────────────────

    /** Returns true if this attendee is an internal CRM User. */
    public boolean isCrmUser() {
        return crmUser != null;
    }

    /** Returns true if this attendee is a matched CRM Contact. */
    public boolean isCrmContact() {
        return contact != null;
    }

    /**
     * Returns true if this attendee is an unknown external person not in CRM.
     * These attendees are shown in the Chrome extension for optional manual Contact creation.
     */
    public boolean isUnknownExternal() {
        return contact == null && crmUser == null;
    }
}

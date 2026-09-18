package com.econz.crm.email;

import com.econz.crm.user.User;
import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.LocalDateTime;
import java.util.UUID;

/**
 * Represents a Gmail email thread that was INITIATED from Econz CRM.
 *
 * This table acts as the gate for inbound processing: a Gmail push notification
 * is only processed if the corresponding gmail_thread_id exists here.
 *
 * Associations (CONTACT, COMPANY, DEAL) are stored in EmailThreadAssociation
 * and inherited by every message in the thread — never re-derived per reply.
 */
@Entity
@Table(name = "email_threads")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class EmailThread {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    /** Gmail's thread identifier — the gate key for inbound processing. */
    @Column(name = "gmail_thread_id", nullable = false, unique = true, length = 255)
    private String gmailThreadId;

    /** Original subject from the CRM-initiated send. */
    @Column(length = 500)
    private String subject;

    /** The external (non-CRM) participant's email address (e.g. john@example.com). */
    @Column(name = "external_participant_email", nullable = false, length = 255)
    private String externalParticipantEmail;

    /** The CRM user who sent the first email in this thread. */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "initiated_by")
    private User initiatedBy;

    /** Running count of messages in the thread (SENT + RECEIVED). */
    @Column(name = "message_count", nullable = false)
    @Builder.Default
    private int messageCount = 0;

    /** Timestamp of the most recent message (inbound or outbound). */
    @Column(name = "last_message_at")
    private LocalDateTime lastMessageAt;

    @Column(name = "created_at", nullable = false, updatable = false)
    @Builder.Default
    private LocalDateTime createdAt = LocalDateTime.now();

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;
}

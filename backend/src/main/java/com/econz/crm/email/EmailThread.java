package com.econz.crm.email;

import com.econz.crm.contact.Contact;
import com.econz.crm.user.User;
import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.LocalDateTime;
import java.util.UUID;

/**
 * Represents a CRM email conversation thread.
 *
 * V3 design (spec §6.2):
 * - The CRM UUID ({@code id}) is the authoritative conversation identity.
 *   Gmail's thread ID is retained as a provider identifier but is NOT the
 *   primary key for CRM operations.
 * - A thread is NOT conceptually owned by one Gmail mailbox; multiple CRM
 *   users may participate across their own Gmail accounts.
 * - {@code primaryContactId} provides fast FK routing to the initial Contact;
 *   all authoritative associations live in {@link EmailThreadAssociation}.
 * - {@code status} tracks the ACTIVE / DELETED / SYNC_ERROR lifecycle.
 *
 * The table {@code email_thread_associations} stores all CRM record links
 * and is never re-derived per reply — associations are set once at thread
 * creation and supplemented from CRM thereafter.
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

    /**
     * Gmail's provider thread identifier.
     * Retained for sync purposes; NOT the CRM conversation identity.
     * May be null for threads created before Gmail sync is complete.
     */
    @Column(name = "gmail_thread_id", unique = true, length = 255)
    private String gmailThreadId;

    /** Original subject line of the thread. */
    @Column(length = 500)
    private String subject;

    /**
     * The external (non-CRM) participant's email address.
     * Used for quick display and routing lookups.
     * Nullable for multi-participant threads where a single external
     * participant cannot be identified.
     */
    @Column(name = "external_participant_email", length = 255)
    private String externalParticipantEmail;

    /**
     * The CRM user who initiated this thread (first send or first store).
     * Nullable if the thread was imported from Gmail without a CRM send.
     */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "initiated_by")
    private User initiatedBy;

    // ── V3 fields ─────────────────────────────────────────────────────────────

    /**
     * Fast FK to the Contact that was the initial association when the thread
     * was created (via extension Store in CRM or CRM compose).
     * Authoritative associations remain in {@link EmailThreadAssociation}.
     * SET NULL on Contact deletion (does not delete the thread).
     */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "primary_contact_id")
    private Contact primaryContact;

    /**
     * Thread lifecycle state.
     * Defaults to ACTIVE; transitions to DELETED when Gmail deletion sync
     * removes all messages; transitions to SYNC_ERROR on persistent failures.
     */
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    @Builder.Default
    private EmailThreadStatus status = EmailThreadStatus.ACTIVE;

    // ── Counters / timestamps ─────────────────────────────────────────────────

    /** Running count of messages (SENT + RECEIVED) in the thread. */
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

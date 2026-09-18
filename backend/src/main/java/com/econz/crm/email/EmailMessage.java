package com.econz.crm.email;

import com.econz.crm.activity.Activity;
import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;
import java.util.UUID;

/**
 * One row per individual email message (sent or received).
 *
 * This is the AUTHORITATIVE store for all Gmail-specific and RFC2822 identifiers.
 * The activities table mirrors only the 3 thin lookup columns
 * (gmail_message_id, gmail_thread_id, email_direction) for fast queries.
 *
 * Threading headers (rfc_message_id, in_reply_to, references_header) are stored
 * here and used when constructing reply MIME messages.
 */
@Entity
@Table(name = "email_messages")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class EmailMessage {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    /** The CRM email thread this message belongs to. */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "thread_id", nullable = false)
    private EmailThread thread;

    /** The CRM EMAIL activity that represents this message in the timeline. */
    @OneToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "activity_id", nullable = false)
    private Activity activity;

    /** Gmail's unique message identifier. Dedup key — UNIQUE constraint in DB. */
    @Column(name = "gmail_message_id", nullable = false, unique = true, length = 255)
    private String gmailMessageId;

    /** Gmail's thread identifier. Denormalised for fast thread queries. */
    @Column(name = "gmail_thread_id", nullable = false, length = 255)
    private String gmailThreadId;

    /** RFC2822 Message-ID header value (e.g. {@code <abc123@mail.gmail.com>}). */
    @Column(name = "rfc_message_id", length = 500)
    private String rfcMessageId;

    /** RFC2822 In-Reply-To header — the Message-ID of the parent message. */
    @Column(name = "in_reply_to", length = 500)
    private String inReplyTo;

    /** RFC2822 References header — space-separated chain of all ancestor Message-IDs. */
    @Column(name = "references_header", columnDefinition = "TEXT")
    private String referencesHeader;

    /** Direction: SENT (CRM user → external) or RECEIVED (external → CRM user). */
    @Column(nullable = false, length = 10)
    private String direction;  // "SENT" | "RECEIVED"

    @Column(name = "from_address", length = 255)
    private String fromAddress;

    @Column(name = "to_addresses", columnDefinition = "TEXT")
    private String toAddresses;

    @Column(name = "cc_addresses", columnDefinition = "TEXT")
    private String ccAddresses;

    /** Gmail API snippet (~100 chars), used for UI preview. */
    @Column(columnDefinition = "TEXT")
    private String snippet;

    /** Parsed from the Date header or Gmail's internalDate field (epoch ms). */
    @Column(name = "sent_at")
    private LocalDateTime sentAt;

    @Column(name = "created_at", nullable = false, updatable = false)
    @Builder.Default
    private LocalDateTime createdAt = LocalDateTime.now();
}

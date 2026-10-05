package com.econz.crm.email;

import com.econz.crm.activity.Activity;
import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;
import java.util.UUID;

/**
 * One row per individual email message (sent or received).
 *
 * V3 spec §6.2 / §6.3 — authoritative store for all Gmail/RFC metadata:
 *
 * RFC threading (unchanged from V2):
 *   rfcMessageId, inReplyTo, referencesHeader — used to build reply MIME.
 *
 * V3 sync/lifecycle additions:
 *   gmailHistoryId — sync cursor from Gmail history API.
 *   messageState   — ACTIVE | DELETED | SYNC_PENDING | SYNC_ERROR.
 *   webSource      — CRM | GMAIL_EXTENSION | GMAIL_SYNC.
 *   deletedAt      — when Gmail deletion was detected.
 *
 * V3 content/fidelity additions (spec §12.2 — preserve full Gmail content):
 *   bccAddresses     — BCC recipients.
 *   bodyHtml         — full HTML body from Gmail API.
 *   bodyText         — plain-text fallback body.
 *   rawHeaders       — JSON of key RFC/Gmail headers for protocol fidelity.
 *   attachmentMetadata — JSON array of Gmail attachment descriptors
 *                        (id, name, mimeType, size) — no blob stored yet.
 *
 * gmail_message_id remains the primary provider-level deduplication key.
 * The activities table mirrors only: gmail_message_id, gmail_thread_id,
 * email_direction for fast queries — this remains the single source of truth.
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

    /** The CRM EMAIL activity representing this message in the timeline. */
    @OneToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "activity_id", nullable = false)
    private Activity activity;

    // ── Gmail / Provider identifiers ──────────────────────────────────────────

    /** Gmail's unique message ID. Dedup key — UNIQUE constraint in DB. */
    @Column(name = "gmail_message_id", nullable = false, unique = true, length = 255)
    private String gmailMessageId;

    /** Gmail's thread ID. Denormalised for fast thread queries. */
    @Column(name = "gmail_thread_id", nullable = false, length = 255)
    private String gmailThreadId;

    // ── RFC 5322 threading headers ────────────────────────────────────────────

    /** RFC2822 Message-ID header (e.g. {@code <abc123@mail.gmail.com>}). */
    @Column(name = "rfc_message_id", length = 500)
    private String rfcMessageId;

    /** RFC2822 In-Reply-To — the Message-ID of the parent message. */
    @Column(name = "in_reply_to", length = 500)
    private String inReplyTo;

    /** RFC2822 References — space-separated chain of ancestor Message-IDs. */
    @Column(name = "references_header", columnDefinition = "TEXT")
    private String referencesHeader;

    // ── Participants ──────────────────────────────────────────────────────────

    /** Direction: SENT (CRM user → external) or RECEIVED (external → CRM user). */
    @Column(nullable = false, length = 10)
    private String direction;   // "SENT" | "RECEIVED"

    @Column(name = "from_address", length = 255)
    private String fromAddress;

    @Column(name = "to_addresses", columnDefinition = "TEXT")
    private String toAddresses;

    @Column(name = "cc_addresses", columnDefinition = "TEXT")
    private String ccAddresses;

    /** V3: BCC recipients (TEXT, mirrors to/cc pattern). */
    @Column(name = "bcc_addresses", columnDefinition = "TEXT")
    private String bccAddresses;

    // ── Content / fidelity ────────────────────────────────────────────────────

    /**
     * Gmail API snippet (~100 chars). Used for timeline preview.
     * V3: no longer the authoritative body — bodyHtml / bodyText hold full content.
     */
    @Column(columnDefinition = "TEXT")
    private String snippet;

    /**
     * V3: Full HTML body from Gmail API multipart parsing.
     * Stored without aggressive stripping (spec §12.2 — preserve Gmail content).
     */
    @Column(name = "body_html", columnDefinition = "TEXT")
    private String bodyHtml;

    /**
     * V3: Plain-text fallback body.
     * Used when the client cannot render HTML or for internal previews.
     */
    @Column(name = "body_text", columnDefinition = "TEXT")
    private String bodyText;

    /**
     * V3: JSON object of key RFC/Gmail headers for protocol fidelity.
     * Example: {"Subject":"...","Date":"...","Content-Type":"..."}
     */
    @Column(name = "raw_headers", columnDefinition = "TEXT")
    private String rawHeaders;

    /**
     * V3: JSON array of Gmail attachment descriptors.
     * Example: [{"id":"att1","name":"invoice.pdf","mimeType":"application/pdf","size":12345}]
     * No binary blobs stored; clients download via Gmail API using the attachment IDs.
     */
    @Column(name = "attachment_metadata", columnDefinition = "TEXT")
    private String attachmentMetadata;

    // ── Sync / lifecycle ──────────────────────────────────────────────────────

    /** Parsed from Date header or Gmail's internalDate (epoch ms → LocalDateTime). */
    @Column(name = "sent_at")
    private LocalDateTime sentAt;

    /**
     * V3: Gmail history ID context from which this message was discovered.
     * Used as a synchronization cursor; not required for all messages.
     */
    @Column(name = "gmail_history_id", length = 30)
    private String gmailHistoryId;

    /**
     * V3: Message lifecycle state.
     * Defaults to ACTIVE; set to DELETED when Gmail deletion is detected;
     * set to SYNC_PENDING while content fetch is in-flight;
     * set to SYNC_ERROR on non-transient failures.
     */
    @Enumerated(EnumType.STRING)
    @Column(name = "message_state", nullable = false, length = 20)
    @Builder.Default
    private MessageState messageState = MessageState.ACTIVE;

    /**
     * V3: Source of this CRM message record.
     * CRM = sent from CRM compose; GMAIL_EXTENSION = stored via Chrome extension;
     * GMAIL_SYNC = synchronized by backend watch/reconciliation.
     */
    @Enumerated(EnumType.STRING)
    @Column(name = "web_source", nullable = false, length = 20)
    @Builder.Default
    private WebSource webSource = WebSource.CRM;

    /**
     * V3: Timestamp when Gmail deletion was detected for this message.
     * Null while the message is ACTIVE. Set when messageState → DELETED.
     */
    @Column(name = "deleted_at")
    private LocalDateTime deletedAt;

    @Column(name = "created_at", nullable = false, updatable = false)
    @Builder.Default
    private LocalDateTime createdAt = LocalDateTime.now();
}

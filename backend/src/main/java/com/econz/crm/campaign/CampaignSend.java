package com.econz.crm.campaign;

import com.econz.crm.contact.Contact;
import com.econz.crm.user.User;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.UUID;

/** One email to one recipient: a queue entry first, then the log of what happened. */
@Entity
@Table(name = "campaign_sends")
@Getter
@Setter
@NoArgsConstructor
public class CampaignSend {

    public enum Status { QUEUED, SENDING, SENT, FAILED, SKIPPED }

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "campaign_id", nullable = false)
    private Campaign campaign;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "campaign_email_id", nullable = false)
    private CampaignEmail campaignEmail;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "contact_id")
    private Contact contact;

    /** True when the recipient is a person from an uploaded list, who has no CRM contact. */
    @Column(name = "recipient_imported", nullable = false)
    private boolean importedRecipient;

    /** Name the email was written to; used when there is no CRM contact (a person from an uploaded list). */
    @Column(name = "recipient_first_name", length = 200)
    private String recipientFirstName;

    @Column(name = "recipient_last_name", length = 200)
    private String recipientLastName;

    /** The user whose Gmail sends this message. */
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "sender_user_id", nullable = false)
    private User sender;

    /** Lower-cased recipient address, frozen at queue time. */
    @Column(name = "to_address", nullable = false, length = 255)
    private String toAddress;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private Status status = Status.QUEUED;

    @Column(length = 500)
    private String error;

    @Column(nullable = false)
    private int attempts;

    @Column(name = "gmail_message_id", length = 255)
    private String gmailMessageId;

    @Column(name = "activity_id")
    private UUID activityId;

    /** The CRM conversation of the sent message; replies on it are attributed to this send. */
    @Column(name = "gmail_thread_id", length = 255)
    private String gmailThreadId;

    @Column(name = "unsubscribe_token", nullable = false, length = 64, updatable = false)
    private String unsubscribeToken;

    @Column(name = "queued_at", nullable = false)
    private LocalDateTime queuedAt = LocalDateTime.now(ZoneOffset.UTC);

    @Column(name = "claimed_at")
    private LocalDateTime claimedAt;

    @Column(name = "sent_at")
    private LocalDateTime sentAt;
}

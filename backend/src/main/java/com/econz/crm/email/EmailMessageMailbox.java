package com.econz.crm.email;

import com.econz.crm.user.User;
import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;
import java.util.UUID;

/**
 * Gmail's IDs for one CRM {@link EmailMessage} inside ONE CRM user's mailbox.
 *
 * Gmail message/thread IDs differ per mailbox, so a single real email that reaches several CRM users has
 * one EmailMessage (matched by RFC Message-ID) and one EmailMessageMailbox row per user.
 * A message is only considered deleted when no mailbox reference is left.
 */
@Entity
@Table(name = "email_message_mailboxes")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class EmailMessageMailbox {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "message_id", nullable = false)
    private EmailMessage message;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    @Column(name = "gmail_message_id", nullable = false, length = 255)
    private String gmailMessageId;

    @Column(name = "gmail_thread_id", nullable = false, length = 255)
    private String gmailThreadId;

    @Column(name = "created_at", nullable = false, updatable = false)
    @Builder.Default
    private LocalDateTime createdAt = LocalDateTime.now();
}

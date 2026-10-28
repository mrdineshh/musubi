package com.econz.crm.activity;

import com.econz.crm.user.User;
import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.annotations.UpdateTimestamp;
import org.hibernate.type.SqlTypes;

import java.time.LocalDateTime;
import java.util.Map;
import java.util.UUID;

@Entity
@Table(name = "activities")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Activity {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Enumerated(EnumType.STRING)
    @Column(name = "activity_type", nullable = false, length = 10)
    private ActivityType activityType;

    @Column(length = 500)
    private String subject;

    @Column(columnDefinition = "TEXT")
    private String body;

    @Column(name = "activity_date", nullable = false)
    @Builder.Default
    private LocalDateTime activityDate = LocalDateTime.now();

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "created_by")
    private User createdBy;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "updated_by")
    private User updatedBy;

    // TASK specific fields
    @Column(length = 50)
    private String status;

    @Column(length = 20)
    private String priority;

    // CALL specific fields
    @Column(name = "duration_seconds")
    private Integer durationSeconds;

    @Column(length = 100)
    private String outcome;

    @Column(length = 10)
    private String direction;

    // EMAIL specific fields
    @Column(name = "email_from", length = 255)
    private String emailFrom;

    @Column(name = "email_to", columnDefinition = "TEXT")
    private String emailTo;

    @Column(name = "email_cc", columnDefinition = "TEXT")
    private String emailCc;

    @Column(name = "email_bcc", columnDefinition = "TEXT")
    private String emailBcc;

    // EMAIL threading fields (Phase 7) — mirrored from email_messages for fast lookup
    // email_messages remains the single authoritative source for all Gmail/RFC identifiers.
    @Column(name = "gmail_message_id", length = 255)
    private String gmailMessageId;

    @Column(name = "gmail_thread_id", length = 255)
    private String gmailThreadId;

    /** Direction of this email: SENT (CRM → external) or RECEIVED (external → CRM). */
    @Column(name = "email_direction", length = 10)
    private String emailDirection;

    /** The campaign that sent this email; null for every other activity. Kept out of dashboard and report email counts. */
    @Column(name = "campaign_id")
    private UUID campaignId;

    // Extension metadata
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "metadata", columnDefinition = "jsonb")
    private Map<String, Object> metadata;
}

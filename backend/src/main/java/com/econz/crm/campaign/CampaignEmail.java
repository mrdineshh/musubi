package com.econz.crm.campaign;

import com.econz.crm.user.User;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.LocalDateTime;
import java.util.UUID;

/** An email asset belonging to a campaign; later placed at a step of the journey. */
@Entity
@Table(name = "campaign_emails")
@Getter
@Setter
@NoArgsConstructor
public class CampaignEmail {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "campaign_id", nullable = false)
    private Campaign campaign;

    @Column(nullable = false, length = 200)
    private String name;

    @Column(nullable = false, length = 500)
    private String subject;

    /** Sends from this user's connected Gmail; the campaign owner when empty. */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "sender_user_id")
    private User sender;

    /** RICH_TEXT: written in the editor. HTML: a complete design pasted or uploaded, sent as designed. */
    public enum ContentType { RICH_TEXT, HTML }

    @Enumerated(EnumType.STRING)
    @Column(name = "content_type", nullable = false, length = 10)
    private ContentType contentType = ContentType.RICH_TEXT;

    @Column(name = "body_html", nullable = false, columnDefinition = "TEXT")
    private String bodyHtml = "";

    @Column(nullable = false)
    private int position;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;
}

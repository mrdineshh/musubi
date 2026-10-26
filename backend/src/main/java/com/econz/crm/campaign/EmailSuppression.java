package com.econz.crm.campaign;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.UUID;

/** An address that must not receive campaign email. The key is the lower-cased address. */
@Entity
@Table(name = "email_suppressions")
@Getter
@Setter
@NoArgsConstructor
public class EmailSuppression {

    public enum Reason { UNSUBSCRIBED, BOUNCED, MANUAL }

    @Id
    @Column(length = 255)
    private String email;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private Reason reason;

    @Column(name = "campaign_id")
    private UUID campaignId;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt = LocalDateTime.now(ZoneOffset.UTC);

    public EmailSuppression(String email, Reason reason, UUID campaignId) {
        this.email = email;
        this.reason = reason;
        this.campaignId = campaignId;
    }
}

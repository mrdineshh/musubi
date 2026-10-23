package com.econz.crm.campaign;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.UUID;

/** A sender's one-time approval that a campaign's journey may send from their Gmail without them pressing Send. */
@Entity
@Table(name = "campaign_sender_approvals")
@Getter
@Setter
@NoArgsConstructor
public class CampaignSenderApproval {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "campaign_id", nullable = false)
    private UUID campaignId;

    @Column(name = "user_id", nullable = false)
    private UUID userId;

    @Column(name = "approved_at", nullable = false)
    private LocalDateTime approvedAt = LocalDateTime.now(ZoneOffset.UTC);

    public CampaignSenderApproval(UUID campaignId, UUID userId) {
        this.campaignId = campaignId;
        this.userId = userId;
    }
}

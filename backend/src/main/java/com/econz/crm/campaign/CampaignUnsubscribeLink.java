package com.econz.crm.campaign;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.NoArgsConstructor;
import org.hibernate.annotations.Immutable;

import java.time.LocalDateTime;
import java.util.UUID;

/**
 * What an unsubscribe link needs, kept apart from the send so the link still works after its campaign or campaign
 * email is deleted (then campaignId is null and campaignName remains). Rows are written by the database (V85 trigger
 * on campaign_sends), never by the application.
 */
@Entity
@Immutable
@Table(name = "campaign_unsubscribe_links")
@Getter
@NoArgsConstructor
public class CampaignUnsubscribeLink {

    @Id
    @Column(length = 64)
    private String token;

    /** Lower-cased address, as the send had it. */
    @Column(name = "to_address", nullable = false, length = 255)
    private String toAddress;

    @Column(name = "campaign_id")
    private UUID campaignId;

    @Column(name = "campaign_name", length = 200)
    private String campaignName;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;

    /** For tests. */
    CampaignUnsubscribeLink(String token, String toAddress, UUID campaignId, String campaignName) {
        this.token = token;
        this.toAddress = toAddress;
        this.campaignId = campaignId;
        this.campaignName = campaignName;
    }
}

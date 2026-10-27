package com.econz.crm.campaign;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.UUID;

/** An audience member reached a step of the journey. Used for the progress funnel. */
@Entity
@Table(name = "campaign_step_entries")
@Getter
@Setter
@NoArgsConstructor
public class CampaignStepEntry {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "campaign_id", nullable = false)
    private UUID campaignId;

    /** The audience member (campaign_contacts.id). Not a foreign key: the funnel keeps counting people removed later. */
    @Column(name = "member_id", nullable = false)
    private UUID memberId;

    @Column(name = "step_index", nullable = false)
    private int stepIndex;

    @Column(name = "entered_at", nullable = false)
    private LocalDateTime enteredAt = LocalDateTime.now(ZoneOffset.UTC);

    public CampaignStepEntry(UUID campaignId, UUID memberId, int stepIndex) {
        this.campaignId = campaignId;
        this.memberId = memberId;
        this.stepIndex = stepIndex;
    }
}

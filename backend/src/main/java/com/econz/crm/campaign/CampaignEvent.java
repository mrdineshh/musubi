package com.econz.crm.campaign;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.UUID;

/** Something a recipient did with a campaign email. */
@Entity
@Table(name = "campaign_events")
@Getter
@Setter
@NoArgsConstructor
public class CampaignEvent {

    public enum Type { OPEN, CLICK, REPLY }

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "send_id", nullable = false)
    private CampaignSend send;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "campaign_id", nullable = false)
    private Campaign campaign;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "campaign_email_id", nullable = false)
    private CampaignEmail campaignEmail;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private Type type;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "link_id")
    private CampaignLink link;

    @Column(name = "occurred_at", nullable = false)
    private LocalDateTime occurredAt = LocalDateTime.now(ZoneOffset.UTC);

    public static CampaignEvent of(CampaignSend send, Type type, CampaignLink link) {
        CampaignEvent e = new CampaignEvent();
        e.setSend(send);
        e.setCampaign(send.getCampaign());
        e.setCampaignEmail(send.getCampaignEmail());
        e.setType(type);
        e.setLink(link);
        return e;
    }
}

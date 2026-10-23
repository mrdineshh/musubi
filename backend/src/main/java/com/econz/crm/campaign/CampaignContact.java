package com.econz.crm.campaign;

import com.econz.crm.contact.Contact;
import com.econz.crm.user.User;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;

import java.time.LocalDateTime;
import java.util.UUID;

/** A contact in a campaign's audience. */
@Entity
@Table(name = "campaign_contacts")
@Getter
@Setter
@NoArgsConstructor
public class CampaignContact {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "campaign_id", nullable = false)
    private Campaign campaign;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "contact_id", nullable = false)
    private Contact contact;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "added_by")
    private User addedBy;

    public enum JourneyStatus { PENDING, ACTIVE, COMPLETED, EXITED }

    @Enumerated(EnumType.STRING)
    @Column(name = "journey_status", nullable = false, length = 12)
    private JourneyStatus journeyStatus = JourneyStatus.PENDING;

    /** Index of the journey step this contact is on. */
    @Column(name = "current_step", nullable = false)
    private int currentStep;

    /** When the engine should look at this contact next. */
    @Column(name = "next_run_at")
    private LocalDateTime nextRunAt;

    /** The last campaign email this contact was sent; conditions look at what they did with it. */
    @Column(name = "last_send_id")
    private UUID lastSendId;

    @Column(name = "exit_reason", length = 40)
    private String exitReason;

    @CreationTimestamp
    @Column(name = "added_at", nullable = false, updatable = false)
    private LocalDateTime addedAt;
}

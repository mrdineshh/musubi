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

/**
 * A member of a campaign's audience: a CRM contact, or a person from an uploaded list who is not in the CRM (then
 * {@code contact} is null and the address and name are kept here).
 */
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

    /** Null for a person from an uploaded list. */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "contact_id")
    private Contact contact;

    /** Address of an uploaded person (lower-cased); null for a CRM contact, whose address is the contact's. */
    @Column(name = "email", length = 255)
    private String email;

    @Column(name = "first_name", length = 200)
    private String firstName;

    @Column(name = "last_name", length = 200)
    private String lastName;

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

    /** True for a person from an uploaded list. */
    public boolean isImported() {
        return contact == null;
    }

    /** The lower-cased address this member is emailed at; null when a CRM contact has none. */
    public String address() {
        return CampaignSendService.normalize(contact != null ? contact.getEmail() : email);
    }

    public String displayFirstName() {
        return contact != null ? contact.getFirstName() : firstName;
    }

    public String displayLastName() {
        return contact != null ? contact.getLastName() : lastName;
    }
}

package com.econz.crm.email;

import jakarta.persistence.*;
import lombok.*;

import java.util.UUID;

/**
 * Stores the authoritative CRM associations for an email thread.
 *
 * Populated ONCE when the original CRM email is sent.
 * NEVER modified after creation.
 *
 * Every subsequent reply (inbound or outbound) inherits these
 * associations — they are never re-derived per individual message.
 */
@Entity
@Table(
    name = "email_thread_associations",
    uniqueConstraints = @UniqueConstraint(
        name = "uq_thread_assoc",
        columnNames = {"thread_id", "object_type", "record_id"}
    )
)
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class EmailThreadAssociation {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "thread_id", nullable = false)
    private EmailThread thread;

    /** CRM object type: CONTACT, COMPANY, or DEAL. */
    @Column(name = "object_type", nullable = false, length = 20)
    private String objectType;

    /** UUID of the CRM record (contact id, company id, or deal id). */
    @Column(name = "record_id", nullable = false)
    private UUID recordId;
}

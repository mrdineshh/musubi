package com.econz.crm.deal;

import com.econz.crm.contact.Contact;
import jakarta.persistence.*;
import lombok.*;

@Entity
@Table(name = "deal_contacts")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class DealContact {

    @EmbeddedId
    private DealContactId id;

    @ManyToOne(fetch = FetchType.LAZY)
    @MapsId("dealId")
    @JoinColumn(name = "deal_id", nullable = false)
    private Deal deal;

    @ManyToOne(fetch = FetchType.LAZY)
    @MapsId("contactId")
    @JoinColumn(name = "contact_id", nullable = false)
    private Contact contact;
}

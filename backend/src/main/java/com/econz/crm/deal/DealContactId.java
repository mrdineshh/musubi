package com.econz.crm.deal;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import lombok.*;

import java.io.Serializable;
import java.util.UUID;

@Embeddable
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@EqualsAndHashCode
public class DealContactId implements Serializable {

    @Column(name = "deal_id")
    private UUID dealId;

    @Column(name = "contact_id")
    private UUID contactId;
}

package com.econz.crm.contract.agreement;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;

import java.time.LocalDateTime;
import java.util.UUID;

/**
 * One version of a contract's own wording: its template's text changed for this customer only (for example clause 3.2
 * after the customer asked). The newest version is what the contract's documents are drawn from; a version with no body
 * means the contract went back to its template's wording. Versions are never changed.
 */
@Entity
@Table(name = "contract_wording")
@Getter
@Setter
@NoArgsConstructor
public class ContractWording {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "contract_id", nullable = false)
    private UUID contractId;

    @Column(nullable = false)
    private int version;

    /** The full agreement text; null: back to the template's wording. */
    @Column(columnDefinition = "TEXT")
    private String body;

    @Column(length = 500)
    private String note;

    @Column(name = "created_by")
    private UUID createdBy;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;
}

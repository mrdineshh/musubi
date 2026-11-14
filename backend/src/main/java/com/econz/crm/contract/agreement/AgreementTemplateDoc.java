package com.econz.crm.contract.agreement;

import com.econz.crm.contract.ContractKind;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.LocalDateTime;
import java.util.UUID;

/** A named agreement template ("Master Sales and Services Agreement", "Mutual NDA"...). Its wording lives in its versions. */
@Entity
@Table(name = "agreement_template_docs")
@Getter
@Setter
@NoArgsConstructor
public class AgreementTemplateDoc {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private ContractKind kind;

    @Column(nullable = false, length = 200)
    private String name;

    @Column(length = 1000)
    private String description;

    /** The one a new order or NDA uses unless another is chosen. One per kind. */
    @Column(name = "is_default", nullable = false)
    private boolean isDefault;

    /** No longer offered for new contracts; contracts that used it keep it. */
    @Column(nullable = false)
    private boolean archived;

    @Column(name = "created_by")
    private UUID createdBy;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;
}

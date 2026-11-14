package com.econz.crm.contract.agreement;

import com.econz.crm.contract.ContractKind;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;

import java.time.LocalDateTime;
import java.util.UUID;

/** One saved version of the order or NDA agreement text. Versions are never changed; a save adds the next one. */
@Entity
@Table(name = "agreement_templates")
@Getter
@Setter
@NoArgsConstructor
public class AgreementTemplate {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private ContractKind kind;

    /** The named template this is a version of. */
    @Column(name = "doc_id", nullable = false)
    private UUID docId;

    @Column(nullable = false)
    private int version;

    @Column(nullable = false, columnDefinition = "TEXT")
    private String body;

    @Column(length = 500)
    private String note;

    @Column(name = "created_by")
    private UUID createdBy;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;
}

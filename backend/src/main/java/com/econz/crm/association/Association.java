package com.econz.crm.association;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.CreationTimestamp;

import java.time.LocalDateTime;
import java.util.UUID;

/**
 * JPA entity representing a directed relationship between two CRM objects.
 */
@Entity
@Table(name = "associations",
        uniqueConstraints = @UniqueConstraint(
                name = "uq_association",
                columnNames = {"from_object_type", "from_record_id", "to_object_type", "to_record_id", "association_type"}
        ))
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Association {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Enumerated(EnumType.STRING)
    @Column(name = "from_object_type", nullable = false, length = 20)
    private ObjectType fromObjectType;

    @Column(name = "from_record_id", nullable = false)
    private UUID fromRecordId;

    @Enumerated(EnumType.STRING)
    @Column(name = "to_object_type", nullable = false, length = 20)
    private ObjectType toObjectType;

    @Column(name = "to_record_id", nullable = false)
    private UUID toRecordId;

    @Column(name = "association_type", nullable = false, length = 50)
    private String associationType;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;
}

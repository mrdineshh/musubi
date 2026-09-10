package com.econz.crm.property;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.UUID;

/**
 * Stores the actual value for one custom property on one CRM entity record.
 * Uses a typed-column EAV approach: only the column matching the property's
 * DataType is populated; all others remain null.
 *
 * UNIQUE (property_id, entity_id) — one value row per property per record.
 */
@Entity
@Table(name = "custom_property_values",
        uniqueConstraints = @UniqueConstraint(
                name = "uq_cpv_property_entity",
                columnNames = {"property_id", "entity_id"}
        ))
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class CustomPropertyValue {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "property_id", nullable = false)
    private CustomProperty property;

    /** ID of the Company / Contact / Deal this value belongs to. */
    @Column(name = "entity_id", nullable = false)
    private UUID entityId;

    /** Denormalised — allows querying all values for a record without a join on the property table. */
    @Enumerated(EnumType.STRING)
    @Column(name = "entity_type", nullable = false, length = 20)
    private EntityType entityType;

    // ─── Typed value columns ──────────────────────────────────────────────────
    // TEXT, URL, PHONE, ENUM all use value_text.

    @Column(name = "value_text", columnDefinition = "TEXT")
    private String valueText;

    @Column(name = "value_number", precision = 19, scale = 6)
    private BigDecimal valueNumber;

    @Column(name = "value_boolean")
    private Boolean valueBoolean;

    @Column(name = "value_date")
    private LocalDate valueDate;

    @Column(name = "value_datetime")
    private LocalDateTime valueDatetime;

    // ─── Audit ────────────────────────────────────────────────────────────────

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;

    /**
     * Returns the typed value as a plain Java Object for serialisation.
     * The frontend uses DataType to decide how to display/edit it.
     */
    public Object getTypedValue() {
        return switch (property.getDataType()) {
            case TEXT, URL, PHONE, ENUM -> valueText;
            case NUMBER -> valueNumber;
            case BOOLEAN -> valueBoolean;
            case DATE -> valueDate;
            case DATETIME -> valueDatetime;
        };
    }
}

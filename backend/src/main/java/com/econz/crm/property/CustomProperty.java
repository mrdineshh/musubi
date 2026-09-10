package com.econz.crm.property;

import com.econz.crm.user.User;
import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.annotations.UpdateTimestamp;
import org.hibernate.type.SqlTypes;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * Defines an admin-created custom field for a CRM entity type.
 *
 * Key design decisions:
 * - internal_name is set once on creation and NEVER changed (it is the stable API key).
 * - Deactivating (is_active=false) hides the property from the UI but retains all values.
 * - enum_options is stored as a JSONB array of strings (only meaningful for DataType.ENUM).
 */
@Entity
@Table(name = "custom_properties",
        uniqueConstraints = @UniqueConstraint(
                name = "uq_cp_entity_internal_name",
                columnNames = {"entity_type", "internal_name"}
        ))
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class CustomProperty {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Enumerated(EnumType.STRING)
    @Column(name = "entity_type", nullable = false, length = 20)
    private EntityType entityType;

    /** Display label shown in the UI — can be changed at any time. */
    @Column(nullable = false, length = 255)
    private String label;

    /**
     * Stable, snake_case API key. Auto-generated from label on creation.
     * IMMUTABLE — never update this value after creation.
     */
    @Column(name = "internal_name", nullable = false, length = 100, updatable = false)
    private String internalName;

    @Enumerated(EnumType.STRING)
    @Column(name = "data_type", nullable = false, length = 20)
    private DataType dataType;

    /**
     * Valid option strings for ENUM type properties.
     * Stored as JSONB; null/empty for non-ENUM types.
     *
     * Uses @JdbcTypeCode(SqlTypes.JSON) so Hibernate 6 binds this via the native
     * JSON JDBC descriptor (not as character varying), which PostgreSQL accepts
     * for a jsonb column. The old @Convert(StringListConverter) wrote a plain
     * Java String — JDBC bound that as character varying, causing:
     *   "column enum_options is of type jsonb but expression is of type character varying"
     */
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "enum_options", columnDefinition = "jsonb")
    @Builder.Default
    private List<String> enumOptions = new ArrayList<>();

    @Column(name = "is_required", nullable = false)
    @Builder.Default
    private boolean isRequired = false;

    /**
     * When false, the property is hidden from the UI.
     * Existing values in custom_property_values are RETAINED.
     */
    @Column(name = "is_active", nullable = false)
    @Builder.Default
    private boolean isActive = true;

    /** Controls the display ordering within an entity type's property panel. */
    @Column(name = "display_order", nullable = false)
    @Builder.Default
    private int displayOrder = 0;

    /** Optional help text shown as a tooltip below the form control. */
    @Column(columnDefinition = "TEXT")
    private String description;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "created_by")
    private User createdBy;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;
}

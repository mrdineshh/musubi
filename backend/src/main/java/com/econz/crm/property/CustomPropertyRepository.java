package com.econz.crm.property;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface CustomPropertyRepository extends JpaRepository<CustomProperty, UUID> {

    /** All active properties for an entity type, ordered for the UI panel. */
    List<CustomProperty> findByEntityTypeAndIsActiveTrueOrderByCreatedAtAsc(EntityType entityType);

    /** All properties (active + inactive) for an entity type — used in admin. */
    List<CustomProperty> findByEntityTypeOrderByCreatedAtAsc(EntityType entityType);

    /** Existence check before creation to enforce unique internal_name per entity type. */
    boolean existsByEntityTypeAndInternalName(EntityType entityType, String internalName);

    /** Existence check before creation to enforce unique human-readable label per entity type (case-insensitive). */
    boolean existsByEntityTypeAndLabelIgnoreCase(EntityType entityType, String label);

    /** Duplicate check on update to ensure label doesn't conflict with another property. */
    boolean existsByEntityTypeAndLabelIgnoreCaseAndIdNot(EntityType entityType, String label, UUID id);

    /** Duplicate check on update to ensure internal_name doesn't conflict with another property. */
    boolean existsByEntityTypeAndInternalNameAndIdNot(EntityType entityType, String internalName, UUID id);

    /** Lookup by internal_name for value validation. */
    Optional<CustomProperty> findByEntityTypeAndInternalName(EntityType entityType, String internalName);
}

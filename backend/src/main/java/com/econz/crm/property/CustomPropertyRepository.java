package com.econz.crm.property;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface CustomPropertyRepository extends JpaRepository<CustomProperty, UUID> {

    /** All active properties for an entity type, ordered for the UI panel. */
    List<CustomProperty> findByEntityTypeAndIsActiveTrueOrderByDisplayOrderAsc(EntityType entityType);

    /** All properties (active + inactive) for an entity type — used in admin. */
    List<CustomProperty> findByEntityTypeOrderByDisplayOrderAsc(EntityType entityType);

    /** Existence check before creation to enforce unique internal_name per entity type. */
    boolean existsByEntityTypeAndInternalName(EntityType entityType, String internalName);

    /** Lookup by internal_name for value validation. */
    Optional<CustomProperty> findByEntityTypeAndInternalName(EntityType entityType, String internalName);
}

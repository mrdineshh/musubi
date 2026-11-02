package com.econz.crm.property;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface CustomPropertyValueRepository extends JpaRepository<CustomPropertyValue, UUID> {

    /** All values for a given entity record (e.g. one company). */
    List<CustomPropertyValue> findByEntityTypeAndEntityId(EntityType entityType, UUID entityId);

    /** Values of several records of one type, in one query (list pages). */
    List<CustomPropertyValue> findByEntityTypeAndEntityIdIn(EntityType entityType, java.util.Collection<UUID> entityIds);

    /** Single value for a specific property on a specific entity record. */
    Optional<CustomPropertyValue> findByPropertyIdAndEntityId(UUID propertyId, UUID entityId);

    /** All values for a property definition (e.g. to show across all records). */
    List<CustomPropertyValue> findByPropertyId(UUID propertyId);
}

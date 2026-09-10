package com.econz.crm.property;

import com.econz.crm.common.exception.DuplicateResourceException;
import com.econz.crm.common.exception.ResourceNotFoundException;
import com.econz.crm.property.dto.*;
import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.UUID;

/**
 * Admin service for managing custom property definitions.
 * Values are managed by CustomPropertyValueService.
 */
@Service
@RequiredArgsConstructor
public class CustomPropertyService {

    private final CustomPropertyRepository propertyRepository;

    // ─── Queries ──────────────────────────────────────────────────────────────

    public List<CustomPropertyResponse> getAll(EntityType entityType) {
        List<CustomProperty> props = (entityType != null)
                ? propertyRepository.findByEntityTypeOrderByDisplayOrderAsc(entityType)
                : propertyRepository.findAll();
        return props.stream().map(this::toResponse).toList();
    }

    public List<CustomPropertyResponse> getActive(EntityType entityType) {
        return propertyRepository
                .findByEntityTypeAndIsActiveTrueOrderByDisplayOrderAsc(entityType)
                .stream().map(this::toResponse).toList();
    }

    public CustomPropertyResponse getById(UUID id) {
        return toResponse(findOrThrow(id));
    }

    // ─── Mutations ────────────────────────────────────────────────────────────

    @Transactional
    public CustomPropertyResponse create(CreatePropertyRequest req, User createdBy) {
        // Validate ENUM has options
        if (req.dataType() == DataType.ENUM
                && (req.enumOptions() == null || req.enumOptions().isEmpty())) {
            throw new IllegalArgumentException("ENUM properties must have at least one option.");
        }

        String internalName = toInternalName(req.label());

        // Enforce unique internal_name per entity type
        if (propertyRepository.existsByEntityTypeAndInternalName(req.entityType(), internalName)) {
            throw new DuplicateResourceException(
                    "A property with internal_name '" + internalName + "' already exists for " + req.entityType());
        }

        CustomProperty prop = CustomProperty.builder()
                .entityType(req.entityType())
                .label(req.label())
                .internalName(internalName)
                .dataType(req.dataType())
                .enumOptions(req.enumOptions() != null ? req.enumOptions() : List.of())
                .isActive(true)
                .displayOrder(req.displayOrder())
                .description(req.description())
                .createdBy(createdBy)
                .build();

        return toResponse(propertyRepository.save(prop));
    }

    @Transactional
    public CustomPropertyResponse update(UUID id, UpdatePropertyRequest req) {
        CustomProperty prop = findOrThrow(id);

        if (req.label() != null)          prop.setLabel(req.label());
        if (req.enumOptions() != null)    prop.setEnumOptions(req.enumOptions());
        if (req.isActive() != null)       prop.setActive(req.isActive());
        if (req.description() != null)    prop.setDescription(req.description());
        if (req.displayOrder() != null)   prop.setDisplayOrder(req.displayOrder());

        return toResponse(propertyRepository.save(prop));
    }

    /** Soft-delete: sets is_active = false. Values are retained. */
    @Transactional
    public void deactivate(UUID id) {
        CustomProperty prop = findOrThrow(id);
        prop.setActive(false);
        propertyRepository.save(prop);
    }

    /** Permanent delete: deletes property definition and cascades to custom_property_values. */
    @Transactional
    public void delete(UUID id) {
        CustomProperty prop = findOrThrow(id);
        propertyRepository.delete(prop);
    }

    /** Clear all custom properties and values. */
    @Transactional
    public void deleteAll() {
        propertyRepository.deleteAll();
    }

    // ─── Helpers ──────────────────────────────────────────────────────────────

    CustomProperty findOrThrow(UUID id) {
        return propertyRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Custom property not found: " + id));
    }

    /**
     * Converts a human label into a stable snake_case internal_name.
     * e.g. "My Custom Field!" → "my_custom_field"
     */
    public static String toInternalName(String label) {
        return label.trim()
                .toLowerCase()
                .replaceAll("[^a-z0-9]+", "_")
                .replaceAll("^_+|_+$", "");
    }

    CustomPropertyResponse toResponse(CustomProperty p) {
        return new CustomPropertyResponse(
                p.getId(), p.getEntityType(), p.getLabel(), p.getInternalName(),
                p.getDataType(), p.getEnumOptions(), p.isActive(),
                p.getDisplayOrder(), p.getDescription(), p.getCreatedAt(), p.getUpdatedAt()
        );
    }
}

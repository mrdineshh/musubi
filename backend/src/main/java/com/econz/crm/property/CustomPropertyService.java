package com.econz.crm.property;

import com.econz.crm.common.exception.DuplicateResourceException;
import com.econz.crm.common.exception.ResourceNotFoundException;
import com.econz.crm.event.CrmEventType;
import com.econz.crm.outbox.OutboxService;
import com.econz.crm.property.dto.*;
import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Admin service for managing custom property definitions.
 * Values are managed by CustomPropertyValueService.
 */
@Service
@RequiredArgsConstructor
public class CustomPropertyService {

    private final CustomPropertyRepository propertyRepository;
    private final OutboxService outboxService;
    private final com.econz.crm.audit.AuditLogService auditLogService;

    // ─── Queries ──────────────────────────────────────────────────────────────

    public List<CustomPropertyResponse> getAll(EntityType entityType) {
        List<CustomProperty> props = (entityType != null)
                ? propertyRepository.findByEntityTypeOrderByCreatedAtAsc(entityType)
                : propertyRepository.findAll();
        return props.stream().map(this::toResponse).toList();
    }

    public List<CustomPropertyResponse> getActive(EntityType entityType) {
        return propertyRepository
                .findByEntityTypeAndIsActiveTrueOrderByCreatedAtAsc(entityType)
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

        String trimmedLabel = req.label() != null ? req.label().trim() : "";
        if (trimmedLabel.isEmpty()) {
            throw new IllegalArgumentException("Property label cannot be empty.");
        }

        String internalName = toInternalName(trimmedLabel);

        // Enforce unique label (case-insensitive) per entity type
        if (propertyRepository.existsByEntityTypeAndLabelIgnoreCase(req.entityType(), trimmedLabel)) {
            throw new DuplicateResourceException(
                    "A property with label '" + trimmedLabel + "' already exists for " + req.entityType());
        }

        // Enforce unique internal_name per entity type
        if (propertyRepository.existsByEntityTypeAndInternalName(req.entityType(), internalName)) {
            throw new DuplicateResourceException(
                    "A property with internal name '" + internalName + "' already exists for " + req.entityType());
        }

        String trimmedDescription = (req.description() != null && !req.description().trim().isEmpty())
                ? req.description().trim()
                : null;

        CustomProperty prop = CustomProperty.builder()
                .entityType(req.entityType())
                .label(trimmedLabel)
                .internalName(internalName)
                .dataType(req.dataType())
                .enumOptions(req.enumOptions() != null ? req.enumOptions() : List.of())
                .isActive(true)
                .description(trimmedDescription)
                .createdBy(createdBy)
                .build();

        CustomProperty saved = propertyRepository.save(prop);
        CustomPropertyResponse response = toResponse(saved);
        outboxService.appendEvent(
                CrmEventType.CUSTOM_PROPERTY_CREATED, "CUSTOM_PROPERTY", response.id(),
                createdBy != null ? createdBy.getId() : null,
                Map.of("label", response.label(),
                        "internalName", response.internalName(),
                        "entityType", response.entityType().name()));
        auditLogService.log(createdBy, "PROPERTY_CREATED", "CUSTOM_PROPERTY", response.id(),
                "Custom property created: " + response.label() + " (" + response.entityType() + ")",
                null, Map.of("label", response.label(), "internalName", response.internalName(),
                        "entityType", response.entityType().name(), "dataType", String.valueOf(response.dataType())), null);
        return response;
    }

    @Transactional
    public CustomPropertyResponse update(UUID id, UpdatePropertyRequest req) {
        return update(id, req, null);
    }

    @Transactional
    public CustomPropertyResponse update(UUID id, UpdatePropertyRequest req, User actor) {
        CustomProperty prop = findOrThrow(id);
        String beforeLabel = prop.getLabel();
        boolean beforeActive = prop.isActive();

        if (req.label() != null) {
            String trimmedLabel = req.label().trim();
            if (trimmedLabel.isEmpty()) {
                throw new IllegalArgumentException("Property label cannot be empty.");
            }

            if (propertyRepository.existsByEntityTypeAndLabelIgnoreCaseAndIdNot(prop.getEntityType(), trimmedLabel, id)) {
                throw new DuplicateResourceException(
                        "A property with label '" + trimmedLabel + "' already exists for " + prop.getEntityType());
            }

            String internalName = toInternalName(trimmedLabel);
            if (propertyRepository.existsByEntityTypeAndInternalNameAndIdNot(prop.getEntityType(), internalName, id)) {
                throw new DuplicateResourceException(
                        "A property with internal name '" + internalName + "' already exists for " + prop.getEntityType());
            }

            prop.setLabel(trimmedLabel);
        }
        if (req.enumOptions() != null)    prop.setEnumOptions(req.enumOptions());
        if (req.isActive() != null)       prop.setActive(req.isActive());
        if (req.description() != null) {
            String trimmedDesc = (!req.description().trim().isEmpty()) ? req.description().trim() : null;
            prop.setDescription(trimmedDesc);
        }

        CustomProperty saved = propertyRepository.save(prop);
        CustomPropertyResponse response = toResponse(saved);
        outboxService.appendEvent(
                CrmEventType.CUSTOM_PROPERTY_UPDATED, "CUSTOM_PROPERTY", response.id(),
                null,
                Map.of("label", response.label(),
                        "internalName", response.internalName(),
                        "entityType", response.entityType().name()));
        auditLogService.log(actor, "PROPERTY_UPDATED", "CUSTOM_PROPERTY", response.id(),
                "Custom property updated: " + response.label() + " (" + response.entityType() + ")",
                Map.of("label", String.valueOf(beforeLabel), "isActive", beforeActive),
                Map.of("label", response.label(), "isActive", saved.isActive()), null);
        return response;
    }

    /** Soft-delete: sets is_active = false. Values are retained. */
    @Transactional
    public void deactivate(UUID id) {
        CustomProperty prop = findOrThrow(id);
        prop.setActive(false);
        propertyRepository.save(prop);
        outboxService.appendEvent(
                CrmEventType.CUSTOM_PROPERTY_UPDATED, "CUSTOM_PROPERTY", prop.getId(),
                null,
                Map.of("isActive", false, "internalName", prop.getInternalName()));
    }

    /** Permanent delete: deletes property definition and cascades to custom_property_values. */
    @Transactional
    public void delete(UUID id) {
        delete(id, null);
    }

    @Transactional
    public void delete(UUID id, User actor) {
        CustomProperty prop = findOrThrow(id);
        propertyRepository.delete(prop);
        auditLogService.log(actor, "PROPERTY_DELETED", "CUSTOM_PROPERTY", id,
                "Custom property deleted: " + prop.getLabel() + " (" + prop.getEntityType() + ")",
                Map.of("label", prop.getLabel(), "internalName", prop.getInternalName(), "entityType", prop.getEntityType().name()),
                null, null);
        outboxService.appendEvent(
                CrmEventType.CUSTOM_PROPERTY_DELETED, "CUSTOM_PROPERTY", id, null,
                Map.of("deletedId", id.toString(), "internalName", prop.getInternalName()));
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

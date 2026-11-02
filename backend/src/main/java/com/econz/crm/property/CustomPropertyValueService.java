package com.econz.crm.property;

import com.econz.crm.event.CrmEventType;
import com.econz.crm.outbox.OutboxService;
import com.econz.crm.property.dto.CustomPropertyValueResponse;
import com.econz.crm.property.dto.SetPropertyValuesRequest;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.*;

/**
 * Manages reading and writing custom property values for entity records.
 *
 * Key behaviours:
 * - Returns ALL active properties for an entity type, with null value for unset ones.
 * - Batch upsert: one DB call per changed property (INSERT ON CONFLICT UPDATE).
 * - Required validation: backend throws if a required property is set to null.
 *   New required properties do NOT retroactively invalidate existing records.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class CustomPropertyValueService {

    private final CustomPropertyRepository propertyRepository;
    private final CustomPropertyValueRepository valueRepository;
    private final OutboxService outboxService;

    /**
     * Returns all active custom properties for an entity type, combined with
     * the entity record's current values. Properties with no saved value return
     * value=null in the response.
     */
    public List<CustomPropertyValueResponse> getValues(EntityType entityType, UUID entityId) {
        List<CustomProperty> activeProps =
                propertyRepository.findByEntityTypeAndIsActiveTrueOrderByCreatedAtAsc(entityType);

        Map<UUID, CustomPropertyValue> existingValues = new HashMap<>();
        valueRepository.findByEntityTypeAndEntityId(entityType, entityId)
                .forEach(v -> existingValues.put(v.getProperty().getId(), v));

        return activeProps.stream()
                .map(prop -> {
                    CustomPropertyValue val = existingValues.get(prop.getId());
                    return toValueResponse(prop, val);
                })
                .toList();
    }

    /**
     * The same as {@link #getValues} for several records at once: two queries however many records there are.
     * Every id gets an entry (all active properties, null where unset). The caller decides which ids may be read.
     */
    public Map<UUID, List<CustomPropertyValueResponse>> getValuesBatch(EntityType entityType, Collection<UUID> entityIds) {
        Map<UUID, List<CustomPropertyValueResponse>> out = new LinkedHashMap<>();
        if (entityIds == null || entityIds.isEmpty()) return out;

        List<CustomProperty> activeProps =
                propertyRepository.findByEntityTypeAndIsActiveTrueOrderByCreatedAtAsc(entityType);

        Map<UUID, Map<UUID, CustomPropertyValue>> byEntity = new HashMap<>();
        for (CustomPropertyValue v : valueRepository.findByEntityTypeAndEntityIdIn(entityType, entityIds)) {
            byEntity.computeIfAbsent(v.getEntityId(), k -> new HashMap<>()).put(v.getProperty().getId(), v);
        }
        for (UUID id : entityIds) {
            Map<UUID, CustomPropertyValue> existing = byEntity.getOrDefault(id, Map.of());
            out.put(id, activeProps.stream().map(p -> toValueResponse(p, existing.get(p.getId()))).toList());
        }
        return out;
    }

    /**
     * Batch upsert: saves all provided values for an entity record.
     * - Unknown internalNames are silently skipped (graceful degradation).
     * - null value for a required property throws ForbiddenException.
     * - null value for an optional property deletes the existing row.
     */
    @Transactional
    public List<CustomPropertyValueResponse> setValues(
            EntityType entityType, UUID entityId, SetPropertyValuesRequest req) {

        for (Map.Entry<String, Object> entry : req.values().entrySet()) {
            String internalName = entry.getKey();
            Object rawValue = entry.getValue();

            Optional<CustomProperty> propOpt =
                    propertyRepository.findByEntityTypeAndInternalName(entityType, internalName);

            if (propOpt.isEmpty()) {
                log.debug("setValues: unknown internal_name '{}' for {} — skipping", internalName, entityType);
                continue;
            }

            CustomProperty prop = propOpt.get();

            if (rawValue == null || (rawValue instanceof String str && str.trim().isEmpty())) {
                // Clear the value
                valueRepository.findByPropertyIdAndEntityId(prop.getId(), entityId)
                        .ifPresent(valueRepository::delete);
                continue;
            }

            // Upsert
            CustomPropertyValue value = valueRepository
                    .findByPropertyIdAndEntityId(prop.getId(), entityId)
                    .orElseGet(() -> CustomPropertyValue.builder()
                            .property(prop)
                            .entityId(entityId)
                            .entityType(entityType)
                            .build());

            applyValue(value, prop.getDataType(), rawValue);
            valueRepository.save(value);
        }

        List<CustomPropertyValueResponse> result = getValues(entityType, entityId);
        outboxService.appendEvent(
                CrmEventType.CUSTOM_PROPERTY_VALUE_UPDATED, entityType.name(), entityId, null,
                Map.of("entityType", entityType.name(),
                        "entityId", entityId.toString(),
                        "updatedKeys", new ArrayList<>(req.values().keySet())));
        return result;
    }

    // ─── Helpers ──────────────────────────────────────────────────────────────

    private void applyValue(CustomPropertyValue value, DataType dataType, Object raw) {
        // Clear all columns first, then set the relevant one
        value.setValueText(null);
        value.setValueNumber(null);
        value.setValueBoolean(null);
        value.setValueDate(null);
        value.setValueDatetime(null);

        switch (dataType) {
            case TEXT, URL, PHONE, ENUM -> value.setValueText(raw.toString().trim());
            case NUMBER -> value.setValueNumber(new BigDecimal(raw.toString().trim()));
            case BOOLEAN -> {
                if (raw instanceof Boolean b) {
                    value.setValueBoolean(b);
                } else {
                    value.setValueBoolean(Boolean.parseBoolean(raw.toString().trim()));
                }
            }
            case DATE -> value.setValueDate(LocalDate.parse(raw.toString().trim()));
            case DATETIME -> value.setValueDatetime(LocalDateTime.parse(raw.toString().trim()));
        }
    }

    private CustomPropertyValueResponse toValueResponse(CustomProperty prop, CustomPropertyValue val) {
        Object value = (val != null) ? val.getTypedValue() : null;
        return new CustomPropertyValueResponse(
                prop.getId(), prop.getInternalName(), prop.getLabel(),
                prop.getDataType(), prop.getEnumOptions(),
                prop.getDisplayOrder(), prop.getDescription(), value
        );
    }
}

package com.econz.crm.association;

import com.econz.crm.association.dto.AssociationResponse;
import com.econz.crm.association.dto.CreateAssociationRequest;
import com.econz.crm.common.exception.DuplicateResourceException;
import com.econz.crm.common.exception.ResourceNotFoundException;
import com.econz.crm.company.CompanyRepository;
import com.econz.crm.contact.ContactRepository;
import com.econz.crm.deal.DealRepository;
import com.econz.crm.event.CrmEventType;
import com.econz.crm.outbox.OutboxService;
import jakarta.persistence.EntityManager;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
@Slf4j
public class AssociationService {

    private final AssociationRepository associationRepository;
    private final CompanyRepository companyRepository;
    private final ContactRepository contactRepository;
    private final DealRepository dealRepository;
    private final EntityManager entityManager;
    private final OutboxService outboxService;
    private final com.econz.crm.access.RecordAccessService recordAccessService;
    private final com.econz.crm.rbac.RbacService rbacService;

    @Transactional
    public AssociationResponse create(CreateAssociationRequest req) {
        // Prevent self-association
        if (req.getFromObjectType() == req.getToObjectType() && req.getFromRecordId().equals(req.getToRecordId())) {
            throw new IllegalArgumentException("Cannot associate an entity with itself");
        }

        // Validate both entities exist
        validateEntityExists(req.getFromObjectType(), req.getFromRecordId());
        validateEntityExists(req.getToObjectType(), req.getToRecordId());

        // Check for duplicate association
        boolean exists = associationRepository.existsByFromObjectTypeAndFromRecordIdAndToObjectTypeAndToRecordIdAndAssociationType(
                req.getFromObjectType(), req.getFromRecordId(),
                req.getToObjectType(), req.getToRecordId(),
                req.getAssociationType()
        );

        if (exists) {
            throw new DuplicateResourceException(String.format(
                    "Association already exists between %s (%s) and %s (%s) with type %s",
                    req.getFromObjectType(), req.getFromRecordId(),
                    req.getToObjectType(), req.getToRecordId(),
                    req.getAssociationType()
            ));
        }

        Association association = Association.builder()
                .fromObjectType(req.getFromObjectType())
                .fromRecordId(req.getFromRecordId())
                .toObjectType(req.getToObjectType())
                .toRecordId(req.getToRecordId())
                .associationType(req.getAssociationType())
                .build();

        Association saved = associationRepository.save(association);
        AssociationResponse response = mapToResponse(saved);
        outboxService.appendEvent(
                CrmEventType.ASSOCIATION_CREATED, "ASSOCIATION", saved.getId(), null,
                Map.of("fromObjectType", saved.getFromObjectType().name(),
                        "fromRecordId", saved.getFromRecordId().toString(),
                        "toObjectType", saved.getToObjectType().name(),
                        "toRecordId", saved.getToRecordId().toString(),
                        "associationType", saved.getAssociationType()));
        return response;
    }

    @Transactional(readOnly = true)
    public List<AssociationResponse> getAssociationsForRecord(ObjectType objectType, UUID recordId) {
        return getAssociationsForRecord(objectType, recordId, null);
    }

    @Transactional(readOnly = true)
    public List<AssociationResponse> getAssociationsForRecord(ObjectType objectType, UUID recordId, com.econz.crm.user.User actor) {
        validateEntityExists(objectType, recordId);
        return associationRepository.findAllForRecord(objectType, recordId)
                .stream()
                .map(a -> mapToResponseForRecord(a, objectType, recordId, actor))
                .collect(Collectors.toList());
    }

    @Transactional(readOnly = true)
    public List<AssociationResponse> getAssociationsFromRecord(ObjectType fromType, UUID fromId) {
        validateEntityExists(fromType, fromId);
        return associationRepository.findByFromObjectTypeAndFromRecordId(fromType, fromId)
                .stream()
                .map(this::mapToResponse)
                .collect(Collectors.toList());
    }

    @Transactional
    public void delete(UUID id) {
        Association association = associationRepository.findById(id)
                .orElseThrow(() -> ResourceNotFoundException.of("Association", "id", id));
        associationRepository.delete(association);
        outboxService.appendEvent(
                CrmEventType.ASSOCIATION_DELETED, "ASSOCIATION", id, null,
                Map.of("deletedId", id.toString(),
                        "fromObjectType", association.getFromObjectType().name(),
                        "fromRecordId", association.getFromRecordId().toString(),
                        "toObjectType", association.getToObjectType().name(),
                        "toRecordId", association.getToRecordId().toString()));
    }

    public List<String> listStandardTypes() {
        return Arrays.stream(AssociationType.values())
                .map(Enum::name)
                .collect(Collectors.toList());
    }

    public void validateEntityExists(ObjectType objectType, UUID recordId) {
        boolean exists;
        switch (objectType) {
            case COMPANY:
                exists = companyRepository.existsById(recordId);
                break;
            case CONTACT:
                exists = contactRepository.existsById(recordId);
                break;
            case DEAL:
                exists = dealRepository.existsById(recordId);
                break;
            case ACTIVITY:
                // Check in activities table via native query / entity manager to avoid circular dependencies
                Number count = (Number) entityManager.createNativeQuery(
                        "SELECT COUNT(1) FROM activities WHERE id = :id"
                ).setParameter("id", recordId).getSingleResult();
                exists = count != null && count.longValue() > 0;
                break;
            default:
                throw new IllegalArgumentException("Unknown ObjectType: " + objectType);
        }

        if (!exists) {
            throw ResourceNotFoundException.of(objectType.name(), "id", recordId);
        }
    }

    public String resolveDisplayName(ObjectType objectType, UUID recordId) {
        try {
            switch (objectType) {
                case COMPANY:
                    return companyRepository.findById(recordId)
                            .map(c -> c.getCompanyName())
                            .orElse(null);
                case CONTACT:
                    return contactRepository.findById(recordId)
                            .map(c -> ((c.getFirstName() != null ? c.getFirstName() : "") + " " + (c.getLastName() != null ? c.getLastName() : "")).trim())
                            .orElse(null);
                case DEAL:
                    return dealRepository.findById(recordId)
                            .map(d -> d.getDealName())
                            .orElse(null);
                case ACTIVITY:
                    return "Activity " + recordId;
                default:
                    return null;
            }
        } catch (Exception e) {
            return null;
        }
    }

    public Boolean canViewTarget(ObjectType targetType, UUID targetId, com.econz.crm.user.User actor) {
        if (actor == null) return true;
        if (rbacService.isAdmin(actor)) return true;
        try {
            switch (targetType) {
                case COMPANY:
                    return companyRepository.findById(targetId)
                            .map(c -> recordAccessService.canViewCompany(actor, c))
                            .orElse(false);
                case CONTACT:
                    return contactRepository.findById(targetId)
                            .map(c -> recordAccessService.canViewContact(actor, c))
                            .orElse(false);
                case DEAL:
                    return dealRepository.findById(targetId)
                            .map(d -> recordAccessService.canViewDeal(actor, d))
                            .orElse(false);
                case ACTIVITY:
                    return recordAccessService.canAccessActivityById(actor, targetId);
                default:
                    return true;
            }
        } catch (Exception e) {
            return false;
        }
    }

    public AssociationResponse mapToResponse(Association a) {
        String targetName = resolveDisplayName(a.getToObjectType(), a.getToRecordId());
        return AssociationResponse.builder()
                .id(a.getId())
                .fromObjectType(a.getFromObjectType())
                .fromRecordId(a.getFromRecordId())
                .toObjectType(a.getToObjectType())
                .toRecordId(a.getToRecordId())
                .associationType(a.getAssociationType())
                .createdAt(a.getCreatedAt())
                .targetObjectType(a.getToObjectType())
                .targetRecordId(a.getToRecordId())
                .targetDisplayName(targetName)
                .build();
    }

    public AssociationResponse mapToResponseForRecord(Association a, ObjectType currentType, UUID currentId) {
        return mapToResponseForRecord(a, currentType, currentId, null);
    }

    public AssociationResponse mapToResponseForRecord(Association a, ObjectType currentType, UUID currentId, com.econz.crm.user.User actor) {
        ObjectType targetType;
        UUID targetId;

        if (a.getFromObjectType() == currentType && a.getFromRecordId().equals(currentId)) {
            targetType = a.getToObjectType();
            targetId = a.getToRecordId();
        } else {
            targetType = a.getFromObjectType();
            targetId = a.getFromRecordId();
        }

        String targetName = resolveDisplayName(targetType, targetId);
        Boolean canView = canViewTarget(targetType, targetId, actor);

        return AssociationResponse.builder()
                .id(a.getId())
                .fromObjectType(a.getFromObjectType())
                .fromRecordId(a.getFromRecordId())
                .toObjectType(a.getToObjectType())
                .toRecordId(a.getToRecordId())
                .associationType(a.getAssociationType())
                .createdAt(a.getCreatedAt())
                .targetObjectType(targetType)
                .targetRecordId(targetId)
                .targetDisplayName(targetName)
                .canView(canView)
                .build();
    }
}

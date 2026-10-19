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
    private final com.econz.crm.audit.AuditLogService auditLogService;

    @Transactional
    public AssociationResponse create(CreateAssociationRequest req) {
        return create(req, null);
    }

    @Transactional
    public AssociationResponse create(CreateAssociationRequest req, com.econz.crm.user.User actor) {
        // Prevent self-association
        if (req.getFromObjectType() == req.getToObjectType() && req.getFromRecordId().equals(req.getToRecordId())) {
            throw new IllegalArgumentException("Cannot associate an entity with itself");
        }

        // Validate both entities exist
        validateEntityExists(req.getFromObjectType(), req.getFromRecordId());
        validateEntityExists(req.getToObjectType(), req.getToRecordId());
        requireCanViewBoth(actor, req.getFromObjectType(), req.getFromRecordId(), req.getToObjectType(), req.getToRecordId());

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
        auditLogService.log(actor, "ASSOCIATION_CREATED", "ASSOCIATION", saved.getId(),
                "Linked " + saved.getFromObjectType() + " \"" + safeName(saved.getFromObjectType(), saved.getFromRecordId())
                        + "\" to " + saved.getToObjectType() + " \"" + safeName(saved.getToObjectType(), saved.getToRecordId()) + "\"",
                null,
                Map.of("fromObjectType", saved.getFromObjectType().name(), "fromRecordId", saved.getFromRecordId().toString(),
                        "toObjectType", saved.getToObjectType().name(), "toRecordId", saved.getToRecordId().toString(),
                        "associationType", saved.getAssociationType()),
                null);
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
        delete(id, null);
    }

    @Transactional
    public void delete(UUID id, com.econz.crm.user.User actor) {
        Association association = associationRepository.findById(id)
                .orElseThrow(() -> ResourceNotFoundException.of("Association", "id", id));
        requireCanViewBoth(actor, association.getFromObjectType(), association.getFromRecordId(),
                association.getToObjectType(), association.getToRecordId());
        associationRepository.delete(association);
        outboxService.appendEvent(
                CrmEventType.ASSOCIATION_DELETED, "ASSOCIATION", id, null,
                Map.of("deletedId", id.toString(),
                        "fromObjectType", association.getFromObjectType().name(),
                        "fromRecordId", association.getFromRecordId().toString(),
                        "toObjectType", association.getToObjectType().name(),
                        "toRecordId", association.getToRecordId().toString()));
        auditLogService.log(actor, "ASSOCIATION_DELETED", "ASSOCIATION", id,
                "Unlinked " + association.getFromObjectType() + " \"" + safeName(association.getFromObjectType(), association.getFromRecordId())
                        + "\" from " + association.getToObjectType() + " \"" + safeName(association.getToObjectType(), association.getToRecordId()) + "\"",
                Map.of("fromObjectType", association.getFromObjectType().name(), "fromRecordId", association.getFromRecordId().toString(),
                        "toObjectType", association.getToObjectType().name(), "toRecordId", association.getToRecordId().toString()),
                null, null);
    }

    /** A user may only link or unlink records they can see themselves (a null actor is an internal call). */
    private void requireCanViewBoth(com.econz.crm.user.User actor, ObjectType fromType, UUID fromId, ObjectType toType, UUID toId) {
        if (actor == null) return;
        if (!canViewTarget(fromType, fromId, actor) || !canViewTarget(toType, toId, actor)) {
            throw new com.econz.crm.common.exception.ForbiddenException("You do not have access to one of these records.");
        }
    }

    /** Display name for audit descriptions; never throws (the record may already be gone). */
    private String safeName(ObjectType type, UUID id) {
        try {
            String n = resolveDisplayName(type, id);
            return n != null && !n.isBlank() ? n : id.toString();
        } catch (Exception e) {
            return id.toString();
        }
    }

    public List<String> listStandardTypes() {
        return Arrays.stream(AssociationType.values())
                .map(Enum::name)
                .collect(Collectors.toList());
    }

    public void validateEntityExists(ObjectType objectType, UUID recordId) {
        boolean exists = switch (objectType) {
            case COMPANY -> companyRepository.existsById(recordId);
            case CONTACT -> contactRepository.existsById(recordId);
            case DEAL -> dealRepository.existsById(recordId);
            case ACTIVITY -> {
                // Check in activities table via native query / entity manager to avoid circular dependencies
                Number count = (Number) entityManager.createNativeQuery(
                        "SELECT COUNT(1) FROM activities WHERE id = :id"
                ).setParameter("id", recordId).getSingleResult();
                yield count != null && count.longValue() > 0;
            }
            default -> throw new IllegalArgumentException("Unknown ObjectType: " + objectType);
        };

        if (!exists) {
            throw ResourceNotFoundException.of(objectType.name(), "id", recordId);
        }
    }

    public String resolveDisplayName(ObjectType objectType, UUID recordId) {
        try {
            return switch (objectType) {
                case COMPANY -> companyRepository.findById(recordId)
                        .map(c -> c.getCompanyName())
                        .orElse(null);
                case CONTACT -> contactRepository.findById(recordId)
                        .map(c -> ((c.getFirstName() != null ? c.getFirstName() : "") + " " + (c.getLastName() != null ? c.getLastName() : "")).trim())
                        .orElse(null);
                case DEAL -> dealRepository.findById(recordId)
                        .map(d -> d.getDealName())
                        .orElse(null);
                case ACTIVITY -> "Activity " + recordId;
                default -> null;
            };
        } catch (Exception e) {
            return null;
        }
    }

    public Boolean canViewTarget(ObjectType targetType, UUID targetId, com.econz.crm.user.User actor) {
        if (actor == null) return true;
        if (rbacService.isAdmin(actor)) return true;
        try {
            return switch (targetType) {
                case COMPANY -> companyRepository.findById(targetId)
                        .map(c -> recordAccessService.canViewCompany(actor, c))
                        .orElse(false);
                case CONTACT -> contactRepository.findById(targetId)
                        .map(c -> recordAccessService.canViewContact(actor, c))
                        .orElse(false);
                case DEAL -> dealRepository.findById(targetId)
                        .map(d -> recordAccessService.canViewDeal(actor, d))
                        .orElse(false);
                case ACTIVITY -> recordAccessService.canAccessActivityById(actor, targetId);
                default -> true;
            };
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

package com.econz.crm.audit;

import com.econz.crm.audit.dto.AuditLogDto;
import com.econz.crm.user.User;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import jakarta.persistence.criteria.Predicate;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
@RequiredArgsConstructor
@Slf4j
public class AuditLogService {

    private final AuditLogRepository auditLogRepository;
    private final ObjectMapper objectMapper;

    /**
     * Records an audit log entry. Does not throw exceptions that would abort the main business operation.
     */
    @Transactional
    public void log(User actor, String action, String objectType, UUID recordId,
                    String description, Object beforeData, Object afterData, Map<String, Object> metadata) {
        try {
            String beforeJson = serializeSanitized(beforeData);
            String afterJson = serializeSanitized(afterData);
            String metaJson = serializeSanitized(metadata);

            AuditLog logEntry = AuditLog.builder()
                    .actor(actor)
                    .action(action)
                    .objectType(objectType)
                    .recordId(recordId)
                    .description(description)
                    .beforeData(beforeJson)
                    .afterData(afterJson)
                    .metadata(metaJson)
                    .build();

            auditLogRepository.save(logEntry);
        } catch (Exception e) {
            log.warn("Failed to record audit log: action={} type={} recordId={}", action, objectType, recordId, e);
        }
    }

    /** An entry of the request trail ({@link AuditTrailInterceptor}): also where it came from. Never breaks the request. */
    @Transactional
    public void logRequest(User actor, String action, String objectType, UUID recordId, String description,
                           Map<String, Object> metadata, String ipAddress, String userAgent) {
        try {
            auditLogRepository.save(AuditLog.builder()
                    .actor(actor).action(action).objectType(objectType).recordId(recordId).description(description)
                    .metadata(serializeSanitized(metadata)).ipAddress(ipAddress).userAgent(userAgent)
                    .build());
        } catch (Exception e) {
            log.warn("Failed to record the request trail: action={} type={}", action, objectType, e);
        }
    }

    /** How long entries are kept; 0 or less keeps them for ever. */
    @org.springframework.beans.factory.annotation.Value("${app.audit.retention-months:12}")
    private int retentionMonths = 12;

    /** Removes entries older than the retention period and records that it did. Returns how many were removed. */
    @Transactional
    public int purgeExpired() {
        if (retentionMonths <= 0) return 0;
        int removed = auditLogRepository.deleteOlderThan(LocalDateTime.now().minusMonths(retentionMonths));
        if (removed > 0) {
            log.info("Removed {} audit log entries older than {} months", removed, retentionMonths);
            log(null, "AUDIT_LOG_PURGED", "SYSTEM", null,
                    "Removed " + removed + " audit log entries older than " + retentionMonths + " months", null, null, null);
        }
        return removed;
    }

    @Transactional(readOnly = true)
    public Page<AuditLogDto> getAuditLogs(
            LocalDateTime from,
            LocalDateTime to,
            UUID actorId,
            String action,
            String objectType,
            UUID recordId,
            String search,
            Pageable pageable) {

        Specification<AuditLog> spec = (root, query, cb) -> {
            List<Predicate> predicates = new ArrayList<>();

            if (from != null) {
                predicates.add(cb.greaterThanOrEqualTo(root.get("createdAt"), from));
            }
            if (to != null) {
                predicates.add(cb.lessThanOrEqualTo(root.get("createdAt"), to));
            }
            if (actorId != null) {
                predicates.add(cb.equal(root.get("actor").get("id"), actorId));
            }
            if (action != null && !action.isBlank()) {
                predicates.add(cb.equal(cb.lower(root.get("action")), action.toLowerCase().trim()));
            }
            if (objectType != null && !objectType.isBlank()) {
                predicates.add(cb.equal(cb.lower(root.get("objectType")), objectType.toLowerCase().trim()));
            }
            if (recordId != null) {
                predicates.add(cb.equal(root.get("recordId"), recordId));
            }
            if (search != null && !search.isBlank()) {
                String pattern = "%" + search.toLowerCase().trim() + "%";
                predicates.add(cb.like(cb.lower(root.get("description")), pattern));
            }

            return predicates.isEmpty() ? cb.conjunction() : cb.and(predicates.toArray(new Predicate[0]));
        };

        return auditLogRepository.findAll(spec, pageable).map(this::toDto);
    }

    private String serializeSanitized(Object obj) {
        if (obj == null) return null;
        if (obj instanceof String s) return s;
        try {
            return objectMapper.writeValueAsString(obj);
        } catch (Exception e) {
            return null;
        }
    }

    private AuditLogDto toDto(AuditLog a) {
        return new AuditLogDto(
                a.getId(),
                a.getActor() != null ? a.getActor().getId() : null,
                a.getActor() != null ? a.getActor().getDisplayName() : "System",
                a.getActor() != null ? a.getActor().getEmail() : null,
                a.getAction(),
                a.getObjectType(),
                a.getRecordId(),
                a.getDescription(),
                a.getBeforeData(),
                a.getAfterData(),
                a.getMetadata(),
                a.getIpAddress(),
                a.getUserAgent(),
                a.getCreatedAt() != null ? a.getCreatedAt().toInstant(ZoneOffset.UTC) : null
        );
    }
}

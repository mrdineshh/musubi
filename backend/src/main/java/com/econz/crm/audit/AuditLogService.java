package com.econz.crm.audit;

import jakarta.persistence.criteria.CriteriaBuilder;
import jakarta.persistence.criteria.JoinType;
import jakarta.persistence.criteria.Root;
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
import java.util.*;

@Service
@RequiredArgsConstructor
@Slf4j
public class AuditLogService {

    private final AuditLogRepository auditLogRepository;
    private final ObjectMapper objectMapper;
    private final AuditNames auditNames;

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
            Collection<String> kinds,
            Pageable pageable) {

        // A search for a name also finds what was done to the record with that name.
        Set<UUID> namedRecords = search == null || search.isBlank() ? Set.of() : auditNames.idsNamed(search);
        Set<String> types = typeVariants(objectType);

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
            if (!types.isEmpty()) {
                predicates.add(cb.lower(root.get("objectType")).in(types));
            }
            Predicate inKinds = kindPredicate(root, cb, kinds);
            if (inKinds != null) predicates.add(inKinds);
            if (recordId != null) {
                predicates.add(cb.equal(root.get("recordId"), recordId));
            }
            if (search != null && !search.isBlank()) {
                String pattern = "%" + search.toLowerCase().trim().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%";
                var actor = root.join("actor", JoinType.LEFT);
                List<Predicate> any = new ArrayList<>();
                any.add(cb.like(cb.lower(root.get("description")), pattern, '\\'));
                any.add(cb.like(cb.lower(actor.get("name")), pattern, '\\'));
                any.add(cb.like(cb.lower(actor.get("email")), pattern, '\\'));
                if (!namedRecords.isEmpty()) any.add(root.get("recordId").in(namedRecords));
                predicates.add(cb.or(any.toArray(new Predicate[0])));
            }

            return predicates.isEmpty() ? cb.conjunction() : cb.and(predicates.toArray(new Predicate[0]));
        };

        Page<AuditLog> page = auditLogRepository.findAll(spec, pageable);

        // The names behind every id on this page, read together.
        Set<UUID> ids = new LinkedHashSet<>();
        for (AuditLog a : page.getContent()) {
            if (a.getRecordId() != null) ids.add(a.getRecordId());
            ids.addAll(AuditNarrator.idsIn((a.getDescription() == null ? "" : a.getDescription()) + " " + (a.getMetadata() == null ? "" : a.getMetadata())));
        }
        Map<UUID, AuditNarrator.Named> names = auditNames.namesOf(ids);
        return page.map(a -> toDto(a, names));
    }

    /** What "Contact" in the filter stands for in the log: the type is written as CONTACT by services and CONTACTS by the request trail. */
    static Set<String> typeVariants(String type) {
        if (type == null || type.isBlank()) return Set.of();
        String t = type.toLowerCase().trim();
        Set<String> out = new HashSet<>(Set.of(t, t + "s"));
        if (t.endsWith("y")) out.add(t.substring(0, t.length() - 1) + "ies");
        return out;
    }

    /** The "what" chips: an entry belongs to the group its action name says (see {@link AuditNarrator#groupOf}). */
    private static Predicate kindPredicate(Root<AuditLog> root, CriteriaBuilder cb, Collection<String> kinds) {
        if (kinds == null || kinds.isEmpty()) return null;
        Set<AuditNarrator.Group> wanted = EnumSet.noneOf(AuditNarrator.Group.class);
        for (String k : kinds) {
            try { wanted.add(AuditNarrator.Group.valueOf(k.trim().toUpperCase())); } catch (IllegalArgumentException ignored) { /* unknown chip */ }
        }
        if (wanted.isEmpty() || wanted.size() == AuditNarrator.Group.values().length) return null;
        List<Predicate> any = new ArrayList<>();
        for (AuditNarrator.Group g : wanted) any.add(group(root, cb, g));
        return cb.or(any.toArray(new Predicate[0]));
    }

    private static Predicate group(Root<AuditLog> root, CriteriaBuilder cb, AuditNarrator.Group group) {
        var action = root.<String>get("action");
        if (group == AuditNarrator.Group.CHANGES) {
            // everything that is not in one of the other groups
            return cb.not(cb.or(group(root, cb, AuditNarrator.Group.OPENED), group(root, cb, AuditNarrator.Group.SYSTEM),
                    group(root, cb, AuditNarrator.Group.REQUESTS), group(root, cb, AuditNarrator.Group.ACCESS)));
        }
        List<String> exact = group == AuditNarrator.Group.OPENED ? AuditNarrator.OPENED_ACTIONS
                : group == AuditNarrator.Group.SYSTEM ? AuditNarrator.SYSTEM_ACTIONS : List.of();
        List<String> prefixes = group == AuditNarrator.Group.SYSTEM ? AuditNarrator.SYSTEM_PREFIXES
                : group == AuditNarrator.Group.REQUESTS ? AuditNarrator.REQUEST_PREFIXES
                : group == AuditNarrator.Group.ACCESS ? AuditNarrator.ACCESS_PREFIXES : List.of();
        List<Predicate> any = new ArrayList<>();
        if (!exact.isEmpty()) any.add(action.in(exact));
        for (String p : prefixes) any.add(cb.like(action, p.replace("_", "\\_") + "%", '\\'));
        return cb.or(any.toArray(new Predicate[0]));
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

    private AuditLogDto toDto(AuditLog a, Map<UUID, AuditNarrator.Named> names) {
        AuditNarrator.Story story = AuditNarrator.tell(a.getAction(), a.getObjectType(), a.getRecordId(), a.getDescription(),
                a.getMetadata(), names::get);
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
                a.getCreatedAt() != null ? a.getCreatedAt().toInstant(ZoneOffset.UTC) : null,
                story.kind(), story.tone(), story.group().name(), story.summary(),
                story.targetType(), story.targetName(), story.route()
        );
    }
}

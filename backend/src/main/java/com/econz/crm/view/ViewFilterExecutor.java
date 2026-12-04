package com.econz.crm.view;

import com.econz.crm.campaign.CampaignContact;
import com.econz.crm.contract.Contract;
import com.econz.crm.contract.ContractKind;
import com.econz.crm.contract.ContractStatus;
import com.econz.crm.campaign.EmailSuppression;
import com.econz.crm.company.Company;
import com.econz.crm.property.CustomProperty;
import com.econz.crm.property.CustomPropertyRepository;
import com.econz.crm.property.CustomPropertyValue;
import com.econz.crm.property.EntityType;
import com.econz.crm.team.Team;
import com.econz.crm.user.User;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.persistence.criteria.*;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.*;

/**
 * Translates a SavedView's persisted filter groups into a JPA Specification.
 *
 * Architecture:
 *   The caller ANDs the returned Specification with the existing
 *   visibility-scoped predicates. The view predicate can only NARROW
 *   the result set — it can never widen record access.
 *
 * Group logic:
 *   Conditions within one group are ANDed.
 *   Groups are ORed together.
 *
 * Custom properties (property_key starts with "__cp_") use an EXISTS subquery
 * against custom_property_values so they do not cause a Cartesian product.
 *
 * System sentinels:
 *   __CURRENT_USER_OWNER__ → owner.id = actorId
 *   __UNASSIGNED_OWNER__   → owner IS NULL
 *   __UNASSIGNED_TEAM__    → assignedTeam IS NULL
 *
 * Campaign conditions (contacts only, each an EXISTS subquery so rows never multiply):
 *   __campaign__        is_in / is_not_in  value = campaign id: member (or not) of that campaign
 *   __campaign_any__    in_any / in_none:  member of at least one campaign, or of none
 *   __campaign_unsub__  unsubscribed / subscribed: the contact's address has opted out of campaign email, or not
 *
 * Contract conditions (companies only, EXISTS subqueries; cancelled contracts never count):
 *   __contract_any__    has_contract / no_contract: any contract at all;
 *                       has_active_order / no_active_order: a completed order whose term has not ended
 *   __contract_status__ has_status / no_status   value = ContractStatus name
 *   __contract_kind__   has_kind / no_kind       value = ORDER or NDA
 */
@Component
@RequiredArgsConstructor
@Slf4j
public class ViewFilterExecutor {

    private final CustomPropertyRepository customPropertyRepository;
    private final ObjectMapper objectMapper;

    /** Fields reported as invalid (missing custom property) in the last build call. */
    private final ThreadLocal<List<String>> invalidFilters = ThreadLocal.withInitial(ArrayList::new);

    // ─── Public API ────────────────────────────────────────────────────────────

    /**
     * Builds a Specification for the given view and actor.
     * Returns Specification.where(null) (always-true) if the view has no filter groups.
     *
     * @param view       the saved view whose filters to apply
     * @param objectType "COMPANY", "CONTACT", or "DEAL"
     * @param actorId    the authenticated user's UUID (for sentinel resolution)
     * @return a JPA Specification to AND into the existing visibility-scoped query
     */
    public <T> Specification<T> buildSpec(SavedView view, String objectType, UUID actorId) {
        invalidFilters.get().clear();

        List<SavedViewFilterGroup> groups = view != null ? view.getFilterGroups() : null;
        if (groups == null || groups.isEmpty()) {
            return Specification.unrestricted();
        }

        return (root, query, cb) -> {
            List<Predicate> groupPredicates = new ArrayList<>();
            for (SavedViewFilterGroup group : groups) {
                List<Predicate> condPredicates = buildGroupPredicates(group, root, query, cb, objectType, actorId);
                if (!condPredicates.isEmpty()) {
                    groupPredicates.add(cb.and(condPredicates.toArray(new Predicate[0])));
                }
            }
            if (groupPredicates.isEmpty()) {
                return cb.conjunction();
            }
            return cb.or(groupPredicates.toArray(new Predicate[0]));
        };
    }

    /** Returns field names that referenced a deleted / missing custom property. */
    public List<String> getInvalidFilters() {
        return Collections.unmodifiableList(new ArrayList<>(invalidFilters.get()));
    }

    // ─── Group → Predicate list ────────────────────────────────────────────────

    private <T> List<Predicate> buildGroupPredicates(
            SavedViewFilterGroup group, Root<T> root, CriteriaQuery<?> query,
            CriteriaBuilder cb, String objectType, UUID actorId) {

        List<Predicate> predicates = new ArrayList<>();
        if (group.getFilters() == null) return predicates;

        for (SavedViewFilter filter : group.getFilters()) {
            try {
                Predicate p = buildSinglePredicate(filter, root, query, cb, objectType, actorId);
                if (p != null) predicates.add(p);
            } catch (Exception e) {
                log.warn("ViewFilterExecutor: skipping invalid filter [{}] op=[{}] val=[{}]: {}",
                        filter.getPropertyKey(), filter.getOperator(), filter.getValue(), e.getMessage());
                invalidFilters.get().add(filter.getPropertyKey());
            }
        }
        return predicates;
    }

    // ─── Single condition → Predicate ──────────────────────────────────────────

    private <T> Predicate buildSinglePredicate(
            SavedViewFilter filter, Root<T> root, CriteriaQuery<?> query,
            CriteriaBuilder cb, String objectType, UUID actorId) {

        String key = filter.getPropertyKey();
        String op  = filter.getOperator() != null ? filter.getOperator().trim().toLowerCase() : "equals";

        // ── System sentinels ──
        if ("__CURRENT_USER_OWNER__".equals(key)) {
            String ownerField = "DEAL".equalsIgnoreCase(objectType) ? "dealOwner" : "owner";
            return cb.equal(root.get(ownerField).get("id"), actorId);
        }
        if ("__UNASSIGNED_OWNER__".equals(key)) {
            String ownerField = "DEAL".equalsIgnoreCase(objectType) ? "dealOwner" : "owner";
            return cb.isNull(root.get(ownerField));
        }
        if ("__UNASSIGNED_TEAM__".equals(key)) {
            return cb.isNull(root.get("assignedTeam"));
        }

        // ── Campaign conditions ──
        if (key.startsWith("__campaign")) {
            if (!"CONTACT".equalsIgnoreCase(objectType)) return null;
            return buildCampaignPredicate(key, op, filter.getValue(), root, query, cb);
        }

        // ── Contract conditions ──
        if (key.startsWith("__contract_")) {
            if (!"COMPANY".equalsIgnoreCase(objectType)) return null;
            return buildContractPredicate(key, op, filter.getValue(), root, query, cb);
        }

        // ── Custom property (starts with __cp_) ──
        if (key.startsWith("__cp_")) {
            String internalName = key.substring(5);
            return buildCustomPropertyPredicate(internalName, op, filter.getValue(),
                    root, query, cb, objectType);
        }

        // ── Standard entity field ──
        String normalizedField = normalizeFieldName(objectType, key);
        return buildStandardPredicate(normalizedField, op, filter.getValue(), root, cb, objectType, actorId);
    }

    // ─── Contract conditions (companies) ───────────────────────────────────────

    private <T> Predicate buildContractPredicate(String key, String op, String rawValue,
                                                 Root<T> root, CriteriaQuery<?> query, CriteriaBuilder cb) {
        switch (key) {
            case "__contract_any__" -> {
                return switch (op) {
                    case "has_contract" -> cb.exists(contractsOf(root, query, cb, null, null, false));
                    case "no_contract" -> cb.not(cb.exists(contractsOf(root, query, cb, null, null, false)));
                    case "has_active_order" -> cb.exists(contractsOf(root, query, cb, ContractStatus.COMPLETED, ContractKind.ORDER, true));
                    case "no_active_order" -> cb.not(cb.exists(contractsOf(root, query, cb, ContractStatus.COMPLETED, ContractKind.ORDER, true)));
                    default -> throw new IllegalArgumentException("Unsupported contract operator: " + op);
                };
            }
            case "__contract_status__" -> {
                ContractStatus status = ContractStatus.valueOf(clean(rawValue).toUpperCase());
                Predicate has = cb.exists(contractsOf(root, query, cb, status, null, false));
                return switch (op) {
                    case "has_status", "is", "equals" -> has;
                    case "no_status", "is_not", "not_equals" -> cb.not(has);
                    default -> throw new IllegalArgumentException("Unsupported contract operator: " + op);
                };
            }
            case "__contract_kind__" -> {
                ContractKind kind = ContractKind.valueOf(clean(rawValue).toUpperCase());
                Predicate has = cb.exists(contractsOf(root, query, cb, null, kind, false));
                return switch (op) {
                    case "has_kind", "is", "equals" -> has;
                    case "no_kind", "is_not", "not_equals" -> cb.not(has);
                    default -> throw new IllegalArgumentException("Unsupported contract operator: " + op);
                };
            }
            default -> throw new IllegalArgumentException("Unknown contract condition: " + key);
        }
    }

    /**
     * The company's contracts, never the cancelled ones; narrowed to a status and/or kind when given.
     * {@code running}: only those whose term has not ended (no end date, or ending today or later).
     */
    private <T> Subquery<UUID> contractsOf(Root<T> root, CriteriaQuery<?> query, CriteriaBuilder cb,
                                           ContractStatus status, ContractKind kind, boolean running) {
        Subquery<UUID> sub = query.subquery(UUID.class);
        Root<Contract> c = sub.from(Contract.class);
        List<Predicate> where = new ArrayList<>();
        where.add(cb.equal(c.get("company").get("id"), root.get("id")));
        where.add(cb.notEqual(c.get("status"), ContractStatus.CANCELLED));
        if (status != null) where.add(cb.equal(c.get("status"), status));
        if (kind != null) where.add(cb.equal(c.get("kind"), kind));
        if (running) {
            where.add(cb.or(cb.isNull(c.get("endDate")),
                    cb.greaterThanOrEqualTo(c.<LocalDate>get("endDate"), LocalDate.now())));
        }
        sub.select(c.<UUID>get("id")).where(where.toArray(new Predicate[0]));
        return sub;
    }

    // ─── Campaign conditions (contacts) ────────────────────────────────────────

    private <T> Predicate buildCampaignPredicate(String key, String op, String rawValue,
                                                 Root<T> root, CriteriaQuery<?> query, CriteriaBuilder cb) {
        switch (key) {
            case "__campaign__" -> {
                UUID campaignId = UUID.fromString(clean(rawValue));
                Predicate member = cb.exists(memberOf(root, query, cb, campaignId));
                return switch (op) {
                    case "is_in", "is", "equals" -> member;
                    case "is_not_in", "is_not", "not_equals" -> cb.not(member);
                    default -> throw new IllegalArgumentException("Unsupported campaign operator: " + op);
                };
            }
            case "__campaign_any__" -> {
                Predicate member = cb.exists(memberOf(root, query, cb, null));
                return switch (op) {
                    case "in_any" -> member;
                    case "in_none" -> cb.not(member);
                    default -> throw new IllegalArgumentException("Unsupported campaign operator: " + op);
                };
            }
            case "__campaign_unsub__" -> {
                Subquery<String> sub = query.subquery(String.class);
                Root<EmailSuppression> s = sub.from(EmailSuppression.class);
                sub.select(s.<String>get("email")).where(cb.equal(s.<String>get("email"), cb.lower(root.<String>get("email"))));
                Predicate gone = cb.exists(sub);
                return switch (op) {
                    case "unsubscribed" -> gone;
                    case "subscribed" -> cb.not(gone);
                    default -> throw new IllegalArgumentException("Unsupported campaign operator: " + op);
                };
            }
            default -> throw new IllegalArgumentException("Unknown campaign condition: " + key);
        }
    }

    /** The audience rows of this contact, in one campaign when an id is given, in any campaign otherwise. */
    private <T> Subquery<UUID> memberOf(Root<T> root, CriteriaQuery<?> query, CriteriaBuilder cb, UUID campaignId) {
        Subquery<UUID> sub = query.subquery(UUID.class);
        Root<CampaignContact> cc = sub.from(CampaignContact.class);
        Predicate sameContact = cb.equal(cc.get("contact").get("id"), root.get("id"));
        sub.select(cc.<UUID>get("id")).where(campaignId == null ? sameContact
                : cb.and(sameContact, cb.equal(cc.get("campaign").get("id"), campaignId)));
        return sub;
    }

    // ─── Field Normalization ───────────────────────────────────────────────────

    private String normalizeFieldName(String objectType, String fieldName) {
        if (fieldName == null) return "";
        String k = fieldName.trim();
        if ("COMPANY".equalsIgnoreCase(objectType)) {
            if ("state".equalsIgnoreCase(k)) return "stateRegion";
            if ("country".equalsIgnoreCase(k)) return "countryRegion";
            if ("employees".equalsIgnoreCase(k)) return "numberOfEmployees";
            if ("revenue".equalsIgnoreCase(k)) return "annualRevenue";
            if ("company_name".equalsIgnoreCase(k)) return "companyName";
            if ("postal_code".equalsIgnoreCase(k)) return "postalCode";
            if ("company_type".equalsIgnoreCase(k)) return "companyType";
            if ("lifecycle_stage".equalsIgnoreCase(k)) return "lifecycleStage";
            if ("linkedin_company_page".equalsIgnoreCase(k)) return "linkedinCompanyPage";
            if ("last_contacted".equalsIgnoreCase(k)) return "lastContacted";
            if ("created_at".equalsIgnoreCase(k)) return "createdAt";
            if ("updated_at".equalsIgnoreCase(k)) return "updatedAt";
            if ("created_by".equalsIgnoreCase(k)) return "createdBy";
            if ("updated_by".equalsIgnoreCase(k)) return "updatedBy";
            if ("assigned_team".equalsIgnoreCase(k)) return "assignedTeam";
        } else if ("CONTACT".equalsIgnoreCase(objectType)) {
            if ("state".equalsIgnoreCase(k)) return "stateRegion";
            if ("mobile".equalsIgnoreCase(k) || "mobile_phone".equalsIgnoreCase(k)) return "mobilePhone";
            if ("title".equalsIgnoreCase(k) || "job_title".equalsIgnoreCase(k)) return "jobTitle";
            if ("first_name".equalsIgnoreCase(k)) return "firstName";
            if ("last_name".equalsIgnoreCase(k)) return "lastName";
            if ("lifecycle_stage".equalsIgnoreCase(k)) return "lifecycleStage";
            if ("lead_status".equalsIgnoreCase(k)) return "leadStatus";
            if ("postal_code".equalsIgnoreCase(k)) return "postalCode";
            if ("time_zone".equalsIgnoreCase(k)) return "timeZone";
            if ("created_at".equalsIgnoreCase(k)) return "createdAt";
            if ("updated_at".equalsIgnoreCase(k)) return "updatedAt";
            if ("created_by".equalsIgnoreCase(k)) return "createdBy";
            if ("updated_by".equalsIgnoreCase(k)) return "updatedBy";
            if ("assigned_team".equalsIgnoreCase(k)) return "assignedTeam";
        } else if ("DEAL".equalsIgnoreCase(objectType)) {
            if ("stage".equalsIgnoreCase(k) || "deal_stage".equalsIgnoreCase(k)) return "dealStage";
            if ("owner".equalsIgnoreCase(k) || "deal_owner".equalsIgnoreCase(k)) return "dealOwner";
            if ("type".equalsIgnoreCase(k) || "deal_type".equalsIgnoreCase(k)) return "dealType";
            if ("deal_name".equalsIgnoreCase(k)) return "dealName";
            if ("top_line".equalsIgnoreCase(k) || "topline".equalsIgnoreCase(k)) return "topLine";
            if ("bottom_line".equalsIgnoreCase(k) || "bottomline".equalsIgnoreCase(k)) return "bottomLine";
            if ("close_date".equalsIgnoreCase(k)) return "closeDate";
            if ("created_at".equalsIgnoreCase(k)) return "createdAt";
            if ("updated_at".equalsIgnoreCase(k)) return "updatedAt";
            if ("created_by".equalsIgnoreCase(k)) return "createdBy";
            if ("updated_by".equalsIgnoreCase(k)) return "updatedBy";
            if ("assigned_team".equalsIgnoreCase(k)) return "assignedTeam";
        }
        return k;
    }

    // ─── Standard field predicate ──────────────────────────────────────────────

    @SuppressWarnings("unchecked")
    private <T> Predicate buildStandardPredicate(
            String fieldName, String op, String rawValue,
            Root<T> root, CriteriaBuilder cb, String objectType, UUID actorId) {

        // Check for entity relationship fields (owner, dealOwner, assignedTeam, company, etc.)
        if ("owner".equalsIgnoreCase(fieldName) || "dealOwner".equalsIgnoreCase(fieldName) ||
            "assignedTeam".equalsIgnoreCase(fieldName) || "createdBy".equalsIgnoreCase(fieldName) ||
            "updatedBy".equalsIgnoreCase(fieldName) || "company".equalsIgnoreCase(fieldName)) {
            return buildEntityAssociationPredicate(fieldName, op, rawValue, root, cb, actorId);
        }

        Path<?> path = resolvePath(root, fieldName);
        return buildTypedPredicateOnPath(path, op, rawValue, cb);
    }

    // ─── Entity Association Predicate (User, Team, Company) ────────────────────

    @SuppressWarnings("unchecked")
    private <T> Predicate buildEntityAssociationPredicate(
            String fieldName, String op, String rawValue,
            Root<T> root, CriteriaBuilder cb, UUID actorId) {

        Path<?> assocPath = root.get(fieldName);
        String cleanedVal = clean(rawValue);

        switch (op) {
            case "is_known"   -> { return cb.isNotNull(assocPath); }
            case "is_unknown" -> { return cb.isNull(assocPath); }
            case "is", "equals" -> {
                if ("__ME__".equalsIgnoreCase(cleanedVal) || "__CURRENT_USER_OWNER__".equalsIgnoreCase(cleanedVal)) {
                    return cb.equal(assocPath.get("id"), actorId);
                }
                if ("__UNASSIGNED__".equalsIgnoreCase(cleanedVal) || "__UNASSIGNED_OWNER__".equalsIgnoreCase(cleanedVal)
                        || "__UNASSIGNED_TEAM__".equalsIgnoreCase(cleanedVal)) {
                    return cb.isNull(assocPath);
                }
                if (cleanedVal != null && !cleanedVal.isBlank()) {
                    try {
                        UUID uuid = UUID.fromString(cleanedVal);
                        return cb.equal(assocPath.get("id"), uuid);
                    } catch (IllegalArgumentException e) {
                        if ("company".equalsIgnoreCase(fieldName)) {
                            return cb.like(cb.lower(assocPath.get("companyName")), "%" + lower(cleanedVal) + "%");
                        }
                        return cb.disjunction();
                    }
                }
                return cb.conjunction();
            }
            case "contains" -> {
                if ("company".equalsIgnoreCase(fieldName) && cleanedVal != null && !cleanedVal.isBlank()) {
                    return cb.like(cb.lower(assocPath.get("companyName")), "%" + lower(cleanedVal) + "%");
                }
                return cb.conjunction();
            }
            case "not_contains" -> {
                if ("company".equalsIgnoreCase(fieldName) && cleanedVal != null && !cleanedVal.isBlank()) {
                    return cb.or(cb.isNull(assocPath), cb.notLike(cb.lower(assocPath.get("companyName")), "%" + lower(cleanedVal) + "%"));
                }
                return cb.conjunction();
            }
            case "is_not", "not_equals" -> {
                if ("__ME__".equalsIgnoreCase(cleanedVal) || "__CURRENT_USER_OWNER__".equalsIgnoreCase(cleanedVal)) {
                    return cb.or(cb.isNull(assocPath), cb.notEqual(assocPath.get("id"), actorId));
                }
                if ("__UNASSIGNED__".equalsIgnoreCase(cleanedVal) || "__UNASSIGNED_OWNER__".equalsIgnoreCase(cleanedVal)
                        || "__UNASSIGNED_TEAM__".equalsIgnoreCase(cleanedVal)) {
                    return cb.isNotNull(assocPath);
                }
                if (cleanedVal != null && !cleanedVal.isBlank()) {
                    try {
                        UUID uuid = UUID.fromString(cleanedVal);
                        return cb.or(cb.isNull(assocPath), cb.notEqual(assocPath.get("id"), uuid));
                    } catch (IllegalArgumentException e) {
                        if ("company".equalsIgnoreCase(fieldName)) {
                            return cb.or(cb.isNull(assocPath), cb.notLike(cb.lower(assocPath.get("companyName")), "%" + lower(cleanedVal) + "%"));
                        }
                        return cb.conjunction();
                    }
                }
                return cb.conjunction();
            }
            case "is_any_of" -> {
                List<UUID> uuids = parseUuidList(rawValue);
                if (uuids.isEmpty()) return cb.disjunction();
                return assocPath.get("id").in(uuids);
            }
            case "is_none_of" -> {
                List<UUID> uuids = parseUuidList(rawValue);
                if (uuids.isEmpty()) return cb.conjunction();
                return cb.or(cb.isNull(assocPath), cb.not(assocPath.get("id").in(uuids)));
            }
            default -> throw new IllegalArgumentException("Unknown operator for entity association: " + op);
        }
    }

    // ─── Custom property predicate (EXISTS subquery) ───────────────────────────

    @SuppressWarnings("unchecked")
    private <T> Predicate buildCustomPropertyPredicate(
            String internalName, String op, String rawValue,
            Root<T> root, CriteriaQuery<?> query,
            CriteriaBuilder cb, String objectType) {

        EntityType entityType = EntityType.valueOf(objectType.toUpperCase());
        Optional<CustomProperty> propOpt = customPropertyRepository
                .findByEntityTypeAndInternalName(entityType, internalName);

        if (propOpt.isEmpty() || !propOpt.get().isActive()) {
            invalidFilters.get().add("__cp_" + internalName);
            return null;
        }
        CustomProperty prop = propOpt.get();

        if ("is_known".equals(op)) {
            Subquery<CustomPropertyValue> sub = query.subquery(CustomPropertyValue.class);
            Root<CustomPropertyValue> cpv = sub.from(CustomPropertyValue.class);
            sub.select(cpv).where(
                cb.equal(cpv.get("property").get("id"), prop.getId()),
                cb.equal(cpv.get("entityId"), root.get("id")),
                cb.isNotNull(valueColumn(cpv, prop))
            );
            return cb.exists(sub);
        }
        if ("is_unknown".equals(op)) {
            Subquery<CustomPropertyValue> sub = query.subquery(CustomPropertyValue.class);
            Root<CustomPropertyValue> cpv = sub.from(CustomPropertyValue.class);
            sub.select(cpv).where(
                cb.equal(cpv.get("property").get("id"), prop.getId()),
                cb.equal(cpv.get("entityId"), root.get("id")),
                cb.isNotNull(valueColumn(cpv, prop))
            );
            return cb.not(cb.exists(sub));
        }

        Subquery<CustomPropertyValue> sub = query.subquery(CustomPropertyValue.class);
        Root<CustomPropertyValue> cpv = sub.from(CustomPropertyValue.class);

        Path<?> valPath = valueColumn(cpv, prop);
        Predicate valuePred = buildTypedPredicateOnPath(valPath, op, rawValue, cb);

        sub.select(cpv).where(
            cb.equal(cpv.get("property").get("id"), prop.getId()),
            cb.equal(cpv.get("entityId"), root.get("id")),
            valuePred
        );
        return cb.exists(sub);
    }

    /** Returns the typed value column path for a CustomPropertyValue. */
    private Path<?> valueColumn(Root<CustomPropertyValue> cpv, CustomProperty prop) {
        return switch (prop.getDataType()) {
            case TEXT, URL, PHONE, ENUM -> cpv.get("valueText");
            case NUMBER -> cpv.get("valueNumber");
            case BOOLEAN -> cpv.get("valueBoolean");
            case DATE -> cpv.get("valueDate");
            case DATETIME -> cpv.get("valueDatetime");
        };
    }

    // ─── Type-Safe Predicate Builder on Path ───────────────────────────────────

    @SuppressWarnings("unchecked")
    private Predicate buildTypedPredicateOnPath(Path<?> path, String op, String rawValue, CriteriaBuilder cb) {
        Class<?> javaType = path.getJavaType();

        // ── Null / Known checks ──
        if ("is_known".equals(op)) {
            if (javaType == String.class) {
                return cb.and(cb.isNotNull(path), cb.notEqual(path, ""));
            }
            return cb.isNotNull(path);
        }
        if ("is_unknown".equals(op)) {
            if (javaType == String.class) {
                return cb.or(cb.isNull(path), cb.equal(path, ""));
            }
            return cb.isNull(path);
        }

        // ── Boolean paths ──
        if (javaType == Boolean.class || javaType == boolean.class) {
            if ("is_true".equals(op))  return cb.isTrue((Path<Boolean>) path);
            if ("is_false".equals(op)) return cb.isFalse((Path<Boolean>) path);
            if ("equals".equals(op))   return cb.equal(path, Boolean.parseBoolean(clean(rawValue)));
            if ("not_equals".equals(op)) return cb.notEqual(path, Boolean.parseBoolean(clean(rawValue)));
        }

        // ── Date / DateTime paths ──
        if (javaType == LocalDate.class || javaType == LocalDateTime.class) {
            if (List.of("today", "yesterday", "this_week", "this_month", "this_year", "before", "after").contains(op)) {
                return buildDatePredicate(path, op, rawValue, cb);
            }
            if ("equals".equals(op)) {
                return buildDateEqualsPredicate(path, rawValue, cb, false);
            }
            if ("not_equals".equals(op)) {
                return buildDateEqualsPredicate(path, rawValue, cb, true);
            }
        }

        // ── Number paths ──
        if (Number.class.isAssignableFrom(javaType) || javaType == long.class || javaType == int.class || javaType == double.class) {
            return switch (op) {
                case "equals"     -> cb.equal(path, parseNumberFor(path, rawValue));
                case "not_equals" -> cb.notEqual(path, parseNumberFor(path, rawValue));
                case "gt"         -> cb.gt((Path<Number>) path, parseNumberFor(path, rawValue));
                case "gte"        -> cb.ge((Path<Number>) path, parseNumberFor(path, rawValue));
                case "lt"         -> cb.lt((Path<Number>) path, parseNumberFor(path, rawValue));
                case "lte"        -> cb.le((Path<Number>) path, parseNumberFor(path, rawValue));
                case "between"    -> {
                    Map<String, String> range = parseRange(rawValue);
                    Comparable fromVal = (Comparable) parseNumberFor(path, range.get("from"));
                    Comparable toVal   = (Comparable) parseNumberFor(path, range.get("to"));
                    yield cb.between((Path<Comparable>) path, fromVal, toVal);
                }
                case "is_any_of"  -> path.in(parseNumbersFor(path, rawValue));
                case "is_none_of" -> cb.not(path.in(parseNumbersFor(path, rawValue)));
                default -> throw new IllegalArgumentException("Unknown number operator: " + op);
            };
        }

        // ── String / Enum / Text paths ──
        if (clean(rawValue) == null || clean(rawValue).isBlank()) {
            return cb.conjunction();
        }
        return switch (op) {
            case "equals", "is"  -> cb.equal(cb.lower((Path<String>) path), lower(rawValue));
            case "not_equals", "is_not" -> cb.notEqual(cb.lower((Path<String>) path), lower(rawValue));
            case "contains"      -> cb.like(cb.lower((Path<String>) path), "%" + lower(rawValue) + "%");
            case "not_contains"  -> cb.notLike(cb.lower((Path<String>) path), "%" + lower(rawValue) + "%");
            case "starts_with"   -> cb.like(cb.lower((Path<String>) path), lower(rawValue) + "%");
            case "ends_with"     -> cb.like(cb.lower((Path<String>) path), "%" + lower(rawValue));
            case "is_any_of"     -> {
                List<String> items = parseArray(rawValue).stream().filter(s -> s != null && !s.isBlank()).map(String::toLowerCase).toList();
                yield items.isEmpty() ? cb.disjunction() : cb.lower((Path<String>) path).in(items);
            }
            case "is_none_of"    -> {
                List<String> items = parseArray(rawValue).stream().filter(s -> s != null && !s.isBlank()).map(String::toLowerCase).toList();
                yield items.isEmpty() ? cb.conjunction() : cb.not(cb.lower((Path<String>) path).in(items));
            }
            default -> cb.equal(cb.lower((Path<String>) path), lower(rawValue));
        };
    }

    // ─── Path resolution ───────────────────────────────────────────────────────

    private <T> Path<?> resolvePath(Root<T> root, String fieldName) {
        if (fieldName.contains(".")) {
            String[] parts = fieldName.split("\\.", 2);
            return root.get(parts[0]).get(parts[1]);
        }
        return root.get(fieldName);
    }

    // ─── Date helpers ──────────────────────────────────────────────────────────

    @SuppressWarnings("unchecked")
    private Predicate buildDateEqualsPredicate(Path<?> path, String rawValue, CriteriaBuilder cb, boolean negate) {
        boolean isDateTime = path.getJavaType() == LocalDateTime.class;
        String val = clean(rawValue);
        if (val == null || val.isBlank()) return cb.conjunction();

        try {
            LocalDate d = LocalDate.parse(val.substring(0, Math.min(10, val.length())));
            if (isDateTime) {
                Predicate p = cb.between((Path<LocalDateTime>) path, d.atStartOfDay(), d.atTime(LocalTime.MAX));
                return negate ? cb.not(p) : p;
            } else {
                Predicate p = cb.equal((Path<LocalDate>) path, d);
                return negate ? cb.notEqual((Path<LocalDate>) path, d) : p;
            }
        } catch (Exception e) {
            log.warn("Invalid date value for equals: {}", rawValue);
            return cb.conjunction();
        }
    }

    @SuppressWarnings("unchecked")
    private Predicate buildDatePredicate(Path<?> path, String op, String rawValue, CriteriaBuilder cb) {
        boolean isDateTime = path.getJavaType() == LocalDateTime.class;
        LocalDate today = LocalDate.now();

        return switch (op) {
            case "today" -> isDateTime
                ? cb.between((Path<LocalDateTime>) path, today.atStartOfDay(), today.atTime(LocalTime.MAX))
                : cb.equal((Path<LocalDate>) path, today);
            case "yesterday" -> {
                LocalDate y = today.minusDays(1);
                yield isDateTime
                    ? cb.between((Path<LocalDateTime>) path, y.atStartOfDay(), y.atTime(LocalTime.MAX))
                    : cb.equal((Path<LocalDate>) path, y);
            }
            case "this_week" -> {
                LocalDate start = today.with(java.time.DayOfWeek.MONDAY);
                LocalDate end = start.plusDays(6);
                yield isDateTime
                    ? cb.between((Path<LocalDateTime>) path, start.atStartOfDay(), end.atTime(LocalTime.MAX))
                    : cb.between((Path<LocalDate>) path, start, end);
            }
            case "this_month" -> {
                LocalDate start = today.withDayOfMonth(1);
                LocalDate end = start.withDayOfMonth(start.lengthOfMonth());
                yield isDateTime
                    ? cb.between((Path<LocalDateTime>) path, start.atStartOfDay(), end.atTime(LocalTime.MAX))
                    : cb.between((Path<LocalDate>) path, start, end);
            }
            case "this_year" -> {
                LocalDate start = today.withDayOfYear(1);
                LocalDate end = start.withDayOfYear(start.lengthOfYear());
                yield isDateTime
                    ? cb.between((Path<LocalDateTime>) path, start.atStartOfDay(), end.atTime(LocalTime.MAX))
                    : cb.between((Path<LocalDate>) path, start, end);
            }
            case "before" -> {
                String val = clean(rawValue);
                if (val == null || val.isBlank()) yield cb.conjunction();
                LocalDate target = LocalDate.parse(val.substring(0, Math.min(10, val.length())));
                yield isDateTime
                    ? cb.lessThan((Path<LocalDateTime>) path, target.atStartOfDay())
                    : cb.lessThan((Path<LocalDate>) path, target);
            }
            case "after" -> {
                String val = clean(rawValue);
                if (val == null || val.isBlank()) yield cb.conjunction();
                LocalDate target = LocalDate.parse(val.substring(0, Math.min(10, val.length())));
                yield isDateTime
                    ? cb.greaterThan((Path<LocalDateTime>) path, target.atTime(LocalTime.MAX))
                    : cb.greaterThan((Path<LocalDate>) path, target);
            }
            default -> throw new IllegalArgumentException("Unknown date operator: " + op);
        };
    }

    // ─── Value parsing helpers ─────────────────────────────────────────────────

    private String clean(String raw) {
        if (raw == null) return null;
        String s = raw.trim();
        if (s.startsWith("\"") && s.endsWith("\"") && s.length() >= 2) {
            s = s.substring(1, s.length() - 1);
        }
        return s.trim();
    }

    private String lower(String raw) {
        if (raw == null) return null;
        return clean(raw).toLowerCase();
    }

    private Number parseNumberFor(Path<?> path, String raw) {
        String stripped = clean(raw);
        if (stripped == null || stripped.isBlank()) return 0;
        Class<?> javaType = path.getJavaType();
        try {
            if (javaType == Long.class || javaType == long.class) {
                return Long.parseLong(stripped);
            }
            if (javaType == Integer.class || javaType == int.class) {
                return Integer.parseInt(stripped);
            }
            if (javaType == Double.class || javaType == double.class) {
                return Double.parseDouble(stripped);
            }
            return new BigDecimal(stripped);
        } catch (NumberFormatException e) {
            log.warn("Invalid number format for [{}]: {}", javaType.getSimpleName(), raw);
            return 0;
        }
    }

    private List<Number> parseNumbersFor(Path<?> path, String raw) {
        List<String> strings = parseArray(raw);
        return strings.stream().map(s -> parseNumberFor(path, s)).toList();
    }

    private List<UUID> parseUuidList(String raw) {
        List<String> strings = parseArray(raw);
        List<UUID> list = new ArrayList<>();
        for (String s : strings) {
            String cleaned = clean(s);
            if (cleaned != null && !cleaned.isBlank()) {
                try {
                    list.add(UUID.fromString(cleaned));
                } catch (IllegalArgumentException ignored) {}
            }
        }
        return list;
    }

    private List<String> parseArray(String raw) {
        if (raw == null || raw.isBlank()) return List.of();
        try {
            return objectMapper.readValue(raw, new TypeReference<List<String>>() {});
        } catch (Exception e) {
            return List.of(raw.trim());
        }
    }

    private Map<String, String> parseRange(String raw) {
        try {
            return objectMapper.readValue(raw, new TypeReference<Map<String, String>>() {});
        } catch (Exception e) {
            throw new IllegalArgumentException("Invalid range value: " + raw, e);
        }
    }
}

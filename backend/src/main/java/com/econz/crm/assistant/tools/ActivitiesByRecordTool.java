package com.econz.crm.assistant.tools;

import com.econz.crm.access.VisibilityScopeHelper;
import com.econz.crm.access.VisibilityScopeHelper.VisibilityFlags;
import com.econz.crm.activity.Activity;
import com.econz.crm.activity.ActivityType;
import com.econz.crm.association.Association;
import com.econz.crm.association.ObjectType;
import com.econz.crm.company.Company;
import com.econz.crm.contact.Contact;
import com.econz.crm.deal.Deal;
import com.econz.crm.rbac.RbacService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import jakarta.persistence.EntityManager;
import jakarta.persistence.Tuple;
import jakarta.persistence.criteria.*;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.*;

/**
 * Ranks deals, companies or contacts by how many activities are logged against them ("which deals have the most
 * activity?", "which accounts have gone quiet?"). Only activities the user may access are counted, and a record's
 * name is only shown when the user may view that record.
 */
@Component
@RequiredArgsConstructor
public class ActivitiesByRecordTool implements AssistantTool {

    private static final int DEFAULT_LIMIT = 10;
    private static final int MAX_LIMIT = 50;
    private static final String HIDDEN = "(record you do not have access to)";

    private final EntityManager em;
    private final VisibilityScopeHelper visibility;
    private final AssistantAccess access;
    private final RbacService rbac;
    private final ObjectMapper mapper;

    @Override
    public String name() {
        return "activities_by_record";
    }

    @Override
    public String description() {
        return "Rank deals, companies or contacts by the number of activities (notes, calls, emails, tasks, meetings) logged "
                + "against them, optionally for one activity type and a date range. Use for questions like 'which deals have the most "
                + "activity' or (with direction asc) 'which have the least'. Records with no activities do not appear. "
                + "For the activities of ONE record, use query_records on ACTIVITY with relatedRecordId instead. "
                + "Returns a resultId usable with render_chart (label column: name, value column: activityCount).";
    }

    @Override
    public ObjectNode parameters() {
        return Schemas.object(new String[]{"recordType"},
                "recordType", Schemas.enumStr("What to rank", List.of("DEAL", "COMPANY", "CONTACT")),
                "activityType", Schemas.enumStr("Count only this activity type (optional)",
                        Arrays.stream(ActivityType.values()).map(Enum::name).toList()),
                "dateFrom", Schemas.str("Only activities on/after this date, YYYY-MM-DD (optional)"),
                "dateTo", Schemas.str("Only activities on/before this date, YYYY-MM-DD (optional)"),
                "direction", Schemas.enumStr("desc = most activity first (default), asc = least first", List.of("desc", "asc")),
                "limit", Schemas.integer("How many records (default 10, max 50)"));
    }

    @Override
    @Transactional(readOnly = true)
    public JsonNode execute(JsonNode args, ToolContext ctx) {
        rbac.requirePermission(ctx.user(), "activity.view");

        ObjectType type;
        try {
            type = ObjectType.valueOf(args.path("recordType").asText("").toUpperCase());
        } catch (IllegalArgumentException e) {
            throw new ToolException("recordType must be DEAL, COMPANY or CONTACT.");
        }
        if (type == ObjectType.ACTIVITY) throw new ToolException("recordType must be DEAL, COMPANY or CONTACT.");

        ActivityType activityType = null;
        String at = args.path("activityType").asText("").trim();
        if (!at.isEmpty()) {
            try {
                activityType = ActivityType.valueOf(at.toUpperCase());
            } catch (IllegalArgumentException e) {
                throw new ToolException("Unknown activityType '" + at + "'.");
            }
        }
        LocalDate from = date(args, "dateFrom");
        LocalDate to = date(args, "dateTo");
        boolean asc = "asc".equalsIgnoreCase(args.path("direction").asText("desc"));
        int limit = Math.max(1, Math.min(MAX_LIMIT, args.path("limit").asInt(DEFAULT_LIMIT)));

        VisibilityFlags vf = visibility.resolveFlags(ctx.user());
        CriteriaBuilder cb = em.getCriteriaBuilder();

        CriteriaQuery<Tuple> cq = cb.createTupleQuery();
        Root<Association> assoc = cq.from(Association.class);

        Subquery<Long> activity = cq.subquery(Long.class);
        Root<Activity> act = activity.from(Activity.class);
        List<Predicate> ap = new ArrayList<>();
        ap.add(cb.equal(act.get("id"), assoc.get("fromRecordId")));
        if (activityType != null) ap.add(cb.equal(act.get("activityType"), activityType));
        if (from != null) ap.add(cb.greaterThanOrEqualTo(act.<LocalDateTime>get("activityDate"), from.atStartOfDay()));
        if (to != null) ap.add(cb.lessThanOrEqualTo(act.<LocalDateTime>get("activityDate"), to.atTime(LocalTime.MAX)));
        ap.add(access.activityAccessible(cb, activity, act.get("id"), ctx.user(), vf));
        activity.select(cb.literal(1L)).where(ap.toArray(new Predicate[0]));

        Expression<Long> count = cb.countDistinct(assoc.get("fromRecordId"));
        cq.multiselect(assoc.get("toRecordId").alias("recordId"), count.alias("activityCount"))
                .where(cb.equal(assoc.get("fromObjectType"), ObjectType.ACTIVITY),
                        cb.equal(assoc.get("toObjectType"), type),
                        cb.exists(activity))
                .groupBy(assoc.get("toRecordId"))
                .orderBy(asc ? cb.asc(count) : cb.desc(count), cb.asc(assoc.get("toRecordId")));

        List<Tuple> tuples = em.createQuery(cq).setMaxResults(limit).getResultList();

        List<UUID> ids = tuples.stream().map(t -> (UUID) t.get("recordId")).toList();
        Map<UUID, String> names = resolveNames(type, ids, ctx, vf);

        List<Map<String, Object>> rows = new ArrayList<>();
        for (Tuple t : tuples) {
            UUID id = (UUID) t.get("recordId");
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("id", id.toString());
            row.put("name", names.getOrDefault(id, HIDDEN));
            row.put("activityCount", t.get("activityCount"));
            rows.add(row);
        }

        List<String> columns = List.of("id", "name", "activityCount");
        ToolContext.StoredResult stored = ctx.store("ACTIVITY_COUNTS", columns, rows);

        ObjectNode out = mapper.createObjectNode();
        out.put("resultId", stored.id());
        out.put("recordType", type.name());
        out.set("columns", mapper.valueToTree(columns));
        out.set("rows", mapper.valueToTree(rows));
        out.put("rowCount", rows.size());
        ctx.addSource("QUERY", "Activities per " + type.name().toLowerCase());
        return out;
    }

    /** Names only for records the user may view; anything else stays hidden. */
    @SuppressWarnings("unchecked")
    private Map<UUID, String> resolveNames(ObjectType type, List<UUID> ids, ToolContext ctx, VisibilityFlags vf) {
        Map<UUID, String> names = new HashMap<>();
        if (ids.isEmpty()) return names;

        String viewPermission = type.name().toLowerCase() + ".view";
        if (!rbac.hasPermission(ctx.user(), viewPermission)) return names;

        CriteriaBuilder cb = em.getCriteriaBuilder();
        CriteriaQuery<Tuple> cq = cb.createTupleQuery();
        Class<?> entity = switch (type) {
            case DEAL -> Deal.class;
            case COMPANY -> Company.class;
            default -> Contact.class;
        };
        Root<?> root = cq.from(entity);

        List<Selection<?>> sel = new ArrayList<>();
        sel.add(root.get("id").alias("id"));
        Predicate visible;
        switch (type) {
            case DEAL -> {
                sel.add(root.get("dealName").alias("a"));
                sel.add(root.join("company", JoinType.LEFT).get("companyName").alias("b"));
                visible = visibility.dealVisibilityPredicate(cb, cq, (Root<Deal>) root, vf);
            }
            case COMPANY -> {
                sel.add(root.get("companyName").alias("a"));
                visible = visibility.companyVisibilityPredicate(cb, cq, (Root<Company>) root, vf);
            }
            default -> {
                sel.add(root.get("firstName").alias("a"));
                sel.add(root.get("lastName").alias("b"));
                visible = visibility.contactVisibilityPredicate(cb, cq, (Root<Contact>) root, vf);
            }
        }
        cq.multiselect(sel).where(root.get("id").in(ids), visible);

        for (Tuple t : em.createQuery(cq).getResultList()) {
            String a = Objects.toString(t.get("a"), "");
            String b = sel.size() > 2 ? Objects.toString(t.get("b"), "") : "";
            String name = switch (type) {
                case DEAL -> b.isBlank() ? a : a + " (" + b + ")";
                case CONTACT -> (a + " " + b).trim();
                default -> a;
            };
            names.put((UUID) t.get("id"), name);
        }
        return names;
    }

    private static LocalDate date(JsonNode args, String name) {
        String v = args.path(name).asText("").trim();
        if (v.isEmpty()) return null;
        try {
            return LocalDate.parse(v);
        } catch (RuntimeException e) {
            throw new ToolException(name + " must be YYYY-MM-DD, got '" + v + "'.");
        }
    }
}

package com.econz.crm.assistant.tools;

import com.econz.crm.access.VisibilityScopeHelper;
import com.econz.crm.access.VisibilityScopeHelper.VisibilityFlags;
import com.econz.crm.assistant.tools.QuerySchema.EntitySpec;
import com.econz.crm.assistant.tools.QuerySchema.Field;
import com.econz.crm.assistant.tools.QuerySchema.Kind;
import com.econz.crm.assistant.tools.ToolContext.StoredResult;
import com.econz.crm.association.Association;
import com.econz.crm.association.ObjectType;
import com.econz.crm.campaign.Campaign;
import com.econz.crm.company.Company;
import com.econz.crm.contact.Contact;
import com.econz.crm.deal.Deal;
import com.econz.crm.email.EmailThread;
import com.econz.crm.email.EmailThreadAssociation;
import com.econz.crm.email.EmailThreadStatus;
import com.econz.crm.property.CustomProperty;
import com.econz.crm.property.CustomPropertyRepository;
import com.econz.crm.property.CustomPropertyValue;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import jakarta.persistence.EntityManager;
import jakarta.persistence.Tuple;
import jakarta.persistence.criteria.*;
import lombok.RequiredArgsConstructor;
import org.hibernate.query.criteria.HibernateCriteriaBuilder;
import org.hibernate.query.criteria.JpaEntityJoin;
import org.hibernate.query.criteria.JpaRoot;
import org.hibernate.query.sqm.tree.SqmJoinType;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.ZoneOffset;
import java.util.*;

/**
 * Generic, read-only analytical query over the whitelisted CRM entities (see {@link QuerySchema}).
 *
 * <p>The model describes a query (filters, group-by, aggregates, ordering); this class turns it into a JPA
 * Criteria query. Record visibility is applied inside the query: deals, companies and contacts use the same
 * {@link VisibilityScopeHelper} predicates the dashboard and reports use; activities, meetings and email
 * conversations use {@link AssistantAccess}, which mirrors their association-based access rules. A user can
 * therefore never aggregate or list rows they could not open in the app. The model never writes SQL.
 */
@Component
@RequiredArgsConstructor
public class QueryRecordsTool implements AssistantTool {

    private static final int LIST_DEFAULT = 20;
    private static final int LIST_MAX = 50;
    private static final int GROUP_DEFAULT = 50;
    private static final int GROUP_MAX = 200;
    private static final int STORED_ROWS_MAX = 200;
    private static final Set<String> MONEY_FIELDS = Set.of("amount", "topLine", "bottomLine");

    private final EntityManager em;
    private final VisibilityScopeHelper visibility;
    private final AssistantAccess access;
    private final RbacService rbac;
    private final CustomPropertyRepository customProperties;
    private final ObjectMapper mapper;

    @Override
    public String name() {
        return "query_records";
    }

    @Override
    public String description() {
        return "Run a read-only analytical query over CRM data (DEAL, COMPANY, CONTACT, CAMPAIGN, ACTIVITY, MEETING, EMAIL_THREAD), "
                + "limited to what the current user may see. Use it for any question the standard reports do not answer: custom "
                + "filters, counts, sums, averages, rankings, trends over time, or listing records. Deals, companies and contacts "
                + "also expose the organisation's custom properties as fields named custom.<name>. "
                + "To get the activities, meetings or email conversations of one deal/company/contact, filter them with "
                + "relatedRecordId = that record's id. "
                + "Two modes: (1) LIST mode (no groupBy and no aggregates) returns records; "
                + "(2) AGGREGATE mode (groupBy and/or aggregates) returns grouped statistics. "
                + "To discover the values in use for a field (e.g. the deal stages), groupBy it with a count aggregate. "
                + "Returns a resultId that can be passed to render_chart or show_records.";
    }

    @Override
    public ObjectNode parameters() {
        ObjectNode filterItem = Schemas.object(new String[]{"field", "op"},
                "field", Schemas.str("Field name from the schema (or custom.<name>)"),
                "op", Schemas.enumStr("Comparison operator",
                        List.of("eq", "ne", "gt", "gte", "lt", "lte", "contains", "in", "is_null", "is_not_null")),
                "value", Schemas.str("Value as text: numbers as 100000, dates as 2026-01-31, booleans as true/false, ids as UUID. "
                        + "For op 'in' pass comma-separated values. Omit for is_null / is_not_null."));

        ObjectNode groupItem = Schemas.object(new String[]{"field"},
                "field", Schemas.str("Field name to group by"),
                "bucket", Schemas.enumStr("For DATE/DATETIME fields: group by this time unit",
                        List.of("day", "week", "month", "quarter", "year")));

        ObjectNode aggItem = Schemas.object(new String[]{"fn"},
                "fn", Schemas.enumStr("Aggregate function", List.of("count", "count_distinct", "sum", "avg", "min", "max")),
                "field", Schemas.str("Field to aggregate. Not needed for count. sum/avg need a NUMBER field; min/max need NUMBER or DATE."),
                "alias", Schemas.str("Name for the result column, e.g. totalAmount"));

        ObjectNode orderItem = Schemas.object(new String[]{"field"},
                "field", Schemas.str("A field name (LIST mode) or a groupBy field / aggregate alias (AGGREGATE mode)"),
                "direction", Schemas.enumStr("Sort direction", List.of("asc", "desc")));

        return Schemas.object(new String[]{"entity"},
                "entity", Schemas.enumStr("What to query", List.of("DEAL", "COMPANY", "CONTACT", "CAMPAIGN", "ACTIVITY", "MEETING", "EMAIL_THREAD")),
                "filters", Schemas.array("Conditions that must all hold (AND)", filterItem),
                "groupBy", Schemas.array("Fields to group by (AGGREGATE mode)", groupItem),
                "aggregates", Schemas.array("Aggregates to compute (AGGREGATE mode). If groupBy is given without aggregates, a count is added.", aggItem),
                "select", Schemas.array("Fields to return in LIST mode (default: a sensible set)", Schemas.str("Field name")),
                "orderBy", Schemas.array("Sort order", orderItem),
                "limit", Schemas.integer("Max rows. LIST: default 20, max 50. AGGREGATE: default 50, max 200."));
    }

    // ─── Execution ───────────────────────────────────────────────────────────

    @Override
    @Transactional(readOnly = true)
    public JsonNode execute(JsonNode args, ToolContext ctx) {
        EntitySpec spec = QuerySchema.entity(args.path("entity").asText(null));
        rbac.requirePermission(ctx.user(), spec.permission());

        VisibilityFlags vf = visibility.resolveFlags(ctx.user());
        List<JsonNode> filters = list(args.path("filters"));
        List<JsonNode> groupBy = list(args.path("groupBy"));
        List<JsonNode> aggregates = list(args.path("aggregates"));
        boolean aggregateMode = !groupBy.isEmpty() || !aggregates.isEmpty();

        ObjectNode out = mapper.createObjectNode();
        out.put("entity", spec.key());

        StoredResult stored;
        if (aggregateMode) {
            stored = runAggregate(spec, ctx.user(), vf, filters, groupBy, aggregates, args, ctx, out);
            out.put("mode", "AGGREGATE");
        } else {
            stored = runList(spec, ctx.user(), vf, filters, args, ctx, out);
            out.put("mode", "LIST");
        }

        out.put("resultId", stored.id());
        out.set("columns", mapper.valueToTree(stored.columns()));
        out.set("rows", mapper.valueToTree(stored.rows()));
        out.put("rowCount", stored.rows().size());

        String label = spec.key().charAt(0) + spec.key().substring(1).toLowerCase().replace('_', ' ');
        ctx.addSource("QUERY", label + " data" + (filters.isEmpty() ? "" : " (filtered)"));
        return out;
    }

    // ─── LIST mode ───────────────────────────────────────────────────────────

    private StoredResult runList(EntitySpec spec, User user, VisibilityFlags vf, List<JsonNode> filters, JsonNode args,
                                 ToolContext ctx, ObjectNode out) {
        int limit = clamp(args.path("limit").asInt(LIST_DEFAULT), 1, LIST_MAX);

        List<String> columns = new ArrayList<>();
        columns.add("id");
        JsonNode select = args.path("select");
        if (select.isArray() && !select.isEmpty()) {
            select.forEach(n -> {
                String col = field(spec, n.asText()).name();
                if (!columns.contains(col)) columns.add(col);
            });
        } else {
            spec.defaultColumns().stream().filter(c -> !columns.contains(c)).forEach(columns::add);
        }

        CriteriaBuilder cb = em.getCriteriaBuilder();

        // total matching (ignores limit)
        CriteriaQuery<Long> countQuery = cb.createQuery(Long.class);
        Root<?> countRoot = countQuery.from(spec.type());
        Q countQ = new Q(cb, countQuery, countRoot);
        countQuery.select(cb.count(countRoot))
                .where(predicates(spec, user, vf, filters, countQ).toArray(new Predicate[0]));
        out.put("totalMatching", em.createQuery(countQuery).getSingleResult());

        CriteriaQuery<Tuple> cq = cb.createTupleQuery();
        Root<?> root = cq.from(spec.type());
        Q q = new Q(cb, cq, root);

        List<Selection<?>> selections = new ArrayList<>();
        for (String col : columns) {
            selections.add(q.path(field(spec, col)).alias(col));
        }
        cq.multiselect(selections).where(predicates(spec, user, vf, filters, q).toArray(new Predicate[0]));

        List<Order> orders = new ArrayList<>();
        for (JsonNode o : list(args.path("orderBy"))) {
            Expression<?> e = q.path(field(spec, o.path("field").asText()));
            orders.add("asc".equalsIgnoreCase(o.path("direction").asText("desc")) ? cb.asc(e) : cb.desc(e));
        }
        if (orders.isEmpty()) {
            orders.add(cb.desc(q.path(field(spec, spec.defaultSort()))));
        }
        cq.orderBy(orders);

        List<Tuple> tuples = em.createQuery(cq).setMaxResults(limit).getResultList();
        List<Map<String, Object>> rows = new ArrayList<>();
        for (Tuple t : tuples) {
            Map<String, Object> row = new LinkedHashMap<>();
            for (String col : columns) row.put(col, normalise(t.get(col)));
            rows.add(row);
        }
        return ctx.store(spec.key(), columns, rows);
    }

    // ─── AGGREGATE mode ──────────────────────────────────────────────────────

    private record Group(String name, List<Expression<?>> parts, String bucket) {}

    @SuppressWarnings({"unchecked", "rawtypes"})
    private StoredResult runAggregate(EntitySpec spec, User user, VisibilityFlags vf, List<JsonNode> filters,
                                      List<JsonNode> groupBy, List<JsonNode> aggregates, JsonNode args,
                                      ToolContext ctx, ObjectNode out) {
        int limit = clamp(args.path("limit").asInt(GROUP_DEFAULT), 1, GROUP_MAX);

        CriteriaBuilder cb = em.getCriteriaBuilder();
        CriteriaQuery<Tuple> cq = cb.createTupleQuery();
        Root<?> root = cq.from(spec.type());
        Q q = new Q(cb, cq, root);

        List<Selection<?>> selections = new ArrayList<>();
        List<Group> groups = new ArrayList<>();
        List<Expression<?>> groupExprs = new ArrayList<>();
        Map<String, Expression<?>> orderable = new LinkedHashMap<>();

        for (JsonNode g : groupBy) {
            Field fld = field(spec, g.path("field").asText());
            Expression<?> base = q.path(fld);
            String bucket = g.path("bucket").asText("");
            List<Expression<?>> parts = new ArrayList<>();
            if (!bucket.isEmpty()) {
                if (fld.kind() != Kind.DATE && fld.kind() != Kind.DATETIME) {
                    throw new ToolException("'bucket' can only be used with date fields; '" + fld.name() + "' is not one.");
                }
                // Rendered as inline SQL extract(...) with no bound parameters, so SELECT and GROUP BY match on Postgres.
                parts.add(extract(cb, "year", base));
                switch (bucket) {
                    case "year" -> { }
                    case "quarter" -> parts.add(extract(cb, "quarter", base));
                    case "month" -> parts.add(extract(cb, "month", base));
                    case "week" -> parts.add(extract(cb, "week", base));
                    case "day" -> {
                        parts.add(extract(cb, "month", base));
                        parts.add(extract(cb, "day", base));
                    }
                    default -> throw new ToolException("Unknown bucket '" + bucket + "'.");
                }
            } else {
                parts.add(base);
            }
            String gName = fld.name() + (bucket.isEmpty() ? "" : "_" + bucket);
            for (int i = 0; i < parts.size(); i++) {
                parts.get(i).alias(gName + "__" + i);
                selections.add(parts.get(i));
                groupExprs.add(parts.get(i));
            }
            groups.add(new Group(gName, parts, bucket));
            orderable.put(fld.name(), parts.get(0));
            orderable.put(gName, parts.get(0));
        }

        List<JsonNode> aggs = new ArrayList<>(aggregates);
        if (aggs.isEmpty()) {
            aggs.add(mapper.createObjectNode().put("fn", "count"));
        }
        List<String> aggNames = new ArrayList<>();
        boolean moneyAggregated = false;
        for (JsonNode a : aggs) {
            String fn = a.path("fn").asText();
            String fieldName = a.path("field").asText("");
            String alias = a.path("alias").asText("");
            Expression<?> expr;
            Field fld = fieldName.isEmpty() ? null : field(spec, fieldName);
            switch (fn) {
                case "count" -> expr = cb.count(root);
                case "count_distinct" -> expr = cb.countDistinct(q.path(requireField(fld, fn)));
                case "sum", "avg" -> {
                    requireField(fld, fn);
                    if (fld.kind() != Kind.NUMBER) throw new ToolException(fn + " needs a NUMBER field; '" + fld.name() + "' is " + fld.kind() + ".");
                    Expression<Number> num = (Expression<Number>) (Expression) q.path(fld);
                    expr = "sum".equals(fn) ? cb.sum(num) : cb.avg(num);
                    if (MONEY_FIELDS.contains(fld.name())) moneyAggregated = true;
                }
                case "min", "max" -> {
                    requireField(fld, fn);
                    if (fld.kind() != Kind.NUMBER && fld.kind() != Kind.DATE && fld.kind() != Kind.DATETIME) {
                        throw new ToolException(fn + " needs a NUMBER or DATE field; '" + fld.name() + "' is " + fld.kind() + ".");
                    }
                    Expression<Comparable> cmp = (Expression<Comparable>) (Expression) q.path(fld);
                    expr = "min".equals(fn) ? cb.least(cmp) : cb.greatest(cmp);
                }
                default -> throw new ToolException("Unknown aggregate function '" + fn + "'.");
            }
            String name = !alias.isEmpty() ? alias.replaceAll("[^A-Za-z0-9_]", "")
                    : (fld == null ? "count" : (fn + "_" + fld.name()).replaceAll("[^A-Za-z0-9_]", "_"));
            if (name.isEmpty() || aggNames.contains(name) || orderable.containsKey(name)) name = name + "_" + (aggNames.size() + 1);
            expr.alias(name);
            selections.add(expr);
            aggNames.add(name);
            orderable.put(name, expr);
        }

        cq.multiselect(selections).where(predicates(spec, user, vf, filters, q).toArray(new Predicate[0]));
        if (!groupExprs.isEmpty()) cq.groupBy(groupExprs);

        List<Order> orders = new ArrayList<>();
        for (JsonNode o : list(args.path("orderBy"))) {
            String key = o.path("field").asText();
            Expression<?> e = orderable.get(key);
            if (e == null) throw new ToolException("orderBy '" + key + "' must be a groupBy field or an aggregate alias: " + orderable.keySet());
            orders.add("asc".equalsIgnoreCase(o.path("direction").asText("desc")) ? cb.asc(e) : cb.desc(e));
        }
        if (orders.isEmpty() && !groups.isEmpty()) {
            Group first = groups.get(0);
            if (!first.bucket().isEmpty()) {
                first.parts().forEach(p -> orders.add(cb.asc(p)));          // time series: chronological
            } else {
                orders.add(cb.desc(orderable.get(aggNames.get(0))));        // category: biggest first
            }
        }
        if (!orders.isEmpty()) cq.orderBy(orders);

        List<Tuple> tuples = em.createQuery(cq).setMaxResults(limit).getResultList();

        List<String> columns = new ArrayList<>();
        groups.forEach(g -> columns.add(g.name()));
        columns.addAll(aggNames);

        List<Map<String, Object>> rows = new ArrayList<>();
        for (Tuple t : tuples) {
            Map<String, Object> row = new LinkedHashMap<>();
            for (Group g : groups) {
                row.put(g.name(), g.bucket().isEmpty()
                        ? labelOrUnspecified(normalise(t.get(g.name() + "__0")))
                        : bucketLabel(g, t));
            }
            for (String n : aggNames) row.put(n, normalise(t.get(n)));
            rows.add(row);
        }

        if (tuples.size() == limit) {
            out.put("note", "Result was cut at " + limit + " rows; there may be more groups.");
        }
        if (moneyAggregated && groups.stream().noneMatch(g -> g.name().equals("currency"))) {
            out.put("currencyWarning", "Monetary totals may mix currencies. Group by 'currency' or filter to one currency "
                    + "before presenting a single total, and state the currency.");
        }
        return ctx.store(spec.key(), columns, rows.size() > STORED_ROWS_MAX ? rows.subList(0, STORED_ROWS_MAX) : rows);
    }

    private static Expression<Integer> extract(CriteriaBuilder cb, String unit, Expression<?> date) {
        // The unit is one of a fixed set of constants chosen in this class, never user input.
        // Hibernate's sql() placeholders are plain "?" (one per argument, in order) - "?1" would leave a stray "1".
        return ((HibernateCriteriaBuilder) cb).sql("extract(" + unit + " from ?)", Integer.class, date);
    }

    private static String bucketLabel(Group g, Tuple t) {
        List<Integer> v = new ArrayList<>();
        for (int i = 0; i < g.parts().size(); i++) {
            Object o = t.get(g.name() + "__" + i);
            if (o == null) return "Unspecified";
            v.add(((Number) o).intValue());
        }
        return switch (g.bucket()) {
            case "year" -> String.valueOf(v.get(0));
            case "quarter" -> v.get(0) + "-Q" + v.get(1);
            case "month" -> String.format("%d-%02d", v.get(0), v.get(1));
            case "week" -> String.format("%d-W%02d", v.get(0), v.get(1));
            default -> String.format("%d-%02d-%02d", v.get(0), v.get(1), v.get(2));
        };
    }

    // ─── Paths, filters & visibility ─────────────────────────────────────────

    /**
     * Query-scoped helper that resolves field paths, reusing one LEFT JOIN per association chain and per
     * custom property, so the same field in SELECT / GROUP BY / ORDER BY always refers to the same alias.
     */
    private static final class Q {
        final CriteriaBuilder cb;
        final CriteriaQuery<?> cq;
        final Root<?> root;
        private final Map<String, From<?, ?>> joins = new HashMap<>();

        Q(CriteriaBuilder cb, CriteriaQuery<?> cq, Root<?> root) {
            this.cb = cb;
            this.cq = cq;
            this.root = root;
        }

        Path<?> path(Field f) {
            if (f.related()) {
                throw new ToolException("'" + f.name() + "' can only be used as a filter, not selected, grouped or sorted.");
            }
            if (f.isCustom()) return customJoin(f).get(f.customColumn());

            From<?, ?> current = root;
            StringBuilder key = new StringBuilder();
            for (int i = 0; i < f.path().length - 1; i++) {
                key.append('/').append(f.path()[i]);
                final From<?, ?> parent = current;
                final String segment = f.path()[i];
                current = joins.computeIfAbsent(key.toString(), k -> parent.join(segment, JoinType.LEFT));
            }
            return current.get(f.path()[f.path().length - 1]);
        }

        /** LEFT JOIN custom_property_values ON value.entity_id = root.id AND value.property_id = :id */
        private From<?, ?> customJoin(Field f) {
            return joins.computeIfAbsent("custom:" + f.customPropertyId(), k -> {
                JpaEntityJoin<?, CustomPropertyValue> join = ((JpaRoot<?>) root).join(CustomPropertyValue.class, SqmJoinType.LEFT);
                join.on(cb.equal(join.get("entityId"), root.get("id")),
                        cb.equal(join.get("property").get("id"), f.customPropertyId()));
                return join;
            });
        }
    }

    @SuppressWarnings("unchecked")
    private List<Predicate> predicates(EntitySpec spec, User user, VisibilityFlags vf, List<JsonNode> filters, Q q) {
        List<Predicate> preds = new ArrayList<>();

        // Record visibility, plus rows that are never meaningful to show.
        switch (spec.key()) {
            case "DEAL" -> preds.add(visibility.dealVisibilityPredicate(q.cb, q.cq, (Root<Deal>) q.root, vf));
            case "COMPANY" -> preds.add(visibility.companyVisibilityPredicate(q.cb, q.cq, (Root<Company>) q.root, vf));
            case "CONTACT" -> preds.add(visibility.contactVisibilityPredicate(q.cb, q.cq, (Root<Contact>) q.root, vf));
            case "CAMPAIGN" -> preds.add(visibility.campaignVisibilityPredicate(q.cb, q.cq, (Root<Campaign>) q.root, vf));
            case "ACTIVITY" -> preds.add(access.activityAccessible(q.cb, q.cq, q.root.get("id"), user, vf));
            case "MEETING" -> {
                preds.add(access.activityAccessible(q.cb, q.cq, q.root.get("activity").get("id"), user, vf));
                preds.add(q.cb.isNull(q.root.get("deletedAt")));
            }
            case "EMAIL_THREAD" -> {
                preds.add(access.emailThreadAccessible(q.cb, q.cq, (Root<EmailThread>) q.root, user, vf));
                preds.add(q.cb.notEqual(q.root.get("status"), EmailThreadStatus.DELETED));
            }
            default -> throw new ToolException("Unsupported entity " + spec.key());
        }

        for (JsonNode f : filters) {
            Field fld = field(spec, f.path("field").asText());
            String op = f.path("op").asText();
            String raw = f.path("value").isMissingNode() || f.path("value").isNull() ? null : f.path("value").asText();

            if (fld.related()) {
                preds.add(relatedPredicate(spec, q, op, raw));
                continue;
            }
            preds.add(filterPredicate(q.cb, fld, q.path(fld), op, raw));
        }
        return preds;
    }

    /** "Associated with the record having this id" for activities, meetings and email conversations. */
    private Predicate relatedPredicate(EntitySpec spec, Q q, String op, String raw) {
        if (!"eq".equals(op)) throw new ToolException("relatedRecordId only supports op 'eq'.");
        UUID recordId;
        try {
            recordId = UUID.fromString(raw == null ? "" : raw.trim());
        } catch (IllegalArgumentException e) {
            throw new ToolException("relatedRecordId must be the UUID of a deal, company or contact.");
        }
        CriteriaBuilder cb = q.cb;
        if ("EMAIL_THREAD".equals(spec.key())) {
            Subquery<Long> sub = q.cq.subquery(Long.class);
            Root<EmailThreadAssociation> ea = sub.from(EmailThreadAssociation.class);
            sub.select(cb.literal(1L)).where(
                    cb.equal(ea.get("thread").get("id"), q.root.get("id")),
                    cb.equal(ea.get("recordId"), recordId));
            return cb.exists(sub);
        }
        Expression<UUID> activityId = "MEETING".equals(spec.key()) ? q.root.get("activity").get("id") : q.root.get("id");
        Subquery<Long> sub = q.cq.subquery(Long.class);
        Root<Association> a = sub.from(Association.class);
        sub.select(cb.literal(1L)).where(
                cb.equal(a.get("fromObjectType"), ObjectType.ACTIVITY),
                cb.equal(a.get("fromRecordId"), activityId),
                cb.equal(a.get("toRecordId"), recordId));
        return cb.exists(sub);
    }

    @SuppressWarnings({"unchecked", "rawtypes"})
    private Predicate filterPredicate(CriteriaBuilder cb, Field fld, Expression<?> path, String op, String raw) {
        switch (op) {
            case "is_null":
                return cb.isNull(path);
            case "is_not_null":
                return cb.isNotNull(path);
            default:
                break;
        }
        if (raw == null) throw new ToolException("Filter on '" + fld.name() + "' with op '" + op + "' needs a value.");

        switch (op) {
            case "contains": {
                if (fld.kind() != Kind.STRING) throw new ToolException("'contains' only works on text fields; '" + fld.name() + "' is " + fld.kind() + ".");
                String escaped = raw.toLowerCase().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
                return cb.like(cb.lower((Expression<String>) path), "%" + escaped + "%", '\\');
            }
            case "in": {
                List<Object> values = new ArrayList<>();
                for (String part : raw.split(",")) values.add(coerce(fld, path, part.trim(), false));
                return path.in(values);
            }
            case "eq":
                if (fld.kind() == Kind.STRING) {
                    return cb.equal(cb.lower((Expression<String>) path), raw.toLowerCase());
                }
                return cb.equal(path, coerce(fld, path, raw, false));
            case "ne":
                if (fld.kind() == Kind.STRING) {
                    return cb.notEqual(cb.lower((Expression<String>) path), raw.toLowerCase());
                }
                return cb.notEqual(path, coerce(fld, path, raw, false));
            case "gt":
            case "gte":
            case "lt":
            case "lte": {
                if (fld.kind() == Kind.BOOLEAN || fld.kind() == Kind.UUID || fld.kind() == Kind.ENUM) {
                    throw new ToolException("'" + op + "' does not apply to " + fld.kind() + " field '" + fld.name() + "'.");
                }
                Comparable value = (Comparable) coerce(fld, path, raw, op.equals("gt") || op.equals("lte"));
                Expression<Comparable> expr = (Expression<Comparable>) path;
                return switch (op) {
                    case "gt" -> cb.greaterThan(expr, value);
                    case "gte" -> cb.greaterThanOrEqualTo(expr, value);
                    case "lt" -> cb.lessThan(expr, value);
                    default -> cb.lessThanOrEqualTo(expr, value);
                };
            }
            default:
                throw new ToolException("Unknown filter operator '" + op + "'.");
        }
    }

    /**
     * Converts the model's text value to the field's Java type.
     *
     * @param endOfDay for a date-only value on a DATETIME field, use the end of that day (inclusive upper
     *                 bounds, exclusive "greater than") instead of its start
     */
    private Object coerce(Field fld, Expression<?> path, String raw, boolean endOfDay) {
        try {
            switch (fld.kind()) {
                case NUMBER: {
                    Class<?> t = path.getJavaType();
                    if (t == Long.class || t == long.class) return Long.valueOf(raw.trim());
                    if (t == Integer.class || t == int.class) return Integer.valueOf(raw.trim());
                    return new BigDecimal(raw.trim());
                }
                case DATE:
                    return LocalDate.parse(raw.trim().substring(0, Math.min(10, raw.trim().length())));
                case DATETIME: {
                    String s = raw.trim();
                    LocalDateTime ldt;
                    if (s.length() <= 10) {
                        LocalDate d = LocalDate.parse(s);
                        ldt = endOfDay ? d.atTime(LocalTime.MAX) : d.atStartOfDay();
                    } else {
                        ldt = LocalDateTime.parse(s.length() > 19 ? s.substring(0, 19) : s);
                    }
                    // Meeting times are Instants (UTC); everything else is a local date-time.
                    return path.getJavaType() == Instant.class ? ldt.toInstant(ZoneOffset.UTC) : ldt;
                }
                case UUID:
                    return java.util.UUID.fromString(raw.trim());
                case BOOLEAN: {
                    String s = raw.trim().toLowerCase();
                    if (!s.equals("true") && !s.equals("false")) throw new IllegalArgumentException();
                    return Boolean.valueOf(s);
                }
                case ENUM: {
                    Class<?> t = path.getJavaType();
                    for (Object c : t.getEnumConstants()) {
                        if (((Enum<?>) c).name().equalsIgnoreCase(raw.trim())) return c;
                    }
                    throw new ToolException("'" + raw + "' is not a valid value for " + fld.name()
                            + ". Valid: " + Arrays.toString(t.getEnumConstants()));
                }
                default:
                    return raw;
            }
        } catch (ToolException e) {
            throw e;
        } catch (RuntimeException e) {
            throw new ToolException("Value '" + raw + "' is not valid for " + fld.kind() + " field '" + fld.name() + "'.");
        }
    }

    // ─── Field resolution ────────────────────────────────────────────────────

    private Field field(EntitySpec spec, String name) {
        if (name != null && name.startsWith("custom.")) {
            return customField(spec, name.substring("custom.".length()));
        }
        Field f = spec.fields().get(name);
        if (f == null) {
            throw new ToolException("Unknown field '" + name + "' on " + spec.key() + ". Valid fields: " + spec.fields().keySet()
                    + (spec.customType() != null ? " (plus custom.<name> custom properties)" : ""));
        }
        return f;
    }

    private Field customField(EntitySpec spec, String internalName) {
        if (spec.customType() == null) {
            throw new ToolException(spec.key() + " has no custom properties.");
        }
        CustomProperty p = customProperties.findByEntityTypeAndInternalName(spec.customType(), internalName)
                .filter(CustomProperty::isActive)
                .orElseThrow(() -> new ToolException("No active custom property '" + internalName + "' on " + spec.key()
                        + ". Custom properties are listed in the schema."));
        return switch (p.getDataType()) {
            case NUMBER -> QuerySchema.custom(internalName, p.getId(), "valueNumber", Kind.NUMBER, p.getLabel());
            case BOOLEAN -> QuerySchema.custom(internalName, p.getId(), "valueBoolean", Kind.BOOLEAN, p.getLabel());
            case DATE -> QuerySchema.custom(internalName, p.getId(), "valueDate", Kind.DATE, p.getLabel());
            case DATETIME -> QuerySchema.custom(internalName, p.getId(), "valueDatetime", Kind.DATETIME, p.getLabel());
            default -> QuerySchema.custom(internalName, p.getId(), "valueText", Kind.STRING, p.getLabel());
        };
    }

    // ─── Small helpers ───────────────────────────────────────────────────────

    private static Field requireField(Field f, String fn) {
        if (f == null) throw new ToolException("Aggregate '" + fn + "' needs a field.");
        return f;
    }

    private static List<JsonNode> list(JsonNode node) {
        List<JsonNode> out = new ArrayList<>();
        if (node != null && node.isArray()) node.forEach(out::add);
        return out;
    }

    private static int clamp(int v, int lo, int hi) {
        return Math.max(lo, Math.min(hi, v));
    }

    private static Object labelOrUnspecified(Object o) {
        return o == null || (o instanceof String s && s.isBlank()) ? "Unspecified" : o;
    }

    /** Makes values JSON-friendly and stable (enums by name, ids and temporals as text). */
    private static Object normalise(Object o) {
        if (o == null) return null;
        if (o instanceof Enum<?> e) return e.name();
        if (o instanceof UUID || o instanceof LocalDate || o instanceof LocalDateTime || o instanceof Instant) return o.toString();
        if (o instanceof BigDecimal b) return b.stripTrailingZeros().scale() < 0 ? b.setScale(0) : b;
        return o;
    }
}

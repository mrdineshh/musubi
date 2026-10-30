package com.econz.crm.report.builder;

import com.econz.crm.campaign.CampaignReportService;
import com.econz.crm.common.exception.ForbiddenException;
import com.econz.crm.property.CustomProperty;
import com.econz.crm.property.CustomPropertyRepository;
import com.econz.crm.property.CustomPropertyValue;
import com.econz.crm.property.CustomPropertyValueRepository;
import com.econz.crm.report.ReportQueryService;
import com.econz.crm.report.dto.ReportExportData;
import com.econz.crm.report.dto.ReportFilterRequest;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.text.NumberFormat;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.temporal.IsoFields;
import java.util.*;
import java.util.stream.Collectors;

/**
 * Executes a {@link ReportDefinition} against the CRM data the current user is allowed to see.
 *
 * <p>Record visibility is enforced by reusing the visibility-scoped queries of {@link ReportQueryService};
 * the builder can only ever narrow that set, never widen it. Everything the user can choose
 * (columns, filters, groupings, metrics, sort) is validated against {@link ReportFieldCatalog}.
 */
@Service
@RequiredArgsConstructor
public class ReportBuilderEngine {

    private static final int MAX_PAGE_SIZE = 200;
    private static final int CHART_MAX_LABELS = 40;
    private static final int CHART_MAX_SERIES = 10;
    private static final String EMPTY_LABEL = "(Empty)";
    private static final Set<String> RATE_FIELDS = Set.of("openRate", "clickRate", "replyRate");
    private static final String ME_SENTINEL = "__ME__";
    private static final ZoneId ZONE = ZoneId.of("Asia/Kolkata");

    private static final DateTimeFormatter DATE_FMT = DateTimeFormatter.ofPattern("dd/MM/yyyy");
    private static final DateTimeFormatter DATETIME_FMT = DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm");
    private static final DateTimeFormatter MONTH_FMT = DateTimeFormatter.ofPattern("MMM yyyy", Locale.ENGLISH);

    private static final List<String> DATE_PRESETS = List.of(
            "ALL", "TODAY", "LAST_7_DAYS", "LAST_30_DAYS", "LAST_90_DAYS",
            "THIS_MONTH", "LAST_MONTH", "THIS_QUARTER", "THIS_YEAR", "CUSTOM");
    private static final List<String> GRANULARITIES = List.of("DAY", "WEEK", "MONTH", "QUARTER", "YEAR");

    private final ReportQueryService queryService;
    private final ReportFieldCatalog catalog;
    private final CustomPropertyRepository customPropertyRepository;
    private final CustomPropertyValueRepository customPropertyValueRepository;
    private final CampaignReportService campaignReportService;
    private final RbacService rbacService;

    // ─── Public API ────────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public BuilderMetadata metadata(User user) {
        List<BuilderMetadata.ObjectInfo> objects = new ArrayList<>();
        for (ReportObject obj : ReportObject.values()) {
            if (obj == ReportObject.CAMPAIGNS && !rbacService.hasPermission(user, "campaign.view")) continue;
            if (obj == ReportObject.DEALS && !rbacService.hasPermission(user, "deal.view")) continue;
            List<BuilderMetadata.FieldInfo> fields = catalog.fields(obj).values().stream()
                    .map(f -> new BuilderMetadata.FieldInfo(
                            f.key(), f.label(), f.group(), f.type().name(),
                            f.key().startsWith(ReportFieldCatalog.CUSTOM_PREFIX),
                            f.groupable(),
                            FilterOp.allowedFor(f.type()).stream().map(Enum::name).sorted().toList(),
                            aggregationsFor(f.type())))
                    .toList();
            objects.add(new BuilderMetadata.ObjectInfo(
                    obj.name(), obj.label(), obj.entityKind(),
                    catalog.defaultColumns(obj), catalog.defaultDateField(obj), fields));
        }
        return new BuilderMetadata(objects, DATE_PRESETS, GRANULARITIES);
    }

    /** Distinct values of a text-like field across the records the user can see; used for filter pickers. */
    @Transactional(readOnly = true)
    public List<String> distinctValues(String objectKey, String fieldKey, User user) {
        ReportObject obj = ReportObject.parse(objectKey);
        Map<String, FieldDef> fields = catalog.fields(obj);
        FieldDef field = requireField(fields, fieldKey);
        if (!field.type().isTextual() && field.type() != FieldType.BOOLEAN) {
            return List.of();
        }
        List<ReportRecord> records = load(obj, user);
        preloadCustom(obj, records, Set.of(fieldKey));
        return records.stream()
                .map(field::read)
                .filter(Objects::nonNull)
                .map(v -> v instanceof Boolean b ? (b ? "Yes" : "No") : String.valueOf(v))
                .distinct()
                .sorted(String.CASE_INSENSITIVE_ORDER)
                .limit(300)
                .toList();
    }

    @Transactional(readOnly = true)
    public BuilderResult run(ReportDefinition def, User user) {
        Computed c = compute(def, user);
        int size = Math.max(1, Math.min(def.getSize(), MAX_PAGE_SIZE));
        int totalRows = c.rows.size();
        int totalPages = (int) Math.ceil((double) totalRows / size);
        int page = Math.max(0, Math.min(def.getPage(), Math.max(0, totalPages - 1)));
        int from = Math.min(page * size, totalRows);
        int to = Math.min(from + size, totalRows);

        List<Map<String, Object>> pageRows = c.rows.subList(from, to).stream().map(this::toJsonRow).toList();
        return new BuilderResult(c.mode, c.columns, pageRows, toJsonRow(c.totals), c.recordCount,
                page, size, totalRows, totalPages, c.chart);
    }

    @Transactional(readOnly = true)
    public ReportExportData export(ReportDefinition def, User user) {
        Computed c = compute(def, user);
        List<String> headers = c.columns.stream().map(BuilderResult.Column::label).toList();
        List<List<Object>> data = new ArrayList<>();
        for (Map<String, Object> row : c.rows) {
            data.add(c.columns.stream().map(col -> formatForExport(row.get(col.key()), col.type())).toList());
        }
        if (!c.totals.isEmpty()) {
            List<Object> totalRow = new ArrayList<>();
            boolean first = true;
            for (BuilderResult.Column col : c.columns) {
                Object v = c.totals.get(col.key());
                if (v != null) {
                    totalRow.add(formatForExport(v, col.type()));
                } else {
                    totalRow.add(first ? "Total" : "");
                }
                first = false;
            }
            data.add(totalRow);
        }
        String title = def.getTitle() != null && !def.getTitle().isBlank()
                ? def.getTitle().trim()
                : ReportObject.parse(def.getObject()).label() + " Report";
        return new ReportExportData(title, headers, data);
    }

    /** Throws IllegalArgumentException when the definition references anything unknown or unsupported. */
    public void validate(ReportDefinition def) {
        plan(def);
    }

    // ─── Planning & validation ─────────────────────────────────────────────────

    private record Plan(
            ReportObject object,
            Map<String, FieldDef> fields,
            List<String> columns,
            List<GroupSpec> groups,
            List<MetricSpec> metrics,
            boolean aggregate,
            Set<String> customKeys) {}

    private record GroupSpec(FieldDef field, String granularity) {}

    private record MetricSpec(FieldDef field, String agg, String label, FieldType type) {}

    private Plan plan(ReportDefinition def) {
        ReportObject obj = ReportObject.parse(def.getObject());
        Map<String, FieldDef> fields = catalog.fields(obj);
        Set<String> custom = new HashSet<>();

        List<GroupSpec> groups = new ArrayList<>();
        for (ReportDefinition.GroupBy g : safe(def.getGroupBy())) {
            FieldDef f = requireField(fields, g.getField());
            if (!f.groupable()) {
                throw new IllegalArgumentException("Cannot group by \"" + f.label() + "\".");
            }
            groups.add(new GroupSpec(f, f.type().isTemporal() ? normaliseGranularity(g.getGranularity()) : null));
            track(custom, f);
        }
        if (groups.size() > 2) {
            throw new IllegalArgumentException("A report can be grouped by at most two fields.");
        }

        List<MetricSpec> metrics = new ArrayList<>();
        for (ReportDefinition.Metric m : safe(def.getMetrics())) {
            metrics.add(buildMetric(m, fields, custom));
        }
        boolean aggregate = !groups.isEmpty() || !metrics.isEmpty();
        if (aggregate && metrics.isEmpty()) {
            metrics.add(new MetricSpec(null, "COUNT", "Count", FieldType.NUMBER));
        }
        if (metrics.size() > 6) {
            throw new IllegalArgumentException("A report can have at most six metrics.");
        }

        List<String> columns = new ArrayList<>();
        if (!aggregate) {
            List<String> requested = safe(def.getColumns());
            columns.addAll(requested.isEmpty() ? catalog.defaultColumns(obj) : requested);
            for (String key : columns) {
                track(custom, requireField(fields, key));
            }
        }

        for (ReportDefinition.FilterGroup group : safe(def.getFilters())) {
            for (ReportDefinition.Condition cond : safe(group.getConditions())) {
                FieldDef f = requireField(fields, cond.getField());
                FilterOp op = parseOp(cond.getOp());
                if (!FilterOp.allowedFor(f.type()).contains(op)) {
                    throw new IllegalArgumentException("Operator " + op + " is not valid for \"" + f.label() + "\".");
                }
                track(custom, f);
            }
        }
        if (def.getDateField() != null && !def.getDateField().isBlank()) {
            FieldDef f = requireField(fields, def.getDateField());
            if (!f.type().isTemporal()) {
                throw new IllegalArgumentException("\"" + f.label() + "\" is not a date field.");
            }
            track(custom, f);
        }
        if (def.getSortKey() != null && !def.getSortKey().isBlank() && !aggregate) {
            track(custom, requireField(fields, def.getSortKey()));
        }
        return new Plan(obj, fields, columns, groups, metrics, aggregate, custom);
    }

    private MetricSpec buildMetric(ReportDefinition.Metric m, Map<String, FieldDef> fields, Set<String> custom) {
        String agg = m.getAgg() == null ? "COUNT" : m.getAgg().trim().toUpperCase();
        if (!List.of("COUNT", "COUNT_DISTINCT", "SUM", "AVG", "MIN", "MAX").contains(agg)) {
            throw new IllegalArgumentException("Unsupported calculation: " + m.getAgg());
        }
        boolean noField = m.getField() == null || m.getField().isBlank() || "*".equals(m.getField());
        if (noField) {
            if (!agg.equals("COUNT")) {
                throw new IllegalArgumentException(agg + " needs a field.");
            }
            return new MetricSpec(null, "COUNT", labelOr(m, "Count"), FieldType.NUMBER);
        }
        FieldDef f = requireField(fields, m.getField());
        if (!aggregationsFor(f.type()).contains(agg)) {
            throw new IllegalArgumentException("Cannot calculate " + agg + " of \"" + f.label() + "\".");
        }
        track(custom, f);
        FieldType outType = agg.startsWith("COUNT") ? FieldType.NUMBER : f.type();
        String defaultLabel = switch (agg) {
            case "COUNT" -> "Count of " + f.label();
            case "COUNT_DISTINCT" -> "Unique " + f.label();
            case "SUM" -> "Total " + f.label();
            case "AVG" -> "Average " + f.label();
            case "MIN" -> "Min " + f.label();
            default -> "Max " + f.label();
        };
        return new MetricSpec(f, agg, labelOr(m, defaultLabel), outType);
    }

    private static String labelOr(ReportDefinition.Metric m, String fallback) {
        return m.getLabel() != null && !m.getLabel().isBlank() ? m.getLabel().trim() : fallback;
    }

    private static List<String> aggregationsFor(FieldType type) {
        if (type.isNumeric()) return List.of("COUNT", "COUNT_DISTINCT", "SUM", "AVG", "MIN", "MAX");
        if (type.isTemporal()) return List.of("COUNT", "COUNT_DISTINCT", "MIN", "MAX");
        return List.of("COUNT", "COUNT_DISTINCT");
    }

    private static void track(Set<String> custom, FieldDef f) {
        if (f.key().startsWith(ReportFieldCatalog.CUSTOM_PREFIX)) custom.add(f.key());
    }

    private static FieldDef requireField(Map<String, FieldDef> fields, String key) {
        FieldDef f = key == null ? null : fields.get(key);
        if (f == null) {
            throw new IllegalArgumentException("Unknown field: " + key);
        }
        return f;
    }

    private static FilterOp parseOp(String raw) {
        try {
            return FilterOp.valueOf(raw == null ? "" : raw.trim().toUpperCase());
        } catch (IllegalArgumentException e) {
            throw new IllegalArgumentException("Unknown filter operator: " + raw);
        }
    }

    private static String normaliseGranularity(String raw) {
        String g = raw == null || raw.isBlank() ? "MONTH" : raw.trim().toUpperCase();
        if (!GRANULARITIES.contains(g)) {
            throw new IllegalArgumentException("Unknown date grouping: " + raw);
        }
        return g;
    }

    private static <T> List<T> safe(List<T> list) {
        return list == null ? List.of() : list;
    }

    // ─── Computation ───────────────────────────────────────────────────────────

    private static final class Computed {
        String mode;
        List<BuilderResult.Column> columns = new ArrayList<>();
        List<Map<String, Object>> rows = new ArrayList<>();
        Map<String, Object> totals = new LinkedHashMap<>();
        long recordCount;
        BuilderResult.Chart chart;
    }

    private Computed compute(ReportDefinition def, User user) {
        Plan plan = plan(def);
        List<ReportRecord> records = load(plan.object(), user);
        preloadCustom(plan.object(), records, plan.customKeys());

        String dateKey = def.getDateField() != null && !def.getDateField().isBlank()
                ? def.getDateField() : catalog.defaultDateField(plan.object());
        FieldDef dateField = plan.fields().get(dateKey);
        LocalDate[] range = resolveRange(def);

        List<ReportRecord> filtered = new ArrayList<>();
        for (ReportRecord r : records) {
            if (!inRange(r, dateField, range)) continue;
            if (!passesFilters(def, plan, r, user)) continue;
            filtered.add(r);
        }

        Computed out = new Computed();
        out.recordCount = filtered.size();
        if (plan.aggregate()) {
            computeSummary(def, plan, filtered, out);
        } else {
            computeDetail(def, plan, filtered, out);
        }
        return out;
    }

    // ── Detail ──

    private void computeDetail(ReportDefinition def, Plan plan, List<ReportRecord> records, Computed out) {
        out.mode = "DETAIL";
        for (String key : plan.columns()) {
            FieldDef f = plan.fields().get(key);
            out.columns.add(new BuilderResult.Column(f.key(), f.label(), f.type().name(), "FIELD"));
        }

        List<ReportRecord> sorted = new ArrayList<>(records);
        String sortKey = def.getSortKey();
        if (sortKey != null && !sortKey.isBlank()) {
            FieldDef sf = plan.fields().get(sortKey);
            boolean desc = !"asc".equalsIgnoreCase(def.getSortDirection());
            Comparator<ReportRecord> cmp = (a, b) -> compareValues(sf.read(a), sf.read(b));
            sorted.sort(desc ? nullsLast(cmp.reversed(), sf) : nullsLast(cmp, sf));
        }

        String kind = plan.object().entityKind();
        for (ReportRecord r : sorted) {
            Map<String, Object> row = new LinkedHashMap<>();
            for (String key : plan.columns()) {
                row.put(key, plan.fields().get(key).read(r));
            }
            row.put("_id", r.id() != null ? r.id().toString() : null);
            row.put("_kind", kind);
            out.rows.add(row);
        }

        for (String key : plan.columns()) {
            FieldDef f = plan.fields().get(key);
            if (!f.type().isNumeric()) continue;
            if (plan.object() == ReportObject.CAMPAIGNS && RATE_FIELDS.contains(key)) continue; // percentages do not add up
            BigDecimal sum = BigDecimal.ZERO;
            boolean any = false;
            for (ReportRecord r : records) {
                BigDecimal n = toNumber(f.read(r));
                if (n != null) {
                    sum = sum.add(n);
                    any = true;
                }
            }
            if (any) out.totals.put(key, sum);
        }
    }

    /** Keeps empty values at the bottom regardless of sort direction. */
    private Comparator<ReportRecord> nullsLast(Comparator<ReportRecord> base, FieldDef f) {
        return (a, b) -> {
            Object va = f.read(a);
            Object vb = f.read(b);
            if (va == null && vb == null) return 0;
            if (va == null) return 1;
            if (vb == null) return -1;
            return base.compare(a, b);
        };
    }

    // ── Summary ──

    private static final class Group {
        final List<String> sortKeys;
        final List<String> labels;
        final MetricAcc[] accs;

        Group(List<String> sortKeys, List<String> labels, int metrics) {
            this.sortKeys = sortKeys;
            this.labels = labels;
            this.accs = new MetricAcc[metrics];
            for (int i = 0; i < metrics; i++) accs[i] = new MetricAcc();
        }
    }

    private void computeSummary(ReportDefinition def, Plan plan, List<ReportRecord> records, Computed out) {
        out.mode = "SUMMARY";
        List<GroupSpec> groups = plan.groups();
        List<MetricSpec> metrics = plan.metrics();

        for (int i = 0; i < groups.size(); i++) {
            GroupSpec g = groups.get(i);
            String label = g.field().label() + (g.granularity() != null ? " (" + capitalise(g.granularity()) + ")" : "");
            out.columns.add(new BuilderResult.Column("group_" + i, label, FieldType.TEXT.name(), "GROUP"));
        }
        for (int j = 0; j < metrics.size(); j++) {
            MetricSpec m = metrics.get(j);
            out.columns.add(new BuilderResult.Column("metric_" + j, m.label(), m.type().name(), "METRIC"));
        }

        Map<List<String>, Group> grouped = new LinkedHashMap<>();
        MetricAcc[] overall = new MetricAcc[metrics.size()];
        for (int j = 0; j < overall.length; j++) overall[j] = new MetricAcc();

        for (ReportRecord r : records) {
            for (int j = 0; j < metrics.size(); j++) {
                MetricSpec m = metrics.get(j);
                overall[j].add(m.field() == null ? Boolean.TRUE : m.field().read(r), m.field() == null);
            }
            if (groups.isEmpty()) continue;

            List<String> sortKeys = new ArrayList<>();
            List<String> labels = new ArrayList<>();
            for (GroupSpec g : groups) {
                String[] k = groupKey(g, r);
                sortKeys.add(k[0]);
                labels.add(k[1]);
            }
            Group grp = grouped.computeIfAbsent(sortKeys, k -> new Group(sortKeys, labels, metrics.size()));
            for (int j = 0; j < metrics.size(); j++) {
                MetricSpec m = metrics.get(j);
                grp.accs[j].add(m.field() == null ? Boolean.TRUE : m.field().read(r), m.field() == null);
            }
        }

        List<Group> ordered = new ArrayList<>(grouped.values());
        sortGroups(def, plan, ordered);
        if (def.getTopN() != null && def.getTopN() > 0 && ordered.size() > def.getTopN()) {
            ordered = new ArrayList<>(ordered.subList(0, def.getTopN()));
        }

        if (groups.isEmpty()) {
            Map<String, Object> row = new LinkedHashMap<>();
            for (int j = 0; j < metrics.size(); j++) {
                row.put("metric_" + j, overall[j].result(metrics.get(j)));
            }
            out.rows.add(row);
        } else {
            for (Group g : ordered) {
                Map<String, Object> row = new LinkedHashMap<>();
                for (int i = 0; i < groups.size(); i++) row.put("group_" + i, g.labels.get(i));
                for (int j = 0; j < metrics.size(); j++) row.put("metric_" + j, g.accs[j].result(metrics.get(j)));
                out.rows.add(row);
            }
        }

        for (int j = 0; j < metrics.size(); j++) {
            Object total = overall[j].result(metrics.get(j));
            if (total != null) out.totals.put("metric_" + j, total);
        }
        out.chart = buildChart(plan, out);
    }

    private void sortGroups(ReportDefinition def, Plan plan, List<Group> groups) {
        if (plan.groups().isEmpty()) return;
        String key = def.getSortKey();
        boolean desc = !"asc".equalsIgnoreCase(def.getSortDirection());
        Comparator<Group> cmp;
        if (key != null && key.startsWith("group_")) {
            int idx = parseIndex(key, "group_", plan.groups().size());
            cmp = Comparator.comparing((Group g) -> g.sortKeys.get(idx), String.CASE_INSENSITIVE_ORDER);
            if (desc) cmp = cmp.reversed();
        } else if (key != null && key.startsWith("metric_")) {
            int idx = parseIndex(key, "metric_", plan.metrics().size());
            MetricSpec m = plan.metrics().get(idx);
            cmp = (a, b) -> compareValues(a.accs[idx].result(m), b.accs[idx].result(m));
            if (desc) cmp = cmp.reversed();
        } else if (plan.groups().get(0).granularity() != null) {
            // Time series read left to right by default.
            cmp = (a, b) -> {
                for (int i = 0; i < a.sortKeys.size(); i++) {
                    int c = a.sortKeys.get(i).compareToIgnoreCase(b.sortKeys.get(i));
                    if (c != 0) return c;
                }
                return 0;
            };
        } else {
            MetricSpec m = plan.metrics().get(0);
            Comparator<Group> byMetric = (a, b) -> compareValues(a.accs[0].result(m), b.accs[0].result(m));
            cmp = byMetric.reversed();
        }
        groups.sort(cmp);
    }

    private static int parseIndex(String key, String prefix, int limit) {
        try {
            int idx = Integer.parseInt(key.substring(prefix.length()));
            if (idx >= 0 && idx < limit) return idx;
        } catch (NumberFormatException ignored) {
            // fall through
        }
        throw new IllegalArgumentException("Unknown sort column: " + key);
    }

    /** Returns {sortKey, displayLabel} for the record's value of a grouping field. */
    private String[] groupKey(GroupSpec g, ReportRecord r) {
        Object v = g.field().read(r);
        if (v == null) return new String[]{"￿", EMPTY_LABEL};
        if (g.granularity() != null) {
            LocalDate d = toDate(v);
            if (d == null) return new String[]{"￿", EMPTY_LABEL};
            return switch (g.granularity()) {
                case "DAY" -> new String[]{d.toString(), d.format(DATE_FMT)};
                case "WEEK" -> {
                    LocalDate monday = d.with(DayOfWeek.MONDAY);
                    yield new String[]{monday.toString(), "Week of " + monday.format(DATE_FMT)};
                }
                case "QUARTER" -> {
                    int q = d.get(IsoFields.QUARTER_OF_YEAR);
                    yield new String[]{d.getYear() + "-Q" + q, "Q" + q + " " + d.getYear()};
                }
                case "YEAR" -> new String[]{String.valueOf(d.getYear()), String.valueOf(d.getYear())};
                default -> new String[]{String.format("%04d-%02d", d.getYear(), d.getMonthValue()), d.format(MONTH_FMT)};
            };
        }
        if (v instanceof Boolean b) {
            String s = b ? "Yes" : "No";
            return new String[]{s, s};
        }
        String s = v instanceof BigDecimal n ? n.stripTrailingZeros().toPlainString() : String.valueOf(v);
        return new String[]{s, s};
    }

    private BuilderResult.Chart buildChart(Plan plan, Computed out) {
        List<MetricSpec> metrics = plan.metrics();
        List<Integer> numeric = new ArrayList<>();
        for (int j = 0; j < metrics.size(); j++) {
            if (metrics.get(j).type().isNumeric()) numeric.add(j);
        }
        if (plan.groups().isEmpty() || numeric.isEmpty() || out.rows.isEmpty()) return null;

        if (plan.groups().size() == 1) {
            boolean truncated = out.rows.size() > CHART_MAX_LABELS;
            List<Map<String, Object>> rows = out.rows.subList(0, Math.min(out.rows.size(), CHART_MAX_LABELS));
            List<String> labels = rows.stream().map(r -> String.valueOf(r.get("group_0"))).toList();
            List<BuilderResult.Series> series = new ArrayList<>();
            for (int j : numeric) {
                MetricSpec m = metrics.get(j);
                List<Number> values = rows.stream().map(r -> asNumber(r.get("metric_" + j))).toList();
                series.add(new BuilderResult.Series(m.label(), m.type().name(), values));
            }
            return new BuilderResult.Chart(labels, series, truncated);
        }

        // Two groupings: first = category axis, second = series (first numeric metric).
        int j = numeric.get(0);
        MetricSpec m = metrics.get(j);
        LinkedHashSet<String> cats = new LinkedHashSet<>();
        LinkedHashSet<String> subs = new LinkedHashSet<>();
        for (Map<String, Object> r : out.rows) {
            cats.add(String.valueOf(r.get("group_0")));
            subs.add(String.valueOf(r.get("group_1")));
        }
        boolean truncated = cats.size() > CHART_MAX_LABELS || subs.size() > CHART_MAX_SERIES;
        List<String> catList = cats.stream().limit(CHART_MAX_LABELS).toList();
        List<String> subList = subs.stream().limit(CHART_MAX_SERIES).toList();
        Map<String, Number> cell = new HashMap<>();
        for (Map<String, Object> r : out.rows) {
            cell.put(r.get("group_0") + "\u0000" + r.get("group_1"), asNumber(r.get("metric_" + j)));
        }
        List<BuilderResult.Series> series = new ArrayList<>();
        for (String sub : subList) {
            List<Number> values = catList.stream().map(c -> cell.getOrDefault(c + "\u0000" + sub, 0)).toList();
            series.add(new BuilderResult.Series(sub, m.type().name(), values));
        }
        return new BuilderResult.Chart(catList, series, truncated);
    }

    private static Number asNumber(Object v) {
        return v instanceof Number n ? n : 0;
    }

    private static String capitalise(String s) {
        return s.charAt(0) + s.substring(1).toLowerCase();
    }

    // ── Metric accumulator ──

    private static final class MetricAcc {
        long records;
        long nonNull;
        BigDecimal sum = BigDecimal.ZERO;
        Comparable<Object> min;
        Comparable<Object> max;
        final Set<String> distinct = new HashSet<>();

        @SuppressWarnings("unchecked")
        void add(Object value, boolean countRecord) {
            records++;
            if (countRecord || value == null) return;
            nonNull++;
            distinct.add(value instanceof BigDecimal n ? n.stripTrailingZeros().toPlainString() : String.valueOf(value));
            BigDecimal n = toNumber(value);
            if (n != null) sum = sum.add(n);
            Comparable<Object> cmp = null;
            if (n != null) cmp = (Comparable<Object>) (Comparable<?>) n;
            else if (value instanceof LocalDate d) cmp = (Comparable<Object>) (Comparable<?>) d;
            else if (value instanceof LocalDateTime dt) cmp = (Comparable<Object>) (Comparable<?>) dt;
            if (cmp != null) {
                if (min == null || cmp.compareTo(min) < 0) min = cmp;
                if (max == null || cmp.compareTo(max) > 0) max = cmp;
            }
        }

        Object result(MetricSpec m) {
            return switch (m.agg()) {
                case "COUNT" -> m.field() == null ? (Object) records : (Object) nonNull;
                case "COUNT_DISTINCT" -> (long) distinct.size();
                case "SUM" -> nonNull == 0 ? null : sum;
                case "AVG" -> nonNull == 0 ? null : sum.divide(BigDecimal.valueOf(nonNull), 2, RoundingMode.HALF_UP);
                case "MIN" -> min;
                default -> max;
            };
        }
    }

    // ─── Loading ───────────────────────────────────────────────────────────────

    private List<ReportRecord> load(ReportObject obj, User user) {
        ReportFilterRequest all = ReportFilterRequest.builder().build();
        return switch (obj) {
            case COMPANIES -> queryService.queryCompanies(all, user).stream()
                    .map(c -> new ReportRecord(c, c.getId())).collect(Collectors.toList());
            case CONTACTS -> queryService.queryContacts(all, user).stream()
                    .map(c -> new ReportRecord(c, c.getId())).collect(Collectors.toList());
            case DEALS -> {
                if (!rbacService.hasPermission(user, "deal.view")) {
                    throw new ForbiddenException("You do not have permission to report on deals.");
                }
                yield queryService.queryDeals(all, user).stream()
                        .map(d -> new ReportRecord(d, d.getId())).collect(Collectors.toList());
            }
            case ACTIVITIES -> queryService.queryActivities(all, user, null).stream()
                    .map(a -> new ReportRecord(a, a.getId())).collect(Collectors.toList());
            case CAMPAIGNS -> {
                if (!rbacService.hasPermission(user, "campaign.view")) {
                    throw new ForbiddenException("You do not have permission to report on campaigns.");
                }
                yield campaignReportService.rows(user).stream()
                        .map(r -> new ReportRecord(r, r.campaign().getId())).collect(Collectors.toList());
            }
        };
    }

    private void preloadCustom(ReportObject obj, List<ReportRecord> records, Set<String> keys) {
        if (obj.customPropertyType() == null) return;
        for (String key : keys) {
            if (!key.startsWith(ReportFieldCatalog.CUSTOM_PREFIX)) continue;
            String internalName = key.substring(ReportFieldCatalog.CUSTOM_PREFIX.length());
            Optional<CustomProperty> prop = customPropertyRepository
                    .findByEntityTypeAndInternalName(obj.customPropertyType(), internalName);
            if (prop.isEmpty()) continue;
            Map<UUID, Object> values = new HashMap<>();
            for (CustomPropertyValue v : customPropertyValueRepository.findByPropertyId(prop.get().getId())) {
                Object typed = switch (prop.get().getDataType()) {
                    case NUMBER -> v.getValueNumber();
                    case BOOLEAN -> v.getValueBoolean();
                    case DATE -> v.getValueDate();
                    case DATETIME -> v.getValueDatetime();
                    default -> v.getValueText() == null || v.getValueText().isBlank() ? null : v.getValueText();
                };
                if (typed != null) values.put(v.getEntityId(), typed);
            }
            for (ReportRecord r : records) {
                r.custom().put(key, values.get(r.id()));
            }
        }
    }

    // ─── Date range & filters ──────────────────────────────────────────────────

    private LocalDate[] resolveRange(ReportDefinition def) {
        String preset = def.getDatePreset() == null ? "ALL" : def.getDatePreset().trim().toUpperCase();
        LocalDate today = LocalDate.now(ZONE);
        return switch (preset) {
            case "TODAY" -> new LocalDate[]{today, today};
            case "LAST_7_DAYS" -> new LocalDate[]{today.minusDays(6), today};
            case "LAST_30_DAYS" -> new LocalDate[]{today.minusDays(29), today};
            case "LAST_90_DAYS" -> new LocalDate[]{today.minusDays(89), today};
            case "THIS_MONTH" -> new LocalDate[]{today.withDayOfMonth(1), today};
            case "LAST_MONTH" -> {
                LocalDate first = today.minusMonths(1).withDayOfMonth(1);
                yield new LocalDate[]{first, first.withDayOfMonth(first.lengthOfMonth())};
            }
            case "THIS_QUARTER" -> {
                int firstMonth = (today.getMonthValue() - 1) / 3 * 3 + 1;
                yield new LocalDate[]{LocalDate.of(today.getYear(), firstMonth, 1), today};
            }
            case "THIS_YEAR" -> new LocalDate[]{LocalDate.of(today.getYear(), 1, 1), today};
            case "CUSTOM" -> new LocalDate[]{parseDate(def.getDateFrom()), parseDate(def.getDateTo())};
            case "ALL" -> new LocalDate[]{null, null};
            default -> throw new IllegalArgumentException("Unknown date range: " + def.getDatePreset());
        };
    }

    private boolean inRange(ReportRecord r, FieldDef dateField, LocalDate[] range) {
        if (range[0] == null && range[1] == null) return true;
        LocalDate d = dateField == null ? null : toDate(dateField.read(r));
        if (d == null) return false;
        if (range[0] != null && d.isBefore(range[0])) return false;
        return range[1] == null || !d.isAfter(range[1]);
    }

    private boolean passesFilters(ReportDefinition def, Plan plan, ReportRecord r, User user) {
        boolean anyGroup = false;
        for (ReportDefinition.FilterGroup group : safe(def.getFilters())) {
            List<ReportDefinition.Condition> conds = safe(group.getConditions());
            if (conds.isEmpty()) continue;
            anyGroup = true;
            boolean all = true;
            for (ReportDefinition.Condition c : conds) {
                if (!matches(c, plan.fields().get(c.getField()), r, user)) {
                    all = false;
                    break;
                }
            }
            if (all) return true;
        }
        return !anyGroup;
    }

    private boolean matches(ReportDefinition.Condition c, FieldDef f, ReportRecord r, User user) {
        FilterOp op = parseOp(c.getOp());
        Object v = f.read(r);
        if (op == FilterOp.IS_EMPTY) return isEmpty(v);
        if (op == FilterOp.IS_NOT_EMPTY) return !isEmpty(v);

        switch (f.type()) {
            case BOOLEAN:
                boolean truthy = Boolean.TRUE.equals(v);
                return op == FilterOp.IS_TRUE ? truthy : !truthy;
            case NUMBER:
            case CURRENCY: {
                BigDecimal n = toNumber(v);
                if (n == null) return op == FilterOp.NOT_EQUALS;
                BigDecimal a = parseNumber(c.getValue());
                return switch (op) {
                    case EQUALS -> n.compareTo(a) == 0;
                    case NOT_EQUALS -> n.compareTo(a) != 0;
                    case GT -> n.compareTo(a) > 0;
                    case GTE -> n.compareTo(a) >= 0;
                    case LT -> n.compareTo(a) < 0;
                    case LTE -> n.compareTo(a) <= 0;
                    case BETWEEN -> n.compareTo(a) >= 0 && n.compareTo(parseNumber(c.getValue2())) <= 0;
                    default -> false;
                };
            }
            case DATE:
            case DATETIME: {
                LocalDate d = toDate(v);
                if (d == null) return false;
                return switch (op) {
                    case ON -> d.equals(parseDate(c.getValue()));
                    case BEFORE -> d.isBefore(parseDate(c.getValue()));
                    case AFTER -> d.isAfter(parseDate(c.getValue()));
                    case BETWEEN -> !d.isBefore(parseDate(c.getValue())) && !d.isAfter(parseDate(c.getValue2()));
                    case IN_LAST_DAYS -> {
                        int days = (int) parseNumber(c.getValue()).longValue();
                        LocalDate today = LocalDate.now(ZONE);
                        yield !d.isBefore(today.minusDays(Math.max(0, days - 1L))) && !d.isAfter(today);
                    }
                    default -> false;
                };
            }
            default: {
                String s = v == null ? "" : String.valueOf(v).toLowerCase();
                List<String> wanted = expand(c, user);
                return switch (op) {
                    case EQUALS -> !wanted.isEmpty() && s.equals(wanted.get(0));
                    case NOT_EQUALS -> wanted.isEmpty() || !s.equals(wanted.get(0));
                    case CONTAINS -> !wanted.isEmpty() && s.contains(wanted.get(0));
                    case NOT_CONTAINS -> wanted.isEmpty() || !s.contains(wanted.get(0));
                    case STARTS_WITH -> !wanted.isEmpty() && s.startsWith(wanted.get(0));
                    case IN -> wanted.contains(s);
                    case NOT_IN -> !wanted.contains(s);
                    default -> false;
                };
            }
        }
    }

    /** Lower-cased comparison values with the "__ME__" sentinel resolved to the current user. */
    private List<String> expand(ReportDefinition.Condition c, User user) {
        List<String> raw = new ArrayList<>();
        if (c.getValues() != null && !c.getValues().isEmpty()) raw.addAll(c.getValues());
        else if (c.getValue() != null) raw.add(c.getValue());
        List<String> out = new ArrayList<>();
        for (String s : raw) {
            if (s == null) continue;
            String t = ME_SENTINEL.equals(s.trim()) ? (user != null ? user.getDisplayName() : "") : s.trim();
            out.add(t.toLowerCase());
        }
        return out;
    }

    private static boolean isEmpty(Object v) {
        return v == null || (v instanceof String s && s.isBlank());
    }

    // ─── Value helpers ─────────────────────────────────────────────────────────

    private static BigDecimal toNumber(Object v) {
        if (v == null) return null;
        if (v instanceof BigDecimal b) return b;
        if (v instanceof Number n) return new BigDecimal(n.toString());
        return null;
    }

    private static LocalDate toDate(Object v) {
        if (v instanceof LocalDate d) return d;
        if (v instanceof LocalDateTime dt) return dt.toLocalDate();
        return null;
    }

    private static BigDecimal parseNumber(String s) {
        try {
            return new BigDecimal(s == null ? "" : s.trim().replace(",", ""));
        } catch (NumberFormatException e) {
            throw new IllegalArgumentException("\"" + s + "\" is not a valid number.");
        }
    }

    private static LocalDate parseDate(String s) {
        if (s == null || s.isBlank()) return null;
        try {
            return LocalDate.parse(s.trim().substring(0, Math.min(10, s.trim().length())));
        } catch (RuntimeException e) {
            throw new IllegalArgumentException("\"" + s + "\" is not a valid date (use YYYY-MM-DD).");
        }
    }

    @SuppressWarnings({"unchecked", "rawtypes"})
    private static int compareValues(Object a, Object b) {
        if (a == null && b == null) return 0;
        if (a == null) return -1;
        if (b == null) return 1;
        BigDecimal na = toNumber(a);
        BigDecimal nb = toNumber(b);
        if (na != null && nb != null) return na.compareTo(nb);
        if (a instanceof Comparable ca && a.getClass().isInstance(b)) return ca.compareTo(b);
        return String.valueOf(a).compareToIgnoreCase(String.valueOf(b));
    }

    // ─── Output conversion ─────────────────────────────────────────────────────

    /** Converts raw values to JSON-safe ones: temporal values become ISO strings. */
    private Map<String, Object> toJsonRow(Map<String, Object> row) {
        Map<String, Object> out = new LinkedHashMap<>();
        for (Map.Entry<String, Object> e : row.entrySet()) {
            Object v = e.getValue();
            if (v instanceof LocalDate || v instanceof LocalDateTime) v = v.toString();
            out.put(e.getKey(), v);
        }
        return out;
    }

    private static Object formatForExport(Object v, String type) {
        if (v == null) return "";
        if (v instanceof LocalDate d) return d.format(DATE_FMT);
        if (v instanceof LocalDateTime dt) return dt.format(DATETIME_FMT);
        if (v instanceof Boolean b) return b ? "Yes" : "No";
        if (v instanceof BigDecimal n) {
            if ("CURRENCY".equals(type)) {
                return NumberFormat.getCurrencyInstance(new Locale("en", "IN")).format(n);
            }
            return n.stripTrailingZeros().toPlainString();
        }
        return v;
    }
}

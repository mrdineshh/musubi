package com.econz.crm.report.builder;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import lombok.Data;

import java.util.ArrayList;
import java.util.List;

/**
 * Complete, serialisable description of a report. It is what the builder UI sends to run a report
 * and what a saved report stores, so it only uses JSON-friendly types (dates are ISO strings).
 *
 * <ul>
 *   <li>Detail report: no {@code groupBy} and no {@code metrics} - one row per record with {@code columns}.</li>
 *   <li>Summary report: {@code groupBy} and/or {@code metrics} - one row per group.</li>
 * </ul>
 */
@Data
@JsonIgnoreProperties(ignoreUnknown = true)
public class ReportDefinition {

    /** COMPANIES | CONTACTS | DEALS | ACTIVITIES */
    private String object;

    private String title;

    /** Field keys shown in a detail report, in display order. */
    private List<String> columns = new ArrayList<>();

    /** Filter groups: conditions inside a group are ANDed, groups are ORed. */
    private List<FilterGroup> filters = new ArrayList<>();

    /** Date field the range below applies to. Defaults to the object's creation/activity date. */
    private String dateField;

    /** ALL | TODAY | LAST_7_DAYS | LAST_30_DAYS | LAST_90_DAYS | THIS_MONTH | LAST_MONTH | THIS_QUARTER | THIS_YEAR | CUSTOM */
    private String datePreset = "ALL";

    private String dateFrom;
    private String dateTo;

    /** Up to two grouping dimensions. */
    private List<GroupBy> groupBy = new ArrayList<>();

    /** Aggregations. Empty with a groupBy means a single Count. */
    private List<Metric> metrics = new ArrayList<>();

    /** Output column key to sort by ("group_0", "metric_0" or a field key in detail mode). */
    private String sortKey;
    private String sortDirection = "desc";

    /** Keep only the first N groups after sorting (summary reports). Null means all. */
    private Integer topN;

    private int page = 0;
    private int size = 25;

    @Data
    @JsonIgnoreProperties(ignoreUnknown = true)
    public static class FilterGroup {
        private List<Condition> conditions = new ArrayList<>();
    }

    @Data
    @JsonIgnoreProperties(ignoreUnknown = true)
    public static class Condition {
        private String field;
        private String op;
        /** Single value (text, number, date, "n" for IN_LAST_DAYS). */
        private String value;
        /** Second value for BETWEEN. */
        private String value2;
        /** Multiple values for IN / NOT_IN. */
        private List<String> values = new ArrayList<>();
    }

    @Data
    @JsonIgnoreProperties(ignoreUnknown = true)
    public static class GroupBy {
        private String field;
        /** DAY | WEEK | MONTH | QUARTER | YEAR - only for date fields, default MONTH. */
        private String granularity;
    }

    @Data
    @JsonIgnoreProperties(ignoreUnknown = true)
    public static class Metric {
        /** Field key; null or "*" with COUNT means "number of records". */
        private String field;
        /** COUNT | COUNT_DISTINCT | SUM | AVG | MIN | MAX */
        private String agg = "COUNT";
        /** Optional display label. */
        private String label;
    }
}

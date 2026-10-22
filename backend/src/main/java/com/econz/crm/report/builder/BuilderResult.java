package com.econz.crm.report.builder;

import java.util.List;
import java.util.Map;

/** Response of a builder run. Cell values are raw typed values; the column type tells the UI how to format them. */
public record BuilderResult(
        String mode,
        List<Column> columns,
        List<Map<String, Object>> rows,
        Map<String, Object> totals,
        long recordCount,
        int page,
        int size,
        long totalRows,
        int totalPages,
        Chart chart) {

    /** type is a {@link FieldType} name; role is GROUP, METRIC or FIELD. */
    public record Column(String key, String label, String type, String role) {}

    /** Chart-ready series for summary reports. */
    public record Chart(List<String> labels, List<Series> series, boolean truncated) {}

    public record Series(String name, String type, List<Number> values) {}
}

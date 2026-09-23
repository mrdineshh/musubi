package com.econz.crm.report.dto;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * A single row in a report. Keys are column display names, values are cell values.
 * LinkedHashMap preserves insertion order so column order matches the declared headers.
 *
 * entityId / entityType are populated only for individual-entity rows
 * (e.g. deal-pipeline, email-threads) so the frontend can offer a direct navigation
 * link to the entity detail page. Aggregated rows leave these null.
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class ReportRow {
    private Map<String, Object> columns = new LinkedHashMap<>();

    /** UUID string of the underlying entity; null for aggregated rows. */
    private String entityId;

    /** Entity type string: "contact", "company", "deal", "activity"; null for aggregated rows. */
    private String entityType;
}

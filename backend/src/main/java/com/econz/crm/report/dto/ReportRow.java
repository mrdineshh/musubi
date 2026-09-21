package com.econz.crm.report.dto;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * A single row in a report. Keys are column display names, values are cell values.
 * LinkedHashMap preserves insertion order so column order matches the declared headers.
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class ReportRow {
    private Map<String, Object> columns = new LinkedHashMap<>();
}

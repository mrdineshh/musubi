package com.econz.crm.report.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.List;
import java.util.Map;

/**
 * Paginated report response.
 * Aggregated totals are computed across the full filtered dataset, not just the current page.
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class ReportResponse {

    /** Ordered list of column display names (used as table headers). */
    private List<String> headers;

    /** Rows for the current page only. */
    private List<ReportRow> rows;

    // ─── Pagination Metadata ───────────────────────────────────────────────

    private int page;
    private int size;
    private long totalElements;
    private int totalPages;

    // ─── Aggregated Totals (computed across full filtered dataset) ─────────

    /**
     * Map of aggregate label → value, e.g.:
     *   "Total Deal Amount" → "₹12,50,000"
     *   "Total Activities"  → "47"
     *   "Total Contacts"    → "32"
     */
    private Map<String, String> aggregates;
}

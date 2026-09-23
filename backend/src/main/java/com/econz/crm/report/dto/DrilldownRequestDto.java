package com.econz.crm.report.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.Map;

/**
 * Request DTO for the universal drill-down endpoint.
 * Carries the clicked row's column values (rowContext) as dimension filters,
 * plus the active page-level filters so the backend can reproduce the exact
 * record slice the user was looking at.
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class DrilldownRequestDto {

    /** Identifies which report the user was viewing (e.g. "contacts-by-lead-status"). */
    private String reportKey;

    /**
     * The clicked row's column map, e.g. {"Lead Status": "New", "Contact Count": "4"}.
     * The backend maps known dimension keys to DB predicates; count/value columns are ignored.
     */
    private Map<String, String> rowContext;

    // ── Active page-level filters (carried from the report filter toolbar) ──

    private String dateFrom;

    private String dateTo;

    private String stage;
    private String dealStage;
    private String ownerId;
    private String companyId;
    private String industry;
    private String lifecycleStage;
    private String leadStatus;
    private String companyType;
    private String activityType;
    private String status;
    private String direction;
    private String recordType;
    private String userId;

    @Builder.Default
    private int page = 0;

    @Builder.Default
    private int size = 25;
}

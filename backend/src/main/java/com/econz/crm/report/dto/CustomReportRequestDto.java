package com.econz.crm.report.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/**
 * Request payload for the controlled Report Builder.
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class CustomReportRequestDto {

    /** CRM Object: COMPANIES, CONTACTS, DEALS, ACTIVITIES, EMAILS */
    private String objectType;

    /** Custom report title */
    private String title;

    /** Allowlisted field names to display */
    private List<String> fields;

    @DateTimeFormat(iso = DateTimeFormat.ISO.DATE)
    private LocalDate dateFrom;

    @DateTimeFormat(iso = DateTimeFormat.ISO.DATE)
    private LocalDate dateTo;

    private String stage;
    private String industry;
    private String lifecycleStage;
    private String companyType;
    private String activityType;
    private String status;
    private String direction;
    private UUID ownerId;
    private UUID companyId;

    /** Optional grouping field */
    private String groupBy;

    /** Calculation: COUNT, SUM */
    private String calculation;

    /** Target field for SUM calculation (e.g. amount) */
    private String calculationField;

    /** Sort field */
    private String sortField;

    /** Sort direction: asc, desc */
    @Builder.Default
    private String sortDirection = "desc";

    @Builder.Default
    private int page = 0;

    @Builder.Default
    private int size = 25;
}

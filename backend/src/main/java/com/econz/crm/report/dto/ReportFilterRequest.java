package com.econz.crm.report.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;

import java.time.LocalDate;
import java.util.UUID;

/**
 * Filter request parameters for predefined CRM reports.
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class ReportFilterRequest {

    private String reportKey;
    private String title;

    @Builder.Default
    private int page = 0;

    @Builder.Default
    private int size = 25;

    @DateTimeFormat(iso = DateTimeFormat.ISO.DATE)
    private LocalDate dateFrom;

    @DateTimeFormat(iso = DateTimeFormat.ISO.DATE)
    private LocalDate dateTo;

    private String stage;
    private String dealStage;
    private UUID ownerId;
    private UUID companyId;
    private String industry;
    private String lifecycleStage;
    private String leadStatus;
    private String companyType;
    private String activityType;
    private String status;
    private String direction;
    private String recordType;
    private UUID userId;
    private Boolean unassignedOnly;

    public String getEffectiveStage() {
        return stage != null && !stage.isBlank() ? stage : dealStage;
    }
}

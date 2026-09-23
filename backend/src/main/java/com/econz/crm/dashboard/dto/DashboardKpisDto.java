package com.econz.crm.dashboard.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class DashboardKpisDto {
    private long totalCompanies;
    private long totalContacts;
    private long totalDeals;
    private BigDecimal totalDealValue;
    private String totalDealValueFormatted;
    private BigDecimal totalTopLine;
    private String totalTopLineFormatted;
    private BigDecimal totalBottomLine;
    private String totalBottomLineFormatted;
    private long totalActivities;
    private long trackedEmails;
}

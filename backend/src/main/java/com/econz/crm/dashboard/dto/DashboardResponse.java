package com.econz.crm.dashboard.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.List;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class DashboardResponse {
    private DashboardKpisDto kpis;
    private List<StageMetricDto> dealsByStage;
    private List<StageMetricDto> dealValueByStage;
    private List<TimeSeriesPointDto> companiesCreatedOverTime;
    private List<TimeSeriesPointDto> contactsCreatedOverTime;
    private List<TimeSeriesPointDto> dealsCreatedOverTime;
    private List<TypeCountDto> activitiesByType;
    private List<TimeSeriesPointDto> activitiesOverTime;
    private List<DirectionCountDto> sentVsReceivedEmails;
    private List<EmailTimeSeriesPointDto> emailActivityOverTime;
    private String dateFrom;
    private String dateTo;
    private String asOf;
    private String dataScopeNotice;
}

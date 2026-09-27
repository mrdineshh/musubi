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
public class TeamAnalyticsDto {
    private String teamId;
    private String teamName;
    
    /** Activity count per team member in selected period. */
    private List<BreakdownMetricDto> activitiesByRep;
    
    /** Deal count per sales representative in selected period. */
    private List<BreakdownMetricDto> dealsByRep;
    
    /** Total deal value per sales representative in selected period. */
    private List<BreakdownMetricDto> dealValueByRep;
    
    /** Pipeline stage distribution for the team in selected period. */
    private List<StageMetricDto> teamPipeline;

    /** Team creation analytics in selected period. */
    private long companiesCreated;
    private long contactsCreated;
    private long dealsCreated;
}

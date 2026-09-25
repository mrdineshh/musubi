package com.econz.crm.dashboard.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * Generic breakdown metric: a named entity (user/team/role) with counts/values.
 * Used for "Deals by Owner", "Activities by Rep", "Records by Team", etc.
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class BreakdownMetricDto {
    private String id;              // UUID or identifier
    private String label;           // Display name (user name, team name, role name)
    private long count;             // Primary count (deal count, activity count, etc.)
    private long secondaryCount;    // Secondary count (e.g. closed won, second metric)
    private String totalAmount;     // Formatted deal value (nullable)
    private double totalAmountRaw;  // Raw deal value for charting
    private String color;           // Chart color
}

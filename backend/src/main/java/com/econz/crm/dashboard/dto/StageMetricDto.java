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
public class StageMetricDto {
    private String stage;
    private long count;
    private BigDecimal totalAmount;
    private String totalAmountFormatted;
    private BigDecimal totalTopLine;
    private String totalTopLineFormatted;
    private BigDecimal totalBottomLine;
    private String totalBottomLineFormatted;
    private double percentage;
    private String color;
}

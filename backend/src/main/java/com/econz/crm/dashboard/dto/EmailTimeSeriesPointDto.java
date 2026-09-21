package com.econz.crm.dashboard.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class EmailTimeSeriesPointDto {
    private String period;
    private String date;
    private long sentCount;
    private long receivedCount;
    private long totalCount;
}

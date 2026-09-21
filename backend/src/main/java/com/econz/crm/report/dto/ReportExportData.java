package com.econz.crm.report.dto;

import lombok.AllArgsConstructor;
import lombok.Data;

import java.util.List;

/**
 * Typed container for export data sent to GoogleSheetsExportService.
 * Avoids unchecked cast warnings when extracting from a raw Map.
 */
@Data
@AllArgsConstructor
public class ReportExportData {
    private String title;
    private List<String> headers;
    private List<List<Object>> data;
}

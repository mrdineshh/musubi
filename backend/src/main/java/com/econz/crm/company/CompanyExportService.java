package com.econz.crm.company;

import lombok.RequiredArgsConstructor;
import org.apache.poi.ss.usermodel.*;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.List;

@Service
@RequiredArgsConstructor
public class CompanyExportService {

    private final CompanyRepository companyRepository;

    private static final String[] HEADERS = {
        "ID", "Company Name", "Domain", "Website", "Industry",
        "Employees", "Annual Revenue", "Phone", "Address", "City",
        "State/Region", "Country/Region", "Postal Code", "Company Type",
        "Lifecycle Stage", "Description", "LinkedIn", "Last Contacted",
        "Created At", "Updated At"
    };

    @Transactional(readOnly = true)
    public byte[] export(String search, String industry, String companyType, String lifecycleStage) {
        List<Company> companies = companyRepository.findAllForExport(
            blankToNull(search), blankToNull(industry),
            blankToNull(companyType), blankToNull(lifecycleStage)
        );

        try (Workbook wb = new XSSFWorkbook();
             ByteArrayOutputStream out = new ByteArrayOutputStream()) {

            Sheet sheet = wb.createSheet("Companies");
            CellStyle headerStyle = buildHeaderStyle(wb);

            // Header row
            Row headerRow = sheet.createRow(0);
            for (int i = 0; i < HEADERS.length; i++) {
                Cell cell = headerRow.createCell(i);
                cell.setCellValue(HEADERS[i]);
                cell.setCellStyle(headerStyle);
            }

            // Data rows
            int rowIdx = 1;
            for (Company c : companies) {
                Row row = sheet.createRow(rowIdx++);
                row.createCell(0).setCellValue(str(c.getId()));
                row.createCell(1).setCellValue(str(c.getCompanyName()));
                row.createCell(2).setCellValue(str(c.getDomain()));
                row.createCell(3).setCellValue(str(c.getWebsite()));
                row.createCell(4).setCellValue(str(c.getIndustry()));
                row.createCell(5).setCellValue(c.getNumberOfEmployees() != null ? c.getNumberOfEmployees() : 0);
                row.createCell(6).setCellValue(c.getAnnualRevenue() != null ? c.getAnnualRevenue().toPlainString() : "");
                row.createCell(7).setCellValue(str(c.getPhone()));
                row.createCell(8).setCellValue(str(c.getAddress()));
                row.createCell(9).setCellValue(str(c.getCity()));
                row.createCell(10).setCellValue(str(c.getStateRegion()));
                row.createCell(11).setCellValue(str(c.getCountryRegion()));
                row.createCell(12).setCellValue(str(c.getPostalCode()));
                row.createCell(13).setCellValue(str(c.getCompanyType()));
                row.createCell(14).setCellValue(str(c.getLifecycleStage()));
                row.createCell(15).setCellValue(str(c.getDescription()));
                row.createCell(16).setCellValue(str(c.getLinkedinCompanyPage()));
                row.createCell(17).setCellValue(c.getLastContacted() != null ? c.getLastContacted().toString() : "");
                row.createCell(18).setCellValue(c.getCreatedAt() != null ? c.getCreatedAt().toString() : "");
                row.createCell(19).setCellValue(c.getUpdatedAt() != null ? c.getUpdatedAt().toString() : "");
            }

            for (int i = 0; i < HEADERS.length; i++) sheet.autoSizeColumn(i);

            wb.write(out);
            return out.toByteArray();
        } catch (IOException e) {
            throw new RuntimeException("Failed to generate Companies Excel export", e);
        }
    }

    private CellStyle buildHeaderStyle(Workbook wb) {
        CellStyle style = wb.createCellStyle();
        Font font = wb.createFont();
        font.setBold(true);
        style.setFont(font);
        style.setFillForegroundColor(IndexedColors.GREY_25_PERCENT.getIndex());
        style.setFillPattern(FillPatternType.SOLID_FOREGROUND);
        return style;
    }

    private String str(Object val) {
        return val != null ? val.toString() : "";
    }

    private String blankToNull(String s) {
        return (s == null || s.isBlank()) ? null : s;
    }
}

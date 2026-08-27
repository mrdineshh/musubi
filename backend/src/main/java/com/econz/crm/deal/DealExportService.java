package com.econz.crm.deal;

import lombok.RequiredArgsConstructor;
import org.apache.poi.ss.usermodel.*;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.List;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class DealExportService {

    private final DealRepository dealRepository;

    private static final String[] HEADERS = {
        "ID", "Deal Name", "Amount", "Pipeline", "Deal Stage", "Close Date",
        "Deal Owner", "Deal Type", "Forecast Amount", "Currency", "Description",
        "Company ID", "Company Name", "Contacts", "Created At", "Updated At"
    };

    @Transactional(readOnly = true)
    public byte[] export(String search, UUID companyId, UUID contactId, String pipeline,
                         String dealStage, String dealType, UUID ownerId) {
        List<Deal> deals = dealRepository.findAllForExport(
            blankToNull(search), companyId, contactId,
            blankToNull(pipeline), blankToNull(dealStage),
            blankToNull(dealType), ownerId
        );

        try (Workbook wb = new XSSFWorkbook();
             ByteArrayOutputStream out = new ByteArrayOutputStream()) {

            Sheet sheet = wb.createSheet("Deals");
            CellStyle headerStyle = buildHeaderStyle(wb);

            Row headerRow = sheet.createRow(0);
            for (int i = 0; i < HEADERS.length; i++) {
                Cell cell = headerRow.createCell(i);
                cell.setCellValue(HEADERS[i]);
                cell.setCellStyle(headerStyle);
            }

            int rowIdx = 1;
            for (Deal d : deals) {
                Row row = sheet.createRow(rowIdx++);
                row.createCell(0).setCellValue(str(d.getId()));
                row.createCell(1).setCellValue(str(d.getDealName()));
                row.createCell(2).setCellValue(d.getAmount() != null ? d.getAmount().toPlainString() : "");
                row.createCell(3).setCellValue(str(d.getPipeline()));
                row.createCell(4).setCellValue(str(d.getDealStage()));
                row.createCell(5).setCellValue(d.getCloseDate() != null ? d.getCloseDate().toString() : "");
                row.createCell(6).setCellValue(d.getDealOwner() != null ? str(d.getDealOwner().getName()) : "");
                row.createCell(7).setCellValue(str(d.getDealType()));
                row.createCell(8).setCellValue(d.getForecastAmount() != null ? d.getForecastAmount().toPlainString() : "");
                row.createCell(9).setCellValue(str(d.getCurrency()));
                row.createCell(10).setCellValue(str(d.getDescription()));
                row.createCell(11).setCellValue(d.getCompany() != null ? str(d.getCompany().getId()) : "");
                row.createCell(12).setCellValue(d.getCompany() != null ? str(d.getCompany().getCompanyName()) : "");
                String contactNames = d.getDealContacts().stream()
                    .map(dc -> dc.getContact().getFirstName() + " " + dc.getContact().getLastName())
                    .collect(Collectors.joining(", "));
                row.createCell(13).setCellValue(contactNames);
                row.createCell(14).setCellValue(d.getCreatedAt() != null ? d.getCreatedAt().toString() : "");
                row.createCell(15).setCellValue(d.getUpdatedAt() != null ? d.getUpdatedAt().toString() : "");
            }

            for (int i = 0; i < HEADERS.length; i++) sheet.autoSizeColumn(i);

            wb.write(out);
            return out.toByteArray();
        } catch (IOException e) {
            throw new RuntimeException("Failed to generate Deals Excel export", e);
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

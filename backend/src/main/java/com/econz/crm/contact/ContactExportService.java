package com.econz.crm.contact;

import lombok.RequiredArgsConstructor;
import org.apache.poi.ss.usermodel.*;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class ContactExportService {

    private final ContactRepository contactRepository;

    private static final String[] HEADERS = {
        "ID", "First Name", "Last Name", "Email", "Phone", "Mobile Phone",
        "Job Title", "Company ID", "Company Name", "Lifecycle Stage",
        "Address", "City", "State/Region", "Country", "Postal Code",
        "Time Zone", "Created At", "Updated At"
    };

    @Transactional(readOnly = true)
    public byte[] export(String search, UUID companyId, String lifecycleStage) {
        List<Contact> contacts = contactRepository.findAllForExport(
            blankToNull(search), companyId, blankToNull(lifecycleStage)
        );

        try (Workbook wb = new XSSFWorkbook();
             ByteArrayOutputStream out = new ByteArrayOutputStream()) {

            Sheet sheet = wb.createSheet("Contacts");
            CellStyle headerStyle = buildHeaderStyle(wb);

            Row headerRow = sheet.createRow(0);
            for (int i = 0; i < HEADERS.length; i++) {
                Cell cell = headerRow.createCell(i);
                cell.setCellValue(HEADERS[i]);
                cell.setCellStyle(headerStyle);
            }

            int rowIdx = 1;
            for (Contact c : contacts) {
                Row row = sheet.createRow(rowIdx++);
                row.createCell(0).setCellValue(str(c.getId()));
                row.createCell(1).setCellValue(str(c.getFirstName()));
                row.createCell(2).setCellValue(str(c.getLastName()));
                row.createCell(3).setCellValue(str(c.getEmail()));
                row.createCell(4).setCellValue(str(c.getPhone()));
                row.createCell(5).setCellValue(str(c.getMobilePhone()));
                row.createCell(6).setCellValue(str(c.getJobTitle()));
                row.createCell(7).setCellValue(c.getCompany() != null ? str(c.getCompany().getId()) : "");
                row.createCell(8).setCellValue(c.getCompany() != null ? str(c.getCompany().getCompanyName()) : "");
                row.createCell(9).setCellValue(str(c.getLifecycleStage()));
                row.createCell(10).setCellValue(str(c.getAddress()));
                row.createCell(11).setCellValue(str(c.getCity()));
                row.createCell(12).setCellValue(str(c.getStateRegion()));
                row.createCell(13).setCellValue(str(c.getCountry()));
                row.createCell(14).setCellValue(str(c.getPostalCode()));
                row.createCell(15).setCellValue(str(c.getTimeZone()));
                row.createCell(16).setCellValue(c.getCreatedAt() != null ? c.getCreatedAt().toString() : "");
                row.createCell(17).setCellValue(c.getUpdatedAt() != null ? c.getUpdatedAt().toString() : "");
            }

            for (int i = 0; i < HEADERS.length; i++) sheet.autoSizeColumn(i);

            wb.write(out);
            return out.toByteArray();
        } catch (IOException e) {
            throw new RuntimeException("Failed to generate Contacts Excel export", e);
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

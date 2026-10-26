package com.econz.crm.common.export;

import org.junit.jupiter.api.Test;

import java.util.Collections;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

public class GoogleSheetsExportServiceTest {

    @Test
    void formulaLikeTextIsForcedToPlainText() {
        assertEquals("'=IMPORTDATA(\"http://x\")", GoogleSheetsExportService.sanitizeCell("=IMPORTDATA(\"http://x\")"));
        assertEquals("'@SUM(A1)", GoogleSheetsExportService.sanitizeCell("@SUM(A1)"));
        assertEquals("'+91 98765 43210", GoogleSheetsExportService.sanitizeCell("+91 98765 43210"));
        assertEquals("'-cmd|' /C calc'!A0", GoogleSheetsExportService.sanitizeCell("-cmd|' /C calc'!A0"));
    }

    @Test
    void numbersAndOrdinaryTextAreLeftAlone() {
        assertEquals("1500.50", GoogleSheetsExportService.sanitizeCell("1500.50"));
        assertEquals("-42", GoogleSheetsExportService.sanitizeCell("-42"));
        assertEquals("Acme Corp", GoogleSheetsExportService.sanitizeCell("Acme Corp"));
        assertEquals("", GoogleSheetsExportService.sanitizeCell(""));
    }

    @Test
    void leadingZeroCodesKeepTheirZeros() {
        assertEquals("'01234", GoogleSheetsExportService.sanitizeCell("01234"));
        assertEquals("0.5", GoogleSheetsExportService.sanitizeCell("0.5"));
    }

    @Test
    void overLongTextIsClippedBelowTheCellLimit() {
        String clipped = GoogleSheetsExportService.sanitizeCell("a".repeat(60_000));
        assertEquals(GoogleSheetsExportService.MAX_CELL_CHARS - 1, clipped.length());
    }

    @Test
    void exportBeyondTheCellLimitIsRejectedBeforeCallingGoogle() {
        GoogleSheetsExportService service = new GoogleSheetsExportService();
        List<String> headers = Collections.nCopies(100, "h");
        List<List<Object>> rows = Collections.nCopies(100_001, Collections.emptyList());
        SheetsExportException ex = assertThrows(SheetsExportException.class,
                () -> service.exportToSheets("ya29.fake", "Test", headers, rows));
        assertEquals("EXPORT_TOO_LARGE", ex.getCode());
    }
}

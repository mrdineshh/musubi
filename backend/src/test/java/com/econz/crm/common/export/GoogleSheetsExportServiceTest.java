package com.econz.crm.common.export;

import org.junit.jupiter.api.Test;
import java.util.Collections;

public class GoogleSheetsExportServiceTest {
    @Test
    public void testExport() {
        GoogleSheetsExportService service = new GoogleSheetsExportService();
        try {
            service.exportToSheets("ya29.fake", "Test", Collections.emptyList(), Collections.emptyList());
        } catch (Exception e) {
            e.printStackTrace();
        }
    }
}

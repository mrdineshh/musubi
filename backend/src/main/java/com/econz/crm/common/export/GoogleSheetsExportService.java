package com.econz.crm.common.export;

import com.google.api.client.googleapis.auth.oauth2.GoogleCredential;
import com.google.api.client.googleapis.javanet.GoogleNetHttpTransport;
import com.google.api.client.googleapis.json.GoogleJsonResponseException;
import com.google.api.client.json.gson.GsonFactory;
import com.google.api.services.sheets.v4.Sheets;
import com.google.api.services.sheets.v4.model.GridProperties;
import com.google.api.services.sheets.v4.model.Sheet;
import com.google.api.services.sheets.v4.model.SheetProperties;
import com.google.api.services.sheets.v4.model.Spreadsheet;
import com.google.api.services.sheets.v4.model.SpreadsheetProperties;
import com.google.api.services.sheets.v4.model.ValueRange;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.security.GeneralSecurityException;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;

@Service
public class GoogleSheetsExportService {

    /** Google Sheets allows 10 million cells per spreadsheet. */
    static final long MAX_CELLS = 10_000_000L;
    /** Google Sheets allows 50,000 characters in one cell. */
    static final int MAX_CELL_CHARS = 50_000;
    /** Rows per values.update call, so a large export is not one enormous request. */
    static final int ROWS_PER_WRITE = 5_000;

    private static final Pattern NUMERIC = Pattern.compile("^[+-]?(\\d+(\\.\\d*)?|\\.\\d+)$");
    private static final Pattern LEADING_ZERO_DIGITS = Pattern.compile("^0\\d+$");

    public String exportToSheets(String accessToken, String title, List<String> headers, List<List<Object>> data) {
        long cells = (long) (data.size() + 1) * Math.max(headers.size(), 1);
        if (cells > MAX_CELLS) {
            throw new SheetsExportException(HttpStatus.BAD_REQUEST, "EXPORT_TOO_LARGE",
                    "This export has too many cells for a single Google Sheet. Narrow the filters and try again.", null);
        }

        try {
            GoogleCredential credential = new GoogleCredential().setAccessToken(accessToken);
            Sheets sheetsService = new Sheets.Builder(
                    GoogleNetHttpTransport.newTrustedTransport(),
                    GsonFactory.getDefaultInstance(),
                    credential)
                    .setApplicationName("Econz CRM")
                    .build();

            // Create the spreadsheet with a grid already big enough for the data
            Spreadsheet spreadsheet = new Spreadsheet()
                    .setProperties(new SpreadsheetProperties().setTitle(title))
                    .setSheets(List.of(new Sheet().setProperties(new SheetProperties()
                            .setGridProperties(new GridProperties()
                                    .setRowCount(Math.max(data.size() + 1, 2))
                                    .setColumnCount(Math.max(headers.size(), 1))))));
            spreadsheet = sheetsService.spreadsheets().create(spreadsheet).execute();
            String spreadsheetId = spreadsheet.getSpreadsheetId();
            String sheetName = spreadsheet.getSheets().get(0).getProperties().getTitle();

            List<List<Object>> values = new ArrayList<>(data.size() + 1);
            values.add(new ArrayList<>(headers));
            values.addAll(data);

            for (int start = 0; start < values.size(); start += ROWS_PER_WRITE) {
                int end = Math.min(start + ROWS_PER_WRITE, values.size());
                List<List<Object>> chunk = new ArrayList<>(end - start);
                for (List<Object> row : values.subList(start, end)) {
                    chunk.add(sanitizeRow(row));
                }
                String range = "'" + sheetName.replace("'", "''") + "'!A" + (start + 1);
                sheetsService.spreadsheets().values()
                        .update(spreadsheetId, range, new ValueRange().setValues(chunk))
                        .setValueInputOption("USER_ENTERED")
                        .execute();
            }

            return spreadsheet.getSpreadsheetUrl();
        } catch (GoogleJsonResponseException e) {
            throw translate(e);
        } catch (IOException | GeneralSecurityException e) {
            throw new SheetsExportException(HttpStatus.BAD_GATEWAY, "GOOGLE_EXPORT_FAILED",
                    "Could not reach Google Sheets. Please try again.", e);
        }
    }

    private SheetsExportException translate(GoogleJsonResponseException e) {
        int status = e.getStatusCode();
        String details = e.getDetails() != null ? e.getDetails().getMessage() : e.getMessage();
        if (status == 401 || status == 403) {
            // The token was rejected, or lacks the Drive scope / Sheets API access
            return new SheetsExportException(HttpStatus.CONFLICT, "GOOGLE_EXPORT_AUTH",
                    "Google did not allow the export (" + details + "). Sign in with Google again and allow access to Drive.", e);
        }
        if (status == 429) {
            return new SheetsExportException(HttpStatus.SERVICE_UNAVAILABLE, "GOOGLE_EXPORT_RATE_LIMITED",
                    "Google is rate limiting exports right now. Please try again in a minute.", e);
        }
        return new SheetsExportException(HttpStatus.BAD_GATEWAY, "GOOGLE_EXPORT_FAILED",
                "Google Sheets rejected the export: " + details, e);
    }

    private List<Object> sanitizeRow(List<Object> row) {
        List<Object> out = new ArrayList<>(row.size());
        for (Object cell : row) {
            out.add(cell instanceof String s ? sanitizeCell(s) : cell);
        }
        return out;
    }

    /**
     * The values are written as USER_ENTERED so numbers and dates stay numbers and dates, which means Sheets also
     * evaluates text that looks like a formula. CRM text is user supplied, so anything that could run as a formula
     * (or lose its leading zeros) is forced to plain text with a leading apostrophe, and over-long text is clipped.
     */
    static String sanitizeCell(String s) {
        if (s.isEmpty()) return s;
        if (s.length() > MAX_CELL_CHARS - 1) {
            s = s.substring(0, MAX_CELL_CHARS - 1);
        }
        char first = s.charAt(0);
        boolean formulaLike = first == '=' || first == '@'
                || ((first == '+' || first == '-') && !NUMERIC.matcher(s).matches())
                || first == '\t' || first == '\r';
        if (formulaLike || LEADING_ZERO_DIGITS.matcher(s).matches()) {
            return "'" + s;
        }
        return s;
    }
}

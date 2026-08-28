package com.econz.crm.common.export;

import com.google.api.client.googleapis.auth.oauth2.GoogleCredential;
import com.google.api.client.googleapis.javanet.GoogleNetHttpTransport;
import com.google.api.client.json.gson.GsonFactory;
import com.google.api.services.sheets.v4.Sheets;
import com.google.api.services.sheets.v4.model.Spreadsheet;
import com.google.api.services.sheets.v4.model.SpreadsheetProperties;
import com.google.api.services.sheets.v4.model.ValueRange;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.security.GeneralSecurityException;
import java.util.ArrayList;
import java.util.List;

@Service
public class GoogleSheetsExportService {

    public String exportToSheets(String accessToken, String title, List<String> headers, List<List<Object>> data) {
        try {
            GoogleCredential credential = new GoogleCredential().setAccessToken(accessToken);
            Sheets sheetsService = new Sheets.Builder(
                    GoogleNetHttpTransport.newTrustedTransport(),
                    GsonFactory.getDefaultInstance(),
                    credential)
                    .setApplicationName("Econz CRM")
                    .build();

            // Create Spreadsheet
            Spreadsheet spreadsheet = new Spreadsheet()
                    .setProperties(new SpreadsheetProperties().setTitle(title));
            spreadsheet = sheetsService.spreadsheets().create(spreadsheet).execute();
            String spreadsheetId = spreadsheet.getSpreadsheetId();

            // Prepare Data
            List<List<Object>> values = new ArrayList<>();
            values.add(new ArrayList<>(headers));
            values.addAll(data);

            ValueRange body = new ValueRange().setValues(values);
            String sheetName = spreadsheet.getSheets().get(0).getProperties().getTitle();
            String range = "'" + sheetName + "'";
            sheetsService.spreadsheets().values()
                    .update(spreadsheetId, range, body)
                    .setValueInputOption("USER_ENTERED")
                    .execute();

            return spreadsheet.getSpreadsheetUrl();
        } catch (com.google.api.client.googleapis.json.GoogleJsonResponseException e) {
            String details = e.getDetails() != null ? e.getDetails().getMessage() : e.getMessage();
            throw new RuntimeException("Google API Error: " + details, e);
        } catch (IOException | GeneralSecurityException e) {
            throw new RuntimeException("Failed to export to Google Sheets: " + e.getMessage(), e);
        }
    }
}

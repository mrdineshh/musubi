import com.google.api.client.googleapis.auth.oauth2.GoogleCredential;
import com.google.api.client.googleapis.javanet.GoogleNetHttpTransport;
import com.google.api.client.json.gson.GsonFactory;
import com.google.api.services.sheets.v4.Sheets;
import com.google.api.services.sheets.v4.model.Spreadsheet;
import com.google.api.services.sheets.v4.model.SpreadsheetProperties;

public class TestSheets {
    public static void main(String[] args) {
        try {
            GoogleCredential credential = new GoogleCredential().setAccessToken("ya29.fake");
            Sheets sheetsService = new Sheets.Builder(
                    GoogleNetHttpTransport.newTrustedTransport(),
                    GsonFactory.getDefaultInstance(),
                    credential)
                    .setApplicationName("Econz CRM")
                    .build();
            Spreadsheet spreadsheet = new Spreadsheet()
                    .setProperties(new SpreadsheetProperties().setTitle("Test"));
            sheetsService.spreadsheets().create(spreadsheet).execute();
            System.out.println("Success");
        } catch (Exception e) {
            e.printStackTrace();
        }
    }
}

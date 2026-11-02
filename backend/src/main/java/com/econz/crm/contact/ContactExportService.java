package com.econz.crm.contact;

import com.econz.crm.common.export.GoogleSheetsExportService;
import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.*;

@Service
@RequiredArgsConstructor
public class ContactExportService {

    private final ContactService contactService;
    private final com.econz.crm.view.SavedViewService savedViewService;
    private final GoogleSheetsExportService googleSheetsExportService;

    private static final String[] HEADERS = {
        "ID", "First Name", "Last Name", "Email", "Phone", "Mobile Phone",
        "Job Title", "Company ID", "Company Name", "Lifecycle Stage", "Lead Status",
        "Address", "City", "State/Region", "Country", "Postal Code",
        "Time Zone", "Created At", "Updated At"
    };

    private String str(Object val) {
        return val != null ? val.toString() : "";
    }

    @Transactional(readOnly = true)
    public String exportToGoogleSheets(String search, String sort, String direction,
                                        UUID companyId, String lifecycleStage, String leadStatus,
                                        String ownerId, String teamId, UUID viewId,
                                        String googleToken, User actor) {
        List<Contact> contacts = contactService.getForExport(
            search, companyId, lifecycleStage, leadStatus, ownerId, teamId, viewId, sort, direction, actor
        );

        List<List<Object>> data = new ArrayList<>();
        for (Contact c : contacts) {
            List<Object> row = new ArrayList<>();
            row.add(str(c.getId()));
            row.add(str(c.getFirstName()));
            row.add(str(c.getLastName()));
            row.add(str(c.getEmail()));
            row.add(str(c.getPhone()));
            row.add(str(c.getMobilePhone()));
            row.add(str(c.getJobTitle()));
            row.add(c.getCompany() != null ? str(c.getCompany().getId()) : "");
            row.add(c.getCompany() != null ? str(c.getCompany().getCompanyName()) : "");
            row.add(str(c.getLifecycleStage()));
            row.add(str(c.getLeadStatus()));
            row.add(str(c.getAddress()));
            row.add(str(c.getCity()));
            row.add(str(c.getStateRegion()));
            row.add(str(c.getCountry()));
            row.add(str(c.getPostalCode()));
            row.add(str(c.getTimeZone()));
            row.add(c.getCreatedAt() != null ? c.getCreatedAt().toString() : "");
            row.add(c.getUpdatedAt() != null ? c.getUpdatedAt().toString() : "");
            data.add(row);
        }

        String viewSuffix = "";
        if (viewId != null) {
            try {
                viewSuffix = " (" + savedViewService.findOrThrow(viewId).getName() + ")";
            } catch (Exception ignored) {}
        }

        String title = "Econz CRM - Contacts" + viewSuffix + " - " + LocalDate.now().format(DateTimeFormatter.ofPattern("dd/MM/yyyy"));
        return googleSheetsExportService.exportToSheets(googleToken, title, Arrays.asList(HEADERS), data);
    }
}

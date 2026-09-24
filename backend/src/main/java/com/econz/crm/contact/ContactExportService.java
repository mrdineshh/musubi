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

    private final ContactRepository contactRepository;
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

    private String blankToNull(String s) {
        return (s == null || s.isBlank()) ? null : s;
    }

    @Transactional(readOnly = true)
    public String exportToGoogleSheets(String search, UUID companyId, String lifecycleStage, String leadStatus, String googleToken, User actor) {
        List<Contact> contacts = contactRepository.findAllForExport(
            blankToNull(search), companyId, blankToNull(lifecycleStage),
            blankToNull(leadStatus),
            null, false,
            null, false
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

        String title = "Econz CRM - Contacts - " + LocalDate.now().format(DateTimeFormatter.ISO_LOCAL_DATE);
        return googleSheetsExportService.exportToSheets(googleToken, title, Arrays.asList(HEADERS), data);
    }
}

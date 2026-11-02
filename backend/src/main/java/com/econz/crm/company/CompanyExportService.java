package com.econz.crm.company;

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
public class CompanyExportService {

    private final CompanyService companyService;
    private final com.econz.crm.view.SavedViewService savedViewService;
    private final GoogleSheetsExportService googleSheetsExportService;

    private static final String[] HEADERS = {
        "ID", "Company Name", "Domain", "Website", "Industry",
        "Employees", "Annual Revenue", "Phone", "Address", "City",
        "State/Region", "Country/Region", "Postal Code", "Company Type",
        "Lifecycle Stage", "Description", "LinkedIn", "Last Contacted",
        "Created At", "Updated At"
    };

    private String str(Object val) {
        return val != null ? val.toString() : "";
    }

    @Transactional(readOnly = true)
    public String exportToGoogleSheets(String search, String sort, String direction,
                                        String industry, String companyType, String lifecycleStage,
                                        String ownerId, String teamId, UUID viewId,
                                        String googleToken, User actor) {
        List<Company> companies = companyService.getForExport(
            search, industry, companyType, lifecycleStage, ownerId, teamId, viewId, sort, direction, actor
        );

        List<List<Object>> data = new ArrayList<>();
        for (Company c : companies) {
            List<Object> row = new ArrayList<>();
            row.add(str(c.getId()));
            row.add(str(c.getCompanyName()));
            row.add(str(c.getDomain()));
            row.add(str(c.getWebsite()));
            row.add(str(c.getIndustry()));
            row.add(c.getNumberOfEmployees() != null ? c.getNumberOfEmployees() : "");
            row.add(c.getAnnualRevenue() != null ? c.getAnnualRevenue().toPlainString() : "");
            row.add(str(c.getPhone()));
            row.add(str(c.getAddress()));
            row.add(str(c.getCity()));
            row.add(str(c.getStateRegion()));
            row.add(str(c.getCountryRegion()));
            row.add(str(c.getPostalCode()));
            row.add(str(c.getCompanyType()));
            row.add(str(c.getLifecycleStage()));
            row.add(str(c.getDescription()));
            row.add(str(c.getLinkedinCompanyPage()));
            row.add(str(c.getLastContacted()));
            row.add(str(c.getCreatedAt()));
            row.add(str(c.getUpdatedAt()));
            data.add(row);
        }

        String viewSuffix = "";
        if (viewId != null) {
            try {
                viewSuffix = " (" + savedViewService.findOrThrow(viewId).getName() + ")";
            } catch (Exception ignored) {}
        }

        String title = "Econz CRM - Companies" + viewSuffix + " - " + LocalDate.now().format(DateTimeFormatter.ofPattern("dd/MM/yyyy"));
        return googleSheetsExportService.exportToSheets(googleToken, title, Arrays.asList(HEADERS), data);
    }
}

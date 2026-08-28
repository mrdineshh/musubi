package com.econz.crm.company;

import com.econz.crm.common.export.GoogleSheetsExportService;

import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

@Service
@RequiredArgsConstructor
public class CompanyExportService {

    private final CompanyRepository companyRepository;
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

    private String blankToNull(String s) {
        return (s == null || s.isBlank()) ? null : s;
    }

    @Transactional(readOnly = true)
    public String exportToGoogleSheets(String search, String industry, String companyType, String lifecycleStage, String googleToken) {
        List<Company> companies = companyRepository.findAllForExport(
            blankToNull(search), blankToNull(industry),
            blankToNull(companyType), blankToNull(lifecycleStage)
        );

        List<List<Object>> data = new ArrayList<>();
        for (Company c : companies) {
            List<Object> row = new ArrayList<>();
            row.add(str(c.getId()));
            row.add(str(c.getCompanyName()));
            row.add(str(c.getDomain()));
            row.add(str(c.getWebsite()));
            row.add(str(c.getIndustry()));
            row.add(c.getNumberOfEmployees() != null ? c.getNumberOfEmployees() : 0);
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
            row.add(c.getLastContacted() != null ? c.getLastContacted().toString() : "");
            row.add(c.getCreatedAt() != null ? c.getCreatedAt().toString() : "");
            row.add(c.getUpdatedAt() != null ? c.getUpdatedAt().toString() : "");
            data.add(row);
        }

        String title = "Econz CRM - Companies - " + LocalDate.now().format(DateTimeFormatter.ISO_LOCAL_DATE);
        return googleSheetsExportService.exportToSheets(googleToken, title, Arrays.asList(HEADERS), data);
    }
}

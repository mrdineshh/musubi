package com.econz.crm.deal;

import com.econz.crm.common.export.GoogleSheetsExportService;
import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class DealExportService {

    private final DealRepository dealRepository;
    private final GoogleSheetsExportService googleSheetsExportService;

    private static final String[] HEADERS = {
        "ID", "Deal Name", "Amount", "Top Line", "Bottom Line", "Pipeline", "Deal Stage", "Close Date",
        "Deal Owner", "Deal Type", "Currency", "Description",
        "Company ID", "Company Name", "Contacts", "Created At", "Updated At"
    };

    private String str(Object val) {
        return val != null ? val.toString() : "";
    }

    private String blankToNull(String s) {
        return (s == null || s.isBlank()) ? null : s;
    }

    @Transactional(readOnly = true)
    public String exportToGoogleSheets(String search, UUID companyId, UUID contactId, String pipeline,
                                        String dealStage, String dealType, UUID ownerId, String googleToken, User actor) {
        List<Deal> deals = dealRepository.findAllForExport(
            blankToNull(search), companyId, contactId,
            blankToNull(pipeline), blankToNull(dealStage),
            blankToNull(dealType), ownerId,
            null, false
        );

        List<List<Object>> data = new ArrayList<>();
        for (Deal d : deals) {
            List<Object> row = new ArrayList<>();
            row.add(str(d.getId()));
            row.add(str(d.getDealName()));
            row.add(d.getAmount() != null ? d.getAmount().toPlainString() : "");
            row.add(d.getTopLine() != null ? d.getTopLine().toPlainString() : "");
            row.add(d.getBottomLine() != null ? d.getBottomLine().toPlainString() : "");
            row.add(str(d.getPipeline()));
            row.add(str(d.getDealStage()));
            row.add(d.getCloseDate() != null ? d.getCloseDate().toString() : "");
            row.add(d.getDealOwner() != null ? str(d.getDealOwner().getName()) : "");
            row.add(str(d.getDealType()));
            row.add(str(d.getCurrency()));
            row.add(str(d.getDescription()));
            row.add(d.getCompany() != null ? str(d.getCompany().getId()) : "");
            row.add(d.getCompany() != null ? str(d.getCompany().getCompanyName()) : "");
            String contactNames = d.getDealContacts().stream()
                .map(dc -> dc.getContact().getFirstName() + " " + dc.getContact().getLastName())
                .collect(Collectors.joining(", "));
            row.add(contactNames);
            row.add(d.getCreatedAt() != null ? d.getCreatedAt().toString() : "");
            row.add(d.getUpdatedAt() != null ? d.getUpdatedAt().toString() : "");
            data.add(row);
        }

        String title = "Econz CRM - Deals - " + LocalDate.now().format(DateTimeFormatter.ISO_LOCAL_DATE);
        return googleSheetsExportService.exportToSheets(googleToken, title, Arrays.asList(HEADERS), data);
    }
}

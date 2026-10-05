package com.econz.crm.email.extension.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.UUID;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class ExtensionCreateContactResponse {

    private UUID contactId;
    private String contactName;
    private String contactEmail;
    private UUID companyId;
    private String companyName;
    private UUID ownerUserId;
    private String ownerName;

    /**
     * If gmailThreadId was provided and stored:
     */
    private UUID crmThreadId;
    private String storeStatus;
}

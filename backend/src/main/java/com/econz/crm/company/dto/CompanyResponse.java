package com.econz.crm.company.dto;

import com.econz.crm.company.Company;
import com.econz.crm.ownership.dto.OwnerSummary;
import com.econz.crm.team.dto.TeamSummaryResponse;
import lombok.Builder;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.UUID;

@Data
@Builder
public class CompanyResponse {

    private UUID id;
    private String companyName;
    private String domain;
    private String website;
    private String industry;
    private Long numberOfEmployees;
    private BigDecimal annualRevenue;
    private String phone;
    private String address;
    private String city;
    private String stateRegion;
    private String countryRegion;
    private String postalCode;
    private String companyType;
    private String lifecycleStage;
    private String description;
    private String linkedinCompanyPage;
    private LocalDateTime lastContacted;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
    private UUID createdById;
    private String createdByName;
    private UUID updatedById;
    private String updatedByName;
    /** Primary owner. Null when unassigned. */
    private OwnerSummary owner;
    /** Assigned team. Null when not assigned to any team. */
    private TeamSummaryResponse assignedTeam;

    public static CompanyResponse from(Company c) {
        return CompanyResponse.builder()
                .id(c.getId())
                .companyName(c.getCompanyName())
                .domain(c.getDomain())
                .website(c.getWebsite())
                .industry(c.getIndustry())
                .numberOfEmployees(c.getNumberOfEmployees())
                .annualRevenue(c.getAnnualRevenue())
                .phone(c.getPhone())
                .address(c.getAddress())
                .city(c.getCity())
                .stateRegion(c.getStateRegion())
                .countryRegion(c.getCountryRegion())
                .postalCode(c.getPostalCode())
                .companyType(c.getCompanyType())
                .lifecycleStage(c.getLifecycleStage())
                .description(c.getDescription())
                .linkedinCompanyPage(c.getLinkedinCompanyPage())
                .lastContacted(c.getLastContacted())
                .createdAt(c.getCreatedAt())
                .updatedAt(c.getUpdatedAt())
                .createdById(c.getCreatedBy() != null ? c.getCreatedBy().getId() : null)
                .createdByName(c.getCreatedBy() != null ? c.getCreatedBy().getDisplayName() : null)
                .updatedById(c.getUpdatedBy() != null ? c.getUpdatedBy().getId() : null)
                .updatedByName(c.getUpdatedBy() != null ? c.getUpdatedBy().getDisplayName() : null)
                .owner(c.getOwner() != null
                        ? new OwnerSummary(c.getOwner().getId(), c.getOwner().getDisplayName(), c.getOwner().getEmail())
                        : null)
                .assignedTeam(c.getAssignedTeam() != null
                        ? new TeamSummaryResponse(c.getAssignedTeam().getId(), c.getAssignedTeam().getName(), c.getAssignedTeam().isActive())
                        : null)
                .build();
    }
}

package com.econz.crm.company.dto;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Min;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDateTime;

/**
 * PATCH DTO — all fields are optional.
 * The service only updates fields that are non-null in this object.
 */
@Data
public class CompanyUpdateRequest {

    // companyName — if present, validated in service to be non-blank
    private String companyName;

    private String domain;
    private String website;
    private String industry;

    @Min(value = 0, message = "Number of employees cannot be negative.")
    private Long numberOfEmployees;

    @DecimalMin(value = "0.0", inclusive = true, message = "Annual revenue cannot be negative.")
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

    private java.util.UUID assignedTeamId;
    private Boolean unassignTeam;

    /** Optional legal and tax numbers. They are kept on the company's account profile and checked there. */
    @jakarta.validation.constraints.Size(max = 50) private String gstNumber;
    @jakarta.validation.constraints.Size(max = 50) private String panNumber;
    @jakarta.validation.constraints.Size(max = 50) private String vatNumber;
}

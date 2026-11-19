package com.econz.crm.company.dto;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@Data
public class CompanyCreateRequest {

    @NotBlank(message = "Company name is required.")
    private String companyName;

    @NotBlank(message = "Domain is required.")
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

    /**
     * Optional. If omitted, the authenticated user becomes the owner.
     * Requires company.assign_owner permission when a different user is specified.
     */
    private java.util.UUID ownerId;

    /**
     * Optional. Assigned team ID.
     */
    private java.util.UUID assignedTeamId;

    /**
     * The company's account manager. Every company has one: when left out it is the person creating the company, and a
     * Marketing user (who cannot be one) must choose someone.
     */
    private java.util.UUID accountManagerId;

    /** Optional legal and tax numbers. They are kept on the company's account profile and checked there. */
    @jakarta.validation.constraints.Size(max = 50) private String gstNumber;
    @jakarta.validation.constraints.Size(max = 50) private String panNumber;
    @jakarta.validation.constraints.Size(max = 50) private String vatNumber;
}

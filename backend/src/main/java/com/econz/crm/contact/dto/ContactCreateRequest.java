package com.econz.crm.contact.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import lombok.Data;

import java.util.UUID;

@Data
public class ContactCreateRequest {

    @NotBlank(message = "First name is required.")
    private String firstName;

    @NotBlank(message = "Last name is required.")
    private String lastName;

    @NotBlank(message = "Email is required.")
    @Email(message = "Email must be a valid email address.")
    private String email;

    /**
     * Optional. If omitted, the contact is created without an associated company.
     */
    private UUID companyId;

    /**
     * Optional company name text — used if companyId is null to resolve or create a company.
     */
    private String companyName;

    /**
     * Optional company domain — used when creating or resolving a company with companyName.
     */
    private String companyDomain;

    private String phone;
    private String mobilePhone;
    private String jobTitle;
    private String lifecycleStage;
    private String leadStatus;
    private String address;
    private String city;
    private String stateRegion;
    private String country;
    private String postalCode;
    private String timeZone;

    /**
     * Optional. If omitted, the authenticated user becomes the owner.
     * Requires contact.assign_owner permission when a different user is specified.
     */
    private UUID ownerId;

    /**
     * Optional. Assigned team ID.
     */
    private UUID assignedTeamId;
}

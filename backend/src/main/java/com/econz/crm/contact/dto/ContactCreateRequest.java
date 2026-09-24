package com.econz.crm.contact.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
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

    @NotNull(message = "Company ID is required.")
    private UUID companyId;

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

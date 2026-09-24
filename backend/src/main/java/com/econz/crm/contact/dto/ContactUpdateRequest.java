package com.econz.crm.contact.dto;

import jakarta.validation.constraints.Email;
import lombok.Data;

import java.util.UUID;

/**
 * PATCH DTO — all fields optional.
 * The service only updates non-null fields.
 */
@Data
public class ContactUpdateRequest {

    private String firstName;
    private String lastName;

    @Email(message = "Email must be a valid email address.")
    private String email;

    // companyId change is allowed only if contact has no associated deals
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

    private UUID assignedTeamId;
    private Boolean unassignTeam;
}

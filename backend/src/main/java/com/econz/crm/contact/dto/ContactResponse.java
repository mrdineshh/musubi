package com.econz.crm.contact.dto;

import com.econz.crm.contact.Contact;
import com.econz.crm.ownership.dto.OwnerSummary;
import com.econz.crm.team.dto.TeamSummaryResponse;
import lombok.Builder;
import lombok.Data;

import java.time.LocalDateTime;
import java.util.UUID;

@Data
@Builder
public class ContactResponse {

    private UUID id;
    private String firstName;
    private String lastName;
    private String email;
    private String phone;
    private String mobilePhone;
    private String jobTitle;
    private UUID companyId;
    private String companyName;
    private String lifecycleStage;
    private String leadStatus;
    private String address;
    private String city;
    private String stateRegion;
    private String country;
    private String postalCode;
    private String timeZone;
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
    /** Dynamic permissions evaluated for the requesting actor */
    private Boolean canView;
    private Boolean canEdit;
    private Boolean canDelete;
    private Boolean canActivity;
    /** True when this address unsubscribed from campaign emails (one-to-one email is unaffected). Set on read. */
    private Boolean unsubscribedFromCampaigns;

    public static ContactResponse from(Contact c) {
        return ContactResponse.builder()
                .id(c.getId())
                .firstName(c.getFirstName())
                .lastName(c.getLastName())
                .email(c.getEmail())
                .phone(c.getPhone())
                .mobilePhone(c.getMobilePhone())
                .jobTitle(c.getJobTitle())
                .companyId(c.getCompany() != null ? c.getCompany().getId() : null)
                .companyName(c.getCompany() != null ? c.getCompany().getCompanyName() : null)
                .lifecycleStage(c.getLifecycleStage())
                .leadStatus(c.getLeadStatus())
                .address(c.getAddress())
                .city(c.getCity())
                .stateRegion(c.getStateRegion())
                .country(c.getCountry())
                .postalCode(c.getPostalCode())
                .timeZone(c.getTimeZone())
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

    public static ContactResponse from(Contact c, com.econz.crm.user.User actor,
                                       com.econz.crm.access.RecordAccessService accessService,
                                       com.econz.crm.rbac.RbacService rbacService) {
        ContactResponse res = from(c);
        if (actor != null && accessService != null && rbacService != null) {
            boolean isAdmin = rbacService.isAdmin(actor);
            res.setCanView(isAdmin || accessService.canViewContact(actor, c));
            res.setCanEdit(isAdmin || accessService.canEditContact(actor, c));
            res.setCanDelete(isAdmin || rbacService.hasPermission(actor, "contact.delete"));
            res.setCanActivity(isAdmin || accessService.canActivityOnContact(actor, c));
        }
        return res;
    }
}

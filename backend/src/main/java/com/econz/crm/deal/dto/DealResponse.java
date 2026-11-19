package com.econz.crm.deal.dto;

import com.econz.crm.deal.Deal;
import com.econz.crm.ownership.dto.OwnerSummary;
import com.econz.crm.team.dto.TeamSummaryResponse;
import lombok.Builder;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

@Data
@Builder
public class DealResponse {

    private UUID id;
    private String dealName;
    private BigDecimal amount;
    private String pipeline;
    private String dealStage;
    private LocalDate closeDate;
    private UUID dealOwnerId;
    private String dealOwnerName;
    private String dealType;
    private BigDecimal topLine;
    private BigDecimal bottomLine;
    private String currency;
    private String description;
    private UUID companyId;
    private String companyName;
    private List<ContactSummary> contacts;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
    private UUID createdById;
    private String createdByName;
    private UUID updatedById;
    private String updatedByName;
    /**
     * Normalized primary owner. Derived from deal_owner_id / dealOwner.
     * Null when unassigned. Backward-compat dealOwnerId/dealOwnerName are preserved above.
     */
    private OwnerSummary owner;
    /** Assigned team. Null when not assigned to any team. */
    private TeamSummaryResponse assignedTeam;
    /** Dynamic permissions evaluated for the requesting actor */
    private Boolean canView;
    private Boolean canEdit;
    private Boolean canDelete;
    private Boolean canActivity;

    /** The order this deal follows (stage and amounts come from it); null when it has none. Set on the single-deal read. */
    private LinkedOrder linkedOrder;

    public record LinkedOrder(UUID id, String contractNumber, String status, String statusLabel,
                              BigDecimal totalValue, String currency, boolean priced) {}

    public static DealResponse from(Deal d) {
        List<ContactSummary> contacts = d.getDealContacts().stream()
                .map(dc -> new ContactSummary(
                        dc.getContact().getId(),
                        dc.getContact().getFirstName(),
                        dc.getContact().getLastName(),
                        dc.getContact().getEmail()
                ))
                .toList();

        return DealResponse.builder()
                .id(d.getId())
                .dealName(d.getDealName())
                .amount(d.getAmount())
                .pipeline(d.getPipeline())
                .dealStage(d.getDealStage())
                .closeDate(d.getCloseDate())
                .dealOwnerId(d.getDealOwner() != null ? d.getDealOwner().getId() : null)
                .dealOwnerName(d.getDealOwner() != null ? d.getDealOwner().getName() : null)
                .dealType(d.getDealType())
                .topLine(d.getTopLine())
                .bottomLine(d.getBottomLine())
                .currency(d.getCurrency())
                .description(d.getDescription())
                .companyId(d.getCompany() != null ? d.getCompany().getId() : null)
                .companyName(d.getCompany() != null ? d.getCompany().getCompanyName() : null)
                .contacts(contacts)
                .createdAt(d.getCreatedAt())
                .updatedAt(d.getUpdatedAt())
                .createdById(d.getCreatedBy() != null ? d.getCreatedBy().getId() : null)
                .createdByName(d.getCreatedBy() != null ? d.getCreatedBy().getDisplayName() : null)
                .updatedById(d.getUpdatedBy() != null ? d.getUpdatedBy().getId() : null)
                .updatedByName(d.getUpdatedBy() != null ? d.getUpdatedBy().getDisplayName() : null)
                .owner(d.getDealOwner() != null
                        ? new OwnerSummary(d.getDealOwner().getId(), d.getDealOwner().getDisplayName(), d.getDealOwner().getEmail())
                        : null)
                .assignedTeam(d.getAssignedTeam() != null
                        ? new TeamSummaryResponse(d.getAssignedTeam().getId(), d.getAssignedTeam().getName(), d.getAssignedTeam().isActive())
                        : null)
                .build();
    }

    public static DealResponse from(Deal d, com.econz.crm.user.User actor,
                                    com.econz.crm.access.RecordAccessService accessService,
                                    com.econz.crm.rbac.RbacService rbacService) {
        DealResponse res = from(d);
        if (actor != null && accessService != null && rbacService != null) {
            boolean isAdmin = rbacService.isAdmin(actor);
            res.setCanView(isAdmin || accessService.canViewDeal(actor, d));
            res.setCanEdit(isAdmin || accessService.canEditDeal(actor, d));
            res.setCanDelete(isAdmin || rbacService.hasPermission(actor, "deal.delete"));
            res.setCanActivity(isAdmin || accessService.canActivityOnDeal(actor, d));
        }
        return res;
    }

    /**
     * Lightweight contact summary embedded in the deal response.
     * Avoids a separate API call to get deal's contact names.
     */
    public record ContactSummary(UUID id, String firstName, String lastName, String email) {}
}

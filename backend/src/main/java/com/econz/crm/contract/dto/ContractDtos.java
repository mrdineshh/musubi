package com.econz.crm.contract.dto;

import com.econz.crm.contract.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** Request and response shapes of the contracts API. */
public final class ContractDtos {

    private ContractDtos() {}

    // ─── Requests ──────────────────────────────────────────────────────────────

    public record LineItemRequest(
            UUID productId,
            @Size(max = 200) String productName,
            @NotNull @DecimalMin("0.01") @DecimalMax("100") BigDecimal percentage) {}

    /**
     * Create and update share this shape. Customer and signatory fields left empty are filled from the company's
     * account profile and the chosen contact. The kind cannot change after creation.
     */
    public record ContractRequest(
            @NotNull ContractKind kind,
            @NotBlank @Size(max = 255) String title,
            @NotNull UUID companyId,
            UUID dealId,
            UUID ownerId,
            @NotNull ContractRegion region,
            String dealType,
            @NotNull ContractCurrency currency,
            @DecimalMin("0") BigDecimal totalValue,
            LocalDate startDate,
            LocalDate endDate,
            @Min(1) Integer termMonths,
            @Size(max = 255) String customerName,
            @Size(max = 100) String customerIndustry,
            @Size(max = 1000) String customerAddress,
            @Size(max = 100) String customerTaxId,
            @DecimalMin("0") @DecimalMax("100") BigDecimal vatPercent,
            UUID signatoryContactId,
            @Size(max = 255) String signatoryName,
            @Size(max = 255) String signatoryEmail,
            @Size(max = 50) String signatoryPhone,
            @Size(max = 255) String signatoryDesignation,
            @Size(max = 1000) String signatoryAddress,
            Boolean ndaMutual,
            @Min(1) Integer ndaConfidentialityYears,
            @Size(max = 255) String ndaGoverningLaw,
            @Size(max = 1000) String ndaPurpose,
            String description,
            @Valid List<LineItemRequest> lineItems) {}

    public record RejectRequest(@NotBlank @Size(max = 1000) String reason) {}

    public record NoteRequest(@Size(max = 1000) String note) {}

    // ─── Responses ─────────────────────────────────────────────────────────────

    public record PersonRef(UUID id, String name, String email) {}

    public record LineItemView(UUID id, UUID productId, String productName, BigDecimal percentage, BigDecimal amount) {}

    public record EventView(UUID id, String eventType, ContractStatus fromStatus, ContractStatus toStatus,
                            String actorName, String detail, LocalDateTime createdAt) {}

    /** Light shape for lists and boards. */
    public record ContractSummary(
            UUID id, String contractNumber, ContractKind kind, String title, ContractStatus status, String statusLabel,
            UUID companyId, String companyName, String customerName,
            ContractRegion region, String dealType, ContractCurrency currency, BigDecimal totalValue,
            LocalDate startDate, LocalDate endDate, PersonRef owner,
            String signatoryName, LocalDateTime createdAt, LocalDateTime updatedAt,
            /** Active, expiring soon or expired, from the dates; only for completed contracts. */
            String lifecycle) {}

    public record ContractView(
            ContractSummary summary,
            UUID dealId, String dealName,
            BigDecimal incentiveRate, BigDecimal incentiveAmount, BigDecimal fxRateToInr, Integer termMonths,
            String customerIndustry, String customerAddress, String customerTaxId, BigDecimal vatPercent,
            UUID signatoryContactId, String signatoryEmail, String signatoryPhone, String signatoryDesignation,
            String signatoryAddress,
            Boolean ndaMutual, Integer ndaConfidentialityYears, String ndaGoverningLaw, String ndaPurpose,
            String description, String rejectionReason, LocalDateTime sentAt, LocalDateTime completedAt,
            List<LineItemView> lineItems, List<EventView> events,
            List<ContractStatus> nextStatuses, boolean canEdit, boolean canApprove, boolean canDelete) {}

    public record StatusCount(ContractStatus status, String label, long count) {}

    public record Overview(Map<ContractKind, List<StatusCount>> byKind) {}

    // ─── Catalogue ─────────────────────────────────────────────────────────────

    public record DealTypeView(String code, String label, BigDecimal incentiveRate, boolean active) {}

    public record DealTypeRequest(@NotNull @DecimalMin("0") @DecimalMax("100") BigDecimal incentiveRate,
                                  Boolean active) {}

    public record ProductView(UUID id, String name, boolean active) {}

    public record ProductRequest(@NotBlank @Size(max = 200) String name, Boolean active) {}

    public record Catalog(List<DealTypeView> dealTypes, List<ProductView> products) {}

    // ─── Account profile and team ──────────────────────────────────────────────

    public record AccountProfileRequest(
            @Size(max = 255) String legalName,
            @Size(max = 50) String gstNumber,
            @Size(max = 50) String vatNumber,
            @Size(max = 50) String panNumber,
            @Size(max = 500) String taxNotes,
            @Size(max = 1000) String legalAddress,
            @Size(max = 100) String industry,
            ContractRegion region,
            ContractCurrency defaultCurrency,
            @DecimalMin("0") @DecimalMax("100") BigDecimal defaultVatPercent) {}

    public record AccountTeamEntry(AccountTeamRole role, PersonRef user) {}

    public record AccountProfileView(
            UUID companyId, String legalName, String gstNumber, String vatNumber, String panNumber, String taxNotes,
            String legalAddress, String industry, ContractRegion region, ContractCurrency defaultCurrency,
            BigDecimal defaultVatPercent, LocalDateTime updatedAt, List<AccountTeamEntry> team, boolean canEdit) {}

    /** A null userId clears that role. */
    public record AccountTeamRequest(Map<AccountTeamRole, UUID> members) {}
}

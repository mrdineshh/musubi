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

    /**
     * A SKU line. With a skuId the price comes from the catalogue (in the contract's currency) unless unitPrice is
     * given; without one the line is written by hand and needs productName and unitPrice.
     */
    public record LineItemRequest(
            UUID skuId,
            @Size(max = 255) String productName,
            @NotNull @DecimalMin("0.0001") BigDecimal quantity,
            @DecimalMin("0") @DecimalMax("100") BigDecimal discountPercent,
            @DecimalMin("0") BigDecimal unitPrice) {}

    /**
     * Create and update share this shape. Customer and signatory fields left empty are filled from the company's
     * account profile and the chosen contact. The kind cannot change after creation. The contract value of an order is
     * worked out from its lines.
     */
    public record ContractRequest(
            @NotNull ContractKind kind,
            @NotBlank @Size(max = 255) String title,
            @NotNull UUID companyId,
            UUID domainId,
            UUID dealId,
            UUID ownerId,
            @NotNull ContractRegion region,
            String dealType,
            @NotNull ContractCurrency currency,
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

    /** unitCost is null for people who may not see costs. */
    public record LineItemView(UUID id, UUID skuId, String skuCode, String productName, String categoryName,
                               String familyName, BigDecimal quantity, BigDecimal unitPrice, BigDecimal discountPercent,
                               BigDecimal unitCost, BigDecimal lineTotal, BigDecimal sharePercent) {}

    public record EventView(UUID id, String eventType, ContractStatus fromStatus, ContractStatus toStatus,
                            String actorName, String detail, LocalDateTime createdAt) {}

    /** Light shape for lists and boards. */
    public record ContractSummary(
            UUID id, String contractNumber, ContractKind kind, String title, ContractStatus status, String statusLabel,
            UUID companyId, String companyName, String customerName, String domain,
            ContractRegion region, String dealType, ContractCurrency currency, BigDecimal totalValue,
            LocalDate startDate, LocalDate endDate, PersonRef owner,
            String signatoryName, LocalDateTime createdAt, LocalDateTime updatedAt,
            /** Active, expiring soon or expired, from the dates; only for completed contracts. */
            String lifecycle) {}

    /**
     * totalCost, marginAmount, marginPercent and belowCost are filled only for people who approve or manage contracts.
     */
    public record ContractView(
            ContractSummary summary,
            UUID domainId, UUID dealId, String dealName, UUID renewalDealId,
            BigDecimal incentiveRate, BigDecimal incentiveAmount, BigDecimal acv,
            BigDecimal totalCost, BigDecimal marginAmount, BigDecimal marginPercent, Boolean belowCost,
            BigDecimal fxRateToInr, Integer termMonths,
            String customerIndustry, String customerAddress, String customerTaxId, BigDecimal vatPercent,
            UUID signatoryContactId, String signatoryEmail, String signatoryPhone, String signatoryDesignation,
            String signatoryAddress,
            Boolean ndaMutual, Integer ndaConfidentialityYears, String ndaGoverningLaw, String ndaPurpose,
            String description, String rejectionReason, LocalDateTime sentAt, LocalDateTime completedAt,
            List<LineItemView> lineItems, List<EventView> events,
            List<ContractStatus> nextStatuses, boolean canEdit, boolean canApprove, boolean canDelete,
            boolean canCompleteOffline, List<SignerView> signers, List<DocumentView> documents,
            boolean canSignInternal, boolean canSend, boolean canRemind) {}

    // ─── Documents and signing ─────────────────────────────────────────────────

    public record DocumentView(UUID id, String label, ContractStatus stage, int sizeBytes, LocalDateTime createdAt) {}

    /** One row of the Documents page. */
    public record DocumentRow(UUID id, UUID contractId, String contractNumber, String title, String customerName,
                              ContractKind kind, String label, ContractStatus stage, int sizeBytes, LocalDateTime createdAt) {}

    public record SignerView(ContractSigner.Role role, String name, String email, String designation,
                             ContractSigner.Status status, LocalDateTime signedAt, int remindersSent,
                             LocalDateTime lastReminderAt, LocalDateTime lastViewedAt) {}

    /** A signature: drawn (a PNG as base64, with or without the data: prefix) or the typed name. */
    public record SignatureRequest(@NotNull ContractSigner.SignatureType type, @Size(max = 120) String typedName,
                                   @Size(max = 450000) String pngBase64) {}

    public record StatusCount(ContractStatus status, String label, long count) {}

    public record Overview(Map<ContractKind, List<StatusCount>> byKind) {}

    // ─── Catalogue ─────────────────────────────────────────────────────────────

    public record DealTypeView(String code, String label, BigDecimal incentiveRate, boolean active) {}

    public record DealTypeRequest(@NotNull @DecimalMin("0") @DecimalMax("100") BigDecimal incentiveRate,
                                  Boolean active) {}

    /** unitCost is null for people who may not see costs. */
    public record PriceView(ContractCurrency currency, BigDecimal unitPrice, BigDecimal unitCost) {}

    public record SkuView(UUID id, UUID familyId, String code, String name, String unit, boolean active, List<PriceView> prices) {}

    public record FamilyView(UUID id, UUID categoryId, String name, boolean active, List<SkuView> skus) {}

    public record CategoryView(UUID id, String name, boolean active, List<FamilyView> families) {}

    public record Catalog(List<DealTypeView> dealTypes, List<CategoryView> categories, boolean canSeeCosts) {}

    public record CategoryRequest(@NotBlank @Size(max = 200) String name, Boolean active) {}

    public record FamilyRequest(@NotNull UUID categoryId, @NotBlank @Size(max = 200) String name, Boolean active) {}

    public record PriceRequest(@NotNull ContractCurrency currency, @NotNull @DecimalMin("0") BigDecimal unitPrice,
                               @DecimalMin("0") BigDecimal unitCost) {}

    /** A cost left out of a price keeps its stored value, so people who cannot see costs can still edit prices. */
    public record SkuRequest(@NotNull UUID familyId, @NotBlank @Size(max = 80) String code,
                             @NotBlank @Size(max = 255) String name, @Size(max = 40) String unit, Boolean active,
                             @Valid List<PriceRequest> prices) {}

    // ─── Account profile, team and domains ─────────────────────────────────────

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

    public record DomainView(UUID id, String domain, CompanyDomain.Status status, String lostReason, long contractCount) {}

    public record DomainRequest(@NotBlank @Size(max = 255) String domain) {}

    public record DomainStatusRequest(@NotNull CompanyDomain.Status status, @Size(max = 500) String reason) {}

    public record AccountProfileView(
            UUID companyId, String legalName, String gstNumber, String vatNumber, String panNumber, String taxNotes,
            String legalAddress, String industry, ContractRegion region, ContractCurrency defaultCurrency,
            BigDecimal defaultVatPercent, LocalDateTime updatedAt, List<AccountTeamEntry> team, List<DomainView> domains,
            boolean canEdit) {}

    /** A null userId clears that role. */
    public record AccountTeamRequest(Map<AccountTeamRole, UUID> members) {}
}

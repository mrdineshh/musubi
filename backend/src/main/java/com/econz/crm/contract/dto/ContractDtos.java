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
     * One product line of an order. The price chain is worked out on the server from the catalogue price of the SKU in
     * the contract's currency, the deal type's partner discount and the Google discount; the seller types the selling
     * price (the total for the line). End and renewal dates fill themselves in from the plan when left out.
     */
    public record LineItemRequest(
            @NotNull UUID skuId,
            @NotNull @DecimalMin("0.0001") BigDecimal quantity,
            @NotNull SubscriptionPlan subscriptionPlan,
            @NotNull PaymentPlan paymentPlan,
            @Min(0) @Max(365) Integer creditDays,
            UUID domainId,
            LocalDate startDate,
            LocalDate endDate,
            LocalDate renewalDate,
            @DecimalMin("0") @DecimalMax("99.99") BigDecimal googleDiscountPercent,
            /** What the customer pays per unit; the line total is this x quantity. */
            @NotNull @DecimalMin("0") BigDecimal unitSellPrice,
            /** Whether the product is considered for renewal (recurring plans only); empty means yes. */
            Boolean renewalEnabled) {

        /** Without the renewal choice: the product renews, as it always did. */
        public LineItemRequest(UUID skuId, BigDecimal quantity, SubscriptionPlan subscriptionPlan, PaymentPlan paymentPlan,
                               Integer creditDays, UUID domainId, LocalDate startDate, LocalDate endDate, LocalDate renewalDate,
                               BigDecimal googleDiscountPercent, BigDecimal unitSellPrice) {
            this(skuId, quantity, subscriptionPlan, paymentPlan, creditDays, domainId, startDate, endDate, renewalDate,
                    googleDiscountPercent, unitSellPrice, null);
        }
    }

    /**
     * Create and update share this shape. Customer and signatory fields left empty are filled from the company's
     * account profile and the chosen contact. The kind cannot change after creation. For an order the value, the dates and
     * the ACV are worked out from its lines (start and end date here are for NDAs).
     */
    public record ContractRequest(
            @NotNull ContractKind kind,
            @NotBlank @Size(max = 255) String title,
            @NotNull UUID companyId,
            UUID dealId,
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
            @Size(max = 100) String customerShortName,
            @Size(max = 10) String customerTaxType,
            BillTo billTo,
            @Size(max = 1000) String ccEmails,
            @Valid List<LineItemRequest> lineItems,
            /** The named agreement template to use; empty for the default of the kind. */
            UUID templateDocId,
            /** An order made without choosing a deal gets a new one: New Business or Existing Business (a renewal is always existing). */
            String dealBusinessType,
            /** The new deal's name (defaults to the contract's title) and its expected close date (defaults to the start date). */
            String dealName,
            LocalDate dealCloseDate) {

        /** Without any deal input: the callers that never ask for one. */
        public ContractRequest(ContractKind kind, String title, UUID companyId, UUID dealId, ContractRegion region, String dealType,
                               ContractCurrency currency, LocalDate startDate, LocalDate endDate, Integer termMonths,
                               String customerName, String customerIndustry, String customerAddress, String customerTaxId,
                               BigDecimal vatPercent, UUID signatoryContactId, String signatoryName, String signatoryEmail,
                               String signatoryPhone, String signatoryDesignation, String signatoryAddress, Boolean ndaMutual,
                               Integer ndaConfidentialityYears, String ndaGoverningLaw, String ndaPurpose, String description,
                               String customerShortName, String customerTaxType, BillTo billTo, String ccEmails,
                               List<LineItemRequest> lineItems, UUID templateDocId) {
            this(kind, title, companyId, dealId, region, dealType, currency, startDate, endDate, termMonths, customerName,
                    customerIndustry, customerAddress, customerTaxId, vatPercent, signatoryContactId, signatoryName, signatoryEmail,
                    signatoryPhone, signatoryDesignation, signatoryAddress, ndaMutual, ndaConfidentialityYears, ndaGoverningLaw,
                    ndaPurpose, description, customerShortName, customerTaxType, billTo, ccEmails, lineItems, templateDocId, null, null, null);
        }
    }

    public record RejectRequest(@NotBlank @Size(max = 1000) String reason) {}

    public record NoteRequest(@Size(max = 1000) String note) {}

    // ─── Responses ─────────────────────────────────────────────────────────────

    public record PersonRef(UUID id, String name, String email, String profilePicture) {}

    /**
     * partnerDiscountPercent, partnerPrice, googleDiscountPercent, buyPrice, profit and marginPercent are filled only for
     * people who may see costs (those who can edit or approve the contract). unitPrice is the catalogue price of one unit
     * for one price period; listTotal is the list price of the whole line; sellingPrice is what the customer pays for it.
     */
    public record LineItemView(UUID id, UUID skuId, String skuCode, String productName, String categoryName,
                               String familyName, BigDecimal quantity, SubscriptionPlan subscriptionPlan, PaymentPlan paymentPlan,
                               int creditDays, UUID domainId, String domain, String domainStatus, LocalDate startDate, LocalDate endDate,
                               LocalDate renewalDate, Integer termMonths, BigDecimal unitPrice, BigDecimal listTotal,
                               BigDecimal partnerDiscountPercent, BigDecimal partnerPrice, BigDecimal googleDiscountPercent,
                               BigDecimal buyPrice, BigDecimal sellingPrice, BigDecimal profit, BigDecimal marginPercent,
                               BigDecimal customerDiscountPercent, BigDecimal acv, UUID renewalDealId, BigDecimal sharePercent,
                               BigDecimal unitSellPrice, BigDecimal unitBuyPrice, ProductSchedule schedule, BigDecimal unitListPrice,
                               boolean renewalEnabled) {}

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
            String lifecycle,
            /** A draft the system made for a deal. */
            boolean autoCreated) {}

    /**
     * totalCost, marginAmount, marginPercent and belowCost are filled only for people who may see costs: those who can
     * edit or approve the contract. domainId and domainStatus describe the first line's domain.
     */
    public record ContractView(
            ContractSummary summary,
            UUID domainId, UUID dealId, String dealName,
            BigDecimal partnerDiscountPercent, BigDecimal acv,
            BigDecimal totalCost, BigDecimal marginAmount, BigDecimal marginPercent, Boolean belowCost,
            BigDecimal fxRateToInr, Integer termMonths,
            String customerShortName, String customerIndustry, String customerAddress, String customerTaxId, String customerTaxType,
            BigDecimal vatPercent, BillTo billTo, String ccEmails,
            UUID signatoryContactId, String signatoryEmail, String signatoryPhone, String signatoryDesignation,
            String signatoryAddress,
            Boolean ndaMutual, Integer ndaConfidentialityYears, String ndaGoverningLaw, String ndaPurpose,
            String description, String rejectionReason, LocalDateTime sentAt, LocalDateTime completedAt,
            List<LineItemView> lineItems, List<EventView> events,
            List<ContractStatus> nextStatuses, boolean canEdit, boolean canApprove, boolean canDelete,
            String domainStatus, List<SignerView> signers, List<DocumentView> documents,
            boolean canSignInternal, boolean canSend, boolean canRemind,
            SigningMethod signingMethod, boolean canSwitchToOwnTool, boolean canUploadSignedCopy,
            String managerWarning, PersonRef approvalManager,
            UUID templateDocId, String templateName,
            /** A completed order whose products can still be taken off renewal by this person. */
            boolean canStopRenewal,
            /** A renewal contract being prepared: its products, domains, plans and dates are fixed; quantities and prices can change. */
            boolean renewalLocked) {}

    /** What marking a domain as lost would do, shown before the person confirms. */
    public record LossImpact(int renewalDeals, int contractsToCancel, int productsWithoutDealYet) {}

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

    /** partnerDiscount: percent off the list price. */
    public record DealTypeView(String code, String label, BigDecimal partnerDiscount, boolean active) {}

    public record DealTypeRequest(@NotNull @DecimalMin("0") @DecimalMax("100") BigDecimal partnerDiscount,
                                  Boolean active) {}

    /** The list price of one unit for one price period. */
    public record PriceView(ContractCurrency currency, SubscriptionPlan plan, BigDecimal unitPrice) {}

    public record SkuView(UUID id, UUID familyId, String code, String name, String unit, boolean active,
                          ProductSchedule schedule, boolean partnerDiscount, List<PriceView> prices) {}

    public record FamilyView(UUID id, UUID categoryId, String name, boolean active, List<SkuView> skus) {}

    public record CategoryView(UUID id, String name, boolean active, List<FamilyView> families, String annexureText) {}

    /** needsUpdate: an administrator has marked the list prices as due for review (orders show a notice while it is on). */
    public record PriceNotice(boolean needsUpdate, java.time.LocalDateTime changedAt, String changedByName) {}

    public record PriceNoticeRequest(@NotNull Boolean needsUpdate) {}

    public record Catalog(List<DealTypeView> dealTypes, List<CategoryView> categories, PriceNotice priceNotice) {}

    /** annexureText: what the category's products add to an order agreement (template text); null leaves it as it is. */
    public record CategoryRequest(@NotBlank @Size(max = 200) String name, Boolean active, @Size(max = 100_000) String annexureText) {}

    public record FamilyRequest(@NotNull UUID categoryId, @NotBlank @Size(max = 200) String name, Boolean active) {}

    public record PriceRequest(@NotNull ContractCurrency currency, @NotNull SubscriptionPlan plan, @NotNull @DecimalMin("0") BigDecimal unitPrice) {}

    /** code is optional. schedule: where the product is listed in the agreement. partnerDiscount: whether the deal type's discount applies. */
    public record SkuRequest(@NotNull UUID familyId, @Size(max = 80) String code,
                             @NotBlank @Size(max = 255) String name, @Size(max = 40) String unit, Boolean active,
                             ProductSchedule schedule, Boolean partnerDiscount, @Valid List<PriceRequest> prices) {}

    // ─── Account profile, team and domains ─────────────────────────────────────

    public record AccountProfileRequest(
            @Size(max = 255) String legalName,
            @Size(max = 100) String shortName,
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
            UUID companyId, String legalName, String shortName, String gstNumber, String vatNumber, String panNumber, String taxNotes,
            String legalAddress, String industry, ContractRegion region, ContractCurrency defaultCurrency,
            BigDecimal defaultVatPercent, LocalDateTime updatedAt, List<AccountTeamEntry> team, List<DomainView> domains,
            boolean canEdit) {}

    /** A null userId clears that role. */
    /** Keyed by role name; only ACCOUNT_MANAGER counts. A page opened before the renewal manager was removed may still send that key, and it is ignored. */
    public record AccountTeamRequest(Map<String, UUID> members) {}

    // ─── Exchange rates and the dashboard ──────────────────────────────────────

    /** Rupees per unit of the currency; null where no rate exists yet. */
    public record FxRateView(ContractCurrency currency, BigDecimal rateToInr, ContractFxRate.Source source, LocalDateTime updatedAt) {}

    public record FxRateRequest(@NotNull @DecimalMin(value = "0", inclusive = false) BigDecimal rateToInr) {}

    /** What the customer says when they decline from the signing page. */
    public record DeclineRequest(@NotBlank @Size(max = 700) String reason) {}

    public record TrendPoint(String month, BigDecimal arr, BigDecimal booked) {}

    public record MixItem(String name, BigDecimal amount, BigDecimal percent) {}

    public record TopCustomer(UUID companyId, String name, BigDecimal arr, int contracts) {}

    public record ExpiringItem(UUID id, String contractNumber, String customerName, String product, String domain, LocalDate endDate,
                               BigDecimal acv, boolean nonRenewing) {}

    /**
     * Everything is in INR. ARR counts completed orders that are in force today (start date reached, end date not
     * passed), at their annual contract value. Contracts in a currency with no rate are left out and listed in
     * missingRates.
     */
    public record Dashboard(
            LocalDate asOf, ContractRegion region,
            BigDecimal arr, BigDecimal arrYearAgo, BigDecimal arrGrowthPercent, BigDecimal bookedLast12Months,
            BigDecimal pipelineAcv, long pipelineCount, BigDecimal nonRenewingArr,
            long activeContracts, long activeCustomers, long newCustomersLast12Months, long expiringSoonCount,
            long ndasInProgress, long ndasCompleted,
            List<TrendPoint> trend, List<MixItem> byCategory, List<MixItem> byFamily, List<MixItem> byRegion,
            List<MixItem> byDealType, List<TopCustomer> topCustomers, List<ExpiringItem> expiring,
            List<ContractCurrency> missingRates, List<FxRateView> rates) {}

    /** Switch to the customer's own signing tool; emailCustomer sends them the clean document (otherwise the manager sends it). */
    public record OwnToolRequest(boolean emailCustomer) {}

    /** The customer told their account manager that they will not sign. */
    public record CustomerDeclinedRequest(@NotBlank @Size(max = 700) String reason) {}
}

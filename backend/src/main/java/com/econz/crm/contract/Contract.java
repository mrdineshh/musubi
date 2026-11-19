package com.econz.crm.contract;

import com.econz.crm.company.Company;
import com.econz.crm.contact.Contact;
import com.econz.crm.deal.Deal;
import com.econz.crm.user.User;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * An order or an NDA with a customer. The customer and signatory details are copied onto the contract when it is
 * made, so later changes to the company never alter a contract that is already out.
 */
@Entity
@Table(name = "contracts")
@Getter
@Setter
@NoArgsConstructor
public class Contract {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "contract_number", nullable = false, length = 40, updatable = false)
    private String contractNumber;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10, updatable = false)
    private ContractKind kind;

    @Column(nullable = false, length = 255)
    private String title;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 30)
    private ContractStatus status = ContractStatus.DRAFT;

    @Column(name = "rejection_reason", length = 1000)
    private String rejectionReason;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "company_id", nullable = false)
    private Company company;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "deal_id")
    private Deal deal;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "domain_id")
    private CompanyDomain domain;

    /** The renewal Deal made when this order was completed; null until then. */
    @Column(name = "renewal_deal_id")
    private UUID renewalDealId;

    /** Whose Gmail sent the contract to the customer; the signing code and reminders go out the same way. */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "signing_sender_id")
    private User signingSender;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "owner_id", nullable = false)
    private User owner;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private ContractRegion region;

    @Column(name = "deal_type", length = 20)
    private String dealType;

    /** The deal type's partner discount (percent off list price) at the time the contract was last saved. */
    @Column(name = "incentive_rate", precision = 5, scale = 2)
    private BigDecimal partnerDiscount;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 3)
    private ContractCurrency currency;

    @Column(name = "total_value", precision = 19, scale = 2)
    private BigDecimal totalValue;

    /** What the SKUs cost Econz; null while any line has no cost. Shown only to approvers and managers. */
    @Column(name = "total_cost", precision = 19, scale = 2)
    private BigDecimal totalCost;

    /** Annual contract value: the total spread over the term in years (at least one year). */
    @Column(precision = 19, scale = 2)
    private BigDecimal acv;

    @Column(name = "fx_rate_to_inr", precision = 18, scale = 8)
    private BigDecimal fxRateToInr;

    @Column(name = "start_date")
    private LocalDate startDate;

    @Column(name = "end_date")
    private LocalDate endDate;

    @Column(name = "term_months")
    private Integer termMonths;

    @Column(name = "customer_name", nullable = false, length = 255)
    private String customerName;

    @Column(name = "customer_short_name", length = 100)
    private String customerShortName;

    /** PAN, GST or VAT: what customerTaxId is. */
    @Column(name = "customer_tax_type", length = 10)
    private String customerTaxType;

    @Enumerated(EnumType.STRING)
    @Column(name = "bill_to", length = 12)
    private BillTo billTo;

    /** Comma separated addresses that get a copy of the document and of the signed contract (never the signing link). */
    @Column(name = "cc_emails", length = 1000)
    private String ccEmails;

    @Column(name = "customer_industry", length = 100)
    private String customerIndustry;

    @Column(name = "customer_address", length = 1000)
    private String customerAddress;

    @Column(name = "customer_tax_id", length = 100)
    private String customerTaxId;

    @Column(name = "vat_percent", precision = 5, scale = 2)
    private BigDecimal vatPercent;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "signatory_contact_id")
    private Contact signatoryContact;

    @Column(name = "signatory_name", length = 255)
    private String signatoryName;

    @Column(name = "signatory_email", length = 255)
    private String signatoryEmail;

    @Column(name = "signatory_phone", length = 50)
    private String signatoryPhone;

    @Column(name = "signatory_designation", length = 255)
    private String signatoryDesignation;

    @Column(name = "signatory_address", length = 1000)
    private String signatoryAddress;

    @Column(name = "nda_mutual")
    private Boolean ndaMutual;

    @Column(name = "nda_confidentiality_years")
    private Integer ndaConfidentialityYears;

    @Column(name = "nda_governing_law", length = 255)
    private String ndaGoverningLaw;

    @Column(name = "nda_purpose", length = 1000)
    private String ndaPurpose;

    @Column(columnDefinition = "TEXT")
    private String description;

    @Column(name = "sent_at")
    private LocalDateTime sentAt;

    /** While the contract waits for the company's manager: who, since when, and which nudges have gone out. */
    @Column(name = "manager_approver_id")
    private UUID managerApproverId;

    @Column(name = "manager_wait_since")
    private LocalDateTime managerWaitSince;

    @Column(name = "manager_reminded_at")
    private LocalDateTime managerRemindedAt;

    @Column(name = "manager_escalated_at")
    private LocalDateTime managerEscalatedAt;

    @Column(name = "completed_at")
    private LocalDateTime completedAt;

    /** The named agreement template chosen for this contract; empty means the default of its kind. */
    @Column(name = "template_doc_id")
    private UUID templateDocId;

    /** How many times the contract has gone to the customer to review and sign; comments carry the round they were made in. */
    @Column(name = "review_round", nullable = false)
    private int reviewRound;

    /** Set while saving when the signing authority typed in by hand got a new CRM contact (not stored). */
    @jakarta.persistence.Transient
    private boolean signatoryContactCreated;

    /** True for a draft the system made for a deal; false for a contract started by hand. */
    @jakarta.persistence.Column(name = "auto_created", nullable = false)
    private boolean autoCreated;

    /** The agreement template version the documents are drawn with, fixed when the first document is made. */
    @Column(name = "template_id")
    private UUID templateId;

    @Enumerated(EnumType.STRING)
    @Column(name = "signing_method", nullable = false, length = 10)
    private SigningMethod signingMethod = SigningMethod.ONLINE;

    @OneToMany(mappedBy = "contract", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("position ASC")
    private List<ContractLineItem> lineItems = new ArrayList<>();

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "created_by")
    private User createdBy;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "updated_by")
    private User updatedBy;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;
}

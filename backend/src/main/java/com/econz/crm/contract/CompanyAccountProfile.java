package com.econz.crm.contract;

import com.econz.crm.user.User;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.UpdateTimestamp;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.UUID;

/** Legal and tax details of a customer company, used to fill contracts. */
@Entity
@Table(name = "company_account_profiles")
@Getter
@Setter
@NoArgsConstructor
public class CompanyAccountProfile {

    @Id
    @Column(name = "company_id")
    private UUID companyId;

    @Column(name = "legal_name", length = 255)
    private String legalName;

    @Column(name = "short_name", length = 100)
    private String shortName;

    @Column(name = "gst_number", length = 50)
    private String gstNumber;

    @Column(name = "vat_number", length = 50)
    private String vatNumber;

    @Column(name = "pan_number", length = 50)
    private String panNumber;

    @Column(name = "tax_notes", length = 500)
    private String taxNotes;

    @Column(name = "legal_address", length = 1000)
    private String legalAddress;

    @Column(length = 100)
    private String industry;

    @Enumerated(EnumType.STRING)
    @Column(length = 10)
    private ContractRegion region;

    @Enumerated(EnumType.STRING)
    @Column(name = "default_currency", length = 3)
    private ContractCurrency defaultCurrency;

    @Column(name = "default_vat_percent", precision = 5, scale = 2)
    private BigDecimal defaultVatPercent;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "updated_by")
    private User updatedBy;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;
}

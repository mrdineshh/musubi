package com.econz.crm.contract;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.UUID;

/** How many rupees one unit of a currency is worth. INR is always 1. */
@Entity
@Table(name = "contract_fx_rates")
@Getter
@Setter
@NoArgsConstructor
public class ContractFxRate {

    public enum Source { AUTO, MANUAL }

    @Id
    @Enumerated(EnumType.STRING)
    @Column(length = 3)
    private ContractCurrency currency;

    @Column(name = "rate_to_inr", nullable = false, precision = 18, scale = 8)
    private BigDecimal rateToInr;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private Source source = Source.AUTO;

    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;

    @Column(name = "updated_by")
    private UUID updatedBy;
}

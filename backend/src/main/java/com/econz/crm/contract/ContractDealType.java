package com.econz.crm.contract;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.math.BigDecimal;

/** PSNB / BT / Renewal with the sales incentive rate (percent of the contract value) that goes with it. */
@Entity
@Table(name = "contract_deal_types")
@Getter
@Setter
@NoArgsConstructor
public class ContractDealType {

    @Id
    @Column(length = 20)
    private String code;

    @Column(nullable = false, length = 100)
    private String label;

    @Column(name = "incentive_rate", nullable = false, precision = 5, scale = 2)
    private BigDecimal incentiveRate;

    @Column(nullable = false)
    private boolean active = true;

    @Column(nullable = false)
    private int position;
}

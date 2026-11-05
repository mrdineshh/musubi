package com.econz.crm.contract;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.math.BigDecimal;
import java.util.UUID;

/** One product of an order and its share of the contract value. */
@Entity
@Table(name = "contract_line_items")
@Getter
@Setter
@NoArgsConstructor
public class ContractLineItem {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "contract_id", nullable = false)
    private Contract contract;

    @Column(name = "product_id")
    private UUID productId;

    @Column(name = "product_name", nullable = false, length = 200)
    private String productName;

    @Column(nullable = false, precision = 5, scale = 2)
    private BigDecimal percentage;

    @Column(precision = 19, scale = 2)
    private BigDecimal amount;

    @Column(nullable = false)
    private int position;
}

package com.econz.crm.contract;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.math.BigDecimal;
import java.util.UUID;

/**
 * One SKU of an order: quantity, price and discount. The names, price and cost are copied from the catalogue when the
 * line is written, so a later catalogue change never alters a contract.
 */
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

    @Column(name = "sku_id")
    private UUID skuId;

    @Column(name = "sku_code", length = 80)
    private String skuCode;

    @Column(name = "product_name", nullable = false, length = 255)
    private String productName;

    @Column(name = "category_name", length = 200)
    private String categoryName;

    @Column(name = "family_name", length = 200)
    private String familyName;

    @Column(nullable = false, precision = 19, scale = 4)
    private BigDecimal quantity;

    @Column(name = "unit_price", nullable = false, precision = 19, scale = 2)
    private BigDecimal unitPrice;

    @Column(name = "discount_percent", nullable = false, precision = 5, scale = 2)
    private BigDecimal discountPercent = BigDecimal.ZERO;

    @Column(name = "unit_cost", precision = 19, scale = 2)
    private BigDecimal unitCost;

    @Column(name = "line_total", nullable = false, precision = 19, scale = 2)
    private BigDecimal lineTotal;

    @Column(nullable = false)
    private int position;
}

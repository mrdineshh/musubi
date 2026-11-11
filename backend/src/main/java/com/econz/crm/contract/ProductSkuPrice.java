package com.econz.crm.contract;

import jakarta.persistence.*;
import lombok.EqualsAndHashCode;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.io.Serializable;
import java.math.BigDecimal;
import java.util.UUID;

/** A SKU's price and cost in one currency. */
@Entity
@Table(name = "product_sku_prices")
@Getter
@Setter
@NoArgsConstructor
public class ProductSkuPrice {

    @Embeddable
    @Getter
    @Setter
    @NoArgsConstructor
    @EqualsAndHashCode
    public static class Key implements Serializable {
        @Column(name = "sku_id")
        private UUID skuId;

        @Enumerated(EnumType.STRING)
        @Column(length = 3)
        private ContractCurrency currency;

        public Key(UUID skuId, ContractCurrency currency) {
            this.skuId = skuId;
            this.currency = currency;
        }
    }

    @EmbeddedId
    private Key id;

    @ManyToOne(fetch = FetchType.LAZY)
    @MapsId("skuId")
    @JoinColumn(name = "sku_id")
    private ProductSku sku;

    @Column(name = "unit_price", nullable = false, precision = 19, scale = 2)
    private BigDecimal unitPrice;

    @Column(name = "unit_cost", precision = 19, scale = 2)
    private BigDecimal unitCost;
}

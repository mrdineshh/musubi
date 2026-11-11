package com.econz.crm.contract;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/** Level 3 of the product catalogue: what is actually sold, with a price (and cost) per currency. */
@Entity
@Table(name = "product_skus")
@Getter
@Setter
@NoArgsConstructor
public class ProductSku {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "family_id", nullable = false)
    private ProductFamily family;

    @Column(nullable = false, length = 80)
    private String code;

    @Column(nullable = false, length = 255)
    private String name;

    @Column(length = 40)
    private String unit;

    @Column(nullable = false)
    private boolean active = true;

    /** What the catalogue price covers: one unit for a year, for a month, or once. */
    @Enumerated(EnumType.STRING)
    @Column(name = "price_period", nullable = false, length = 10)
    private PricePeriod pricePeriod = PricePeriod.YEAR;

    /** Whether the deal type's partner discount applies to this product. */
    @Column(name = "partner_discount", nullable = false)
    private boolean partnerDiscount = true;

    @Column(nullable = false)
    private int position;

    @OneToMany(mappedBy = "sku", cascade = CascadeType.ALL, orphanRemoval = true)
    private List<ProductSkuPrice> prices = new ArrayList<>();

    public ProductSkuPrice priceIn(ContractCurrency currency) {
        for (ProductSkuPrice p : prices) {
            if (p.getId().getCurrency() == currency) return p;
        }
        return null;
    }
}

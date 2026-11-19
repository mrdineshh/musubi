package com.econz.crm.contract;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.math.BigDecimal;
import java.time.LocalDate;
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

    @Enumerated(EnumType.STRING)
    @Column(name = "subscription_plan", nullable = false, length = 10)
    private SubscriptionPlan subscriptionPlan = SubscriptionPlan.M12;

    @Enumerated(EnumType.STRING)
    @Column(name = "payment_plan", nullable = false, length = 12)
    private PaymentPlan paymentPlan = PaymentPlan.YEARLY;

    @Column(name = "credit_days", nullable = false)
    private int creditDays;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "domain_id")
    private CompanyDomain domain;

    @Column(name = "start_date")
    private LocalDate startDate;

    @Column(name = "end_date")
    private LocalDate endDate;

    @Column(name = "renewal_date")
    private LocalDate renewalDate;

    /** Whether this product is considered for renewal: only then does it have a renewal date and a renewal deal. */
    @Column(name = "renewal_enabled", nullable = false)
    private boolean renewalEnabled;

    @Column(name = "term_months")
    private Integer termMonths;

    /** List price of the whole line: catalogue price x quantity x periods. */
    @Column(name = "list_total", precision = 19, scale = 2)
    private BigDecimal listTotal;

    /** The deal type's discount off the list price, as it was when the line was saved (0 for SKUs it does not apply to). */
    @Column(name = "partner_discount_percent", nullable = false, precision = 5, scale = 2)
    private BigDecimal partnerDiscountPercent = BigDecimal.ZERO;

    @Column(name = "google_discount_percent", nullable = false, precision = 5, scale = 2)
    private BigDecimal googleDiscountPercent = BigDecimal.ZERO;

    /** What the line costs Econz: partner price less the Google discount. */
    @Column(name = "buy_price", precision = 19, scale = 2)
    private BigDecimal buyPrice;

    /** The renewal Deal made for this line when the order was completed. */
    @Column(name = "renewal_deal_id")
    private UUID renewalDealId;

    @Column(name = "line_total", nullable = false, precision = 19, scale = 2)
    private BigDecimal lineTotal;

    /** The schedule the product was sold under, kept with the line like its other catalogue details. */
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 30)
    private ProductSchedule schedule = ProductSchedule.LICENCE;

    /** What the customer pays for one unit on the line's basis (a year, a month or once): the line total is this x quantity. */
    @Column(name = "unit_sell_price", precision = 19, scale = 2)
    private BigDecimal unitSellPrice;

    @Column(nullable = false)
    private int position;
}

package com.econz.crm.contract;

import com.econz.crm.audit.AuditLogService;
import com.econz.crm.common.exception.DuplicateResourceException;
import com.econz.crm.common.exception.ResourceNotFoundException;
import com.econz.crm.contract.dto.ContractDtos.*;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.*;

/**
 * Deal types (with their partner discount, a percent off the list price) and the product catalogue: category > family >
 * SKU, each SKU with a list price per currency, what that price covers (a unit for a year, a month, or once) and whether the
 * partner discount applies to it. Everyone who can see contracts reads it; only contract.manage changes it. What a product
 * costs Econz is worked out on each order (list price less partner discount less the Google discount), not stored here.
 */
@Service
@RequiredArgsConstructor
public class ContractCatalogService {

    private final ContractDealTypeRepository dealTypes;
    private final ProductCategoryRepository categories;
    private final ProductFamilyRepository families;
    private final ProductSkuRepository skus;
    private final RbacService rbac;
    private final AuditLogService audit;
    private final org.springframework.jdbc.core.JdbcTemplate jdbc;

    @Transactional(readOnly = true)
    public Catalog catalog(User actor) {
        rbac.requirePermission(actor, "contract.view");

        Map<UUID, List<SkuView>> skusByFamily = new HashMap<>();
        for (ProductSku s : skus.findAllByOrderByPositionAscNameAsc()) {
            skusByFamily.computeIfAbsent(s.getFamily().getId(), k -> new ArrayList<>()).add(skuView(s));
        }
        Map<UUID, List<FamilyView>> familiesByCategory = new HashMap<>();
        for (ProductFamily f : families.findAllByOrderByPositionAscNameAsc()) {
            familiesByCategory.computeIfAbsent(f.getCategory().getId(), k -> new ArrayList<>()).add(
                    new FamilyView(f.getId(), f.getCategory().getId(), f.getName(), f.isActive(),
                            skusByFamily.getOrDefault(f.getId(), List.of())));
        }
        List<CategoryView> tree = new ArrayList<>();
        for (ProductCategory c : categories.findAllByOrderByPositionAscNameAsc()) {
            tree.add(new CategoryView(c.getId(), c.getName(), c.isActive(), familiesByCategory.getOrDefault(c.getId(), List.of()),
                    c.getAnnexureText() == null ? "" : c.getAnnexureText()));
        }
        return new Catalog(
                dealTypes.findAllByOrderByPositionAsc().stream()
                        .map(t -> new DealTypeView(t.getCode(), t.getLabel(), t.getPartnerDiscount(), t.isActive())).toList(),
                tree, priceNotice());
    }

    // ─── "Prices need updating" notice ─────────────────────────────────────────

    private PriceNotice priceNotice() {
        return jdbc.query("SELECT needs_update, changed_at, changed_by_name FROM contract_price_notice WHERE id = 1",
                rs -> rs.next()
                        ? new PriceNotice(rs.getBoolean(1), rs.getTimestamp(2) == null ? null : rs.getTimestamp(2).toLocalDateTime(), rs.getString(3))
                        : new PriceNotice(false, null, null));
    }

    /** Switches the notice on or off. Recorded in the audit log, with who did it. */
    @Transactional
    public PriceNotice setPriceNotice(boolean needsUpdate, User actor) {
        rbac.requirePermission(actor, "contract.manage");
        boolean before = priceNotice().needsUpdate();
        jdbc.update("UPDATE contract_price_notice SET needs_update = ?, changed_at = now(), changed_by_name = ? WHERE id = 1",
                needsUpdate, actor.getName());
        if (before != needsUpdate) {
            audit.log(actor, "CONTRACT_PRICE_NOTICE_CHANGED", "CONTRACT", null,
                    needsUpdate ? "Prices marked as needing an update" : "Prices marked as up to date",
                    Map.of("needsUpdate", before), Map.of("needsUpdate", needsUpdate), null);
        }
        return priceNotice();
    }

    // ─── Removing ──────────────────────────────────────────────────────────────

    /** A SKU can always be removed: contract lines keep their own copy of the product. */
    @Transactional
    public void deleteSku(UUID id, User actor) {
        rbac.requirePermission(actor, "contract.manage");
        ProductSku s = skus.findById(id).orElseThrow(() -> ResourceNotFoundException.of("SKU", "id", id));
        skus.delete(s);
        audit.log(actor, "CONTRACT_CATALOG_CHANGED", "CONTRACT", id, "SKU removed: " + s.getName(), null, null, null);
    }

    /** A family is removed only once it has no SKUs, so nothing disappears by accident. */
    @Transactional
    public void deleteFamily(UUID id, User actor) {
        rbac.requirePermission(actor, "contract.manage");
        ProductFamily f = families.findById(id).orElseThrow(() -> ResourceNotFoundException.of("Family", "id", id));
        if (skus.existsByFamilyId(id)) throw new IllegalArgumentException("Remove or move the SKUs of " + f.getName() + " first.");
        families.delete(f);
        audit.log(actor, "CONTRACT_CATALOG_CHANGED", "CONTRACT", id, "Family removed: " + f.getName(), null, null, null);
    }

    @Transactional
    public void deleteCategory(UUID id, User actor) {
        rbac.requirePermission(actor, "contract.manage");
        ProductCategory c = categories.findById(id).orElseThrow(() -> ResourceNotFoundException.of("Category", "id", id));
        if (families.existsByCategoryId(id)) throw new IllegalArgumentException("Remove the families of " + c.getName() + " first.");
        categories.delete(c);
        audit.log(actor, "CONTRACT_CATALOG_CHANGED", "CONTRACT", id, "Category removed: " + c.getName(), null, null, null);
    }

    // ─── Deal types ────────────────────────────────────────────────────────────

    @Transactional
    public DealTypeView updateDealType(String code, DealTypeRequest req, User actor) {
        rbac.requirePermission(actor, "contract.manage");
        ContractDealType t = dealTypes.findById(code.toUpperCase())
                .orElseThrow(() -> ResourceNotFoundException.of("Deal type", "code", code));
        BigDecimal before = t.getPartnerDiscount();
        t.setPartnerDiscount(req.partnerDiscount());
        if (req.active() != null) t.setActive(req.active());
        dealTypes.save(t);
        audit.log(actor, "CONTRACT_DEAL_TYPE_UPDATED", "CONTRACT", null,
                "Partner discount of " + t.getLabel() + " changed from " + before + "% to " + t.getPartnerDiscount() + "%",
                Map.of("rate", before.toString()), Map.of("rate", t.getPartnerDiscount().toString()), null);
        return new DealTypeView(t.getCode(), t.getLabel(), t.getPartnerDiscount(), t.isActive());
    }

    // ─── Categories, families, SKUs ────────────────────────────────────────────

    @Transactional
    public CategoryView saveCategory(UUID id, CategoryRequest req, User actor) {
        rbac.requirePermission(actor, "contract.manage");
        String name = req.name().trim();
        ProductCategory c;
        if (id == null) {
            if (categories.existsByNameIgnoreCase(name)) throw new DuplicateResourceException("A category named \"" + name + "\" already exists.");
            c = new ProductCategory();
            c.setPosition((int) categories.count());
        } else {
            c = categories.findById(id).orElseThrow(() -> ResourceNotFoundException.of("Category", "id", id));
            if (!c.getName().equalsIgnoreCase(name) && categories.existsByNameIgnoreCase(name)) {
                throw new DuplicateResourceException("A category named \"" + name + "\" already exists.");
            }
        }
        c.setName(name);
        if (req.active() != null) c.setActive(req.active());
        if (req.annexureText() != null) {
            java.util.List<String> unknown = com.econz.crm.contract.agreement.AgreementText.unknownValues(req.annexureText(),
                    com.econz.crm.contract.agreement.AgreementData.FIELDS.keySet());
            if (!unknown.isEmpty()) throw new IllegalArgumentException("The annexures use names the CRM does not know: " + String.join(", ", unknown) + ".");
            c.setAnnexureText(req.annexureText().replace("\r\n", "\n"));
        }
        categories.save(c);
        audit.log(actor, "CONTRACT_CATALOG_CHANGED", "CONTRACT", c.getId(), "Category saved: " + name, null, null, null);
        return new CategoryView(c.getId(), c.getName(), c.isActive(), List.of(), c.getAnnexureText() == null ? "" : c.getAnnexureText());
    }

    @Transactional
    public FamilyView saveFamily(UUID id, FamilyRequest req, User actor) {
        rbac.requirePermission(actor, "contract.manage");
        ProductCategory category = categories.findById(req.categoryId())
                .orElseThrow(() -> ResourceNotFoundException.of("Category", "id", req.categoryId()));
        String name = req.name().trim();
        ProductFamily f;
        if (id == null) {
            f = new ProductFamily();
            f.setPosition((int) families.count());
        } else {
            f = families.findById(id).orElseThrow(() -> ResourceNotFoundException.of("Family", "id", id));
        }
        boolean renamedOrMoved = id == null || !f.getName().equalsIgnoreCase(name) || !f.getCategory().getId().equals(category.getId());
        if (renamedOrMoved && families.existsByCategoryIdAndNameIgnoreCase(category.getId(), name)) {
            throw new DuplicateResourceException("The category already has a family named \"" + name + "\".");
        }
        f.setCategory(category);
        f.setName(name);
        if (req.active() != null) f.setActive(req.active());
        families.save(f);
        audit.log(actor, "CONTRACT_CATALOG_CHANGED", "CONTRACT", f.getId(), "Family saved: " + name, null, null, null);
        return new FamilyView(f.getId(), category.getId(), f.getName(), f.isActive(), List.of());
    }

    @Transactional
    public SkuView saveSku(UUID id, SkuRequest req, User actor) {
        rbac.requirePermission(actor, "contract.manage");
        ProductFamily family = families.findById(req.familyId())
                .orElseThrow(() -> ResourceNotFoundException.of("Family", "id", req.familyId()));
        String code = req.code() == null || req.code().isBlank() ? null : req.code().trim();
        ProductSku s;
        if (id == null) {
            if (code != null && skus.existsByCodeIgnoreCase(code)) throw new DuplicateResourceException("A SKU with code \"" + code + "\" already exists.");
            s = new ProductSku();
            s.setPosition((int) skus.count());
        } else {
            s = skus.findById(id).orElseThrow(() -> ResourceNotFoundException.of("SKU", "id", id));
            if (code != null && !code.equalsIgnoreCase(s.getCode()) && skus.existsByCodeIgnoreCase(code)) {
                throw new DuplicateResourceException("A SKU with code \"" + code + "\" already exists.");
            }
        }
        s.setFamily(family);
        s.setCode(code);
        s.setName(req.name().trim());
        s.setUnit(req.unit() == null || req.unit().isBlank() ? null : req.unit().trim());
        if (req.active() != null) s.setActive(req.active());
        if (req.schedule() != null) s.setSchedule(req.schedule());
        if (req.partnerDiscount() != null) s.setPartnerDiscount(req.partnerDiscount());
        if (id == null) skus.save(s); // gets its id before the price rows reference it

        Map<String, String> pricesBefore = priceMap(s);
        if (req.prices() != null) applyPrices(s, req.prices());
        skus.save(s);
        Map<String, String> pricesAfter = priceMap(s);
        String priceChanges = describePriceChanges(pricesBefore, pricesAfter);
        audit.log(actor, "CONTRACT_CATALOG_CHANGED", "CONTRACT", s.getId(),
                "SKU saved: " + s.getName() + (priceChanges.isEmpty() ? "" : ". Prices: " + priceChanges),
                priceChanges.isEmpty() ? null : pricesBefore, priceChanges.isEmpty() ? null : pricesAfter, null);
        return skuView(s);
    }

    /** "USD/ANNUAL" to the price, for the audit log. */
    private static Map<String, String> priceMap(ProductSku s) {
        Map<String, String> m = new TreeMap<>();
        for (ProductSkuPrice p : s.getPrices()) {
            m.put(p.getId().getCurrency() + "/" + p.getId().getPlan(), p.getUnitPrice().stripTrailingZeros().toPlainString());
        }
        return m;
    }

    /** One short line per changed, added or removed price; empty when no price changed. */
    static String describePriceChanges(Map<String, String> before, Map<String, String> after) {
        List<String> out = new ArrayList<>();
        for (Map.Entry<String, String> e : after.entrySet()) {
            String old = before.get(e.getKey());
            if (old == null) out.add(e.getKey() + " added at " + e.getValue());
            else if (!old.equals(e.getValue())) out.add(e.getKey() + " " + old + " to " + e.getValue());
        }
        for (String k : before.keySet()) if (!after.containsKey(k)) out.add(k + " removed");
        return String.join("; ", out);
    }

    /** Replaces the plans and currencies a SKU is sold in: one list price per plan and currency. */
    private void applyPrices(ProductSku sku, List<PriceRequest> requested) {
        Map<String, PriceRequest> wanted = new LinkedHashMap<>();
        for (PriceRequest p : requested) wanted.put(p.currency() + "/" + p.plan(), p);
        sku.getPrices().removeIf(existing -> !wanted.containsKey(existing.getId().getCurrency() + "/" + existing.getId().getPlan()));
        for (PriceRequest p : wanted.values()) {
            ProductSkuPrice row = sku.priceFor(p.currency(), p.plan());
            if (row == null) {
                row = new ProductSkuPrice();
                row.setId(new ProductSkuPrice.Key(sku.getId(), p.currency(), p.plan()));
                row.setSku(sku);
                sku.getPrices().add(row);
            }
            row.setUnitPrice(p.unitPrice());
        }
    }

    private static SkuView skuView(ProductSku s) {
        List<PriceView> prices = s.getPrices().stream()
                .sorted(Comparator.comparing((ProductSkuPrice p) -> p.getId().getCurrency()).thenComparing(p -> p.getId().getPlan()))
                .map(p -> new PriceView(p.getId().getCurrency(), p.getId().getPlan(), p.getUnitPrice())).toList();
        return new SkuView(s.getId(), s.getFamily().getId(), s.getCode(), s.getName(), s.getUnit(), s.isActive(),
                s.getSchedule(), s.isPartnerDiscount(), prices);
    }
}

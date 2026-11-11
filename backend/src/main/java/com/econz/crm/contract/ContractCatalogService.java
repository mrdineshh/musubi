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
 * Deal types (with incentive rates) and the product catalogue: category > family > SKU, each SKU with a price and
 * cost per currency. Everyone who can see contracts reads it; only contract.manage changes it. Costs are visible only
 * to people who approve or manage contracts.
 */
@Service
@RequiredArgsConstructor
public class ContractCatalogService {

    private final ContractSupportRepositories.DealTypes dealTypes;
    private final ContractSupportRepositories.Categories categories;
    private final ContractSupportRepositories.Families families;
    private final ContractSupportRepositories.Skus skus;
    private final RbacService rbac;
    private final AuditLogService audit;

    /** What a SKU costs Econz is for the people who decide on a contract, not for whoever writes it. */
    public boolean canSeeCosts(User actor) {
        return rbac.isAdmin(actor) || rbac.hasPermission(actor, "contract.approve") || rbac.hasPermission(actor, "contract.manage");
    }

    @Transactional(readOnly = true)
    public Catalog catalog(User actor) {
        rbac.requirePermission(actor, "contract.view");
        boolean costs = canSeeCosts(actor);

        Map<UUID, List<SkuView>> skusByFamily = new HashMap<>();
        for (ProductSku s : skus.findAllByOrderByPositionAscNameAsc()) {
            skusByFamily.computeIfAbsent(s.getFamily().getId(), k -> new ArrayList<>()).add(skuView(s, costs));
        }
        Map<UUID, List<FamilyView>> familiesByCategory = new HashMap<>();
        for (ProductFamily f : families.findAllByOrderByPositionAscNameAsc()) {
            familiesByCategory.computeIfAbsent(f.getCategory().getId(), k -> new ArrayList<>()).add(
                    new FamilyView(f.getId(), f.getCategory().getId(), f.getName(), f.isActive(),
                            skusByFamily.getOrDefault(f.getId(), List.of())));
        }
        List<CategoryView> tree = new ArrayList<>();
        for (ProductCategory c : categories.findAllByOrderByPositionAscNameAsc()) {
            tree.add(new CategoryView(c.getId(), c.getName(), c.isActive(), familiesByCategory.getOrDefault(c.getId(), List.of())));
        }
        return new Catalog(
                dealTypes.findAllByOrderByPositionAsc().stream()
                        .map(t -> new DealTypeView(t.getCode(), t.getLabel(), t.getIncentiveRate(), t.isActive())).toList(),
                tree, costs);
    }

    // ─── Deal types ────────────────────────────────────────────────────────────

    @Transactional
    public DealTypeView updateDealType(String code, DealTypeRequest req, User actor) {
        rbac.requirePermission(actor, "contract.manage");
        ContractDealType t = dealTypes.findById(code.toUpperCase())
                .orElseThrow(() -> ResourceNotFoundException.of("Deal type", "code", code));
        BigDecimal before = t.getIncentiveRate();
        t.setIncentiveRate(req.incentiveRate());
        if (req.active() != null) t.setActive(req.active());
        dealTypes.save(t);
        audit.log(actor, "CONTRACT_DEAL_TYPE_UPDATED", "CONTRACT", null,
                "Incentive rate of " + t.getLabel() + " changed from " + before + "% to " + t.getIncentiveRate() + "%",
                Map.of("rate", before.toString()), Map.of("rate", t.getIncentiveRate().toString()), null);
        return new DealTypeView(t.getCode(), t.getLabel(), t.getIncentiveRate(), t.isActive());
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
        categories.save(c);
        audit.log(actor, "CONTRACT_CATALOG_CHANGED", "CONTRACT", c.getId(), "Category saved: " + name, null, null, null);
        return new CategoryView(c.getId(), c.getName(), c.isActive(), List.of());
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
        String code = req.code().trim();
        ProductSku s;
        if (id == null) {
            if (skus.existsByCodeIgnoreCase(code)) throw new DuplicateResourceException("A SKU with code \"" + code + "\" already exists.");
            s = new ProductSku();
            s.setPosition((int) skus.count());
        } else {
            s = skus.findById(id).orElseThrow(() -> ResourceNotFoundException.of("SKU", "id", id));
            if (!s.getCode().equalsIgnoreCase(code) && skus.existsByCodeIgnoreCase(code)) {
                throw new DuplicateResourceException("A SKU with code \"" + code + "\" already exists.");
            }
        }
        s.setFamily(family);
        s.setCode(code);
        s.setName(req.name().trim());
        s.setUnit(req.unit() == null || req.unit().isBlank() ? null : req.unit().trim());
        if (req.active() != null) s.setActive(req.active());
        if (id == null) skus.save(s); // gets its id before the price rows reference it

        if (req.prices() != null) applyPrices(s, req.prices());
        skus.save(s);
        audit.log(actor, "CONTRACT_CATALOG_CHANGED", "CONTRACT", s.getId(), "SKU saved: " + code + " " + s.getName(), null, null, null);
        return skuView(s, canSeeCosts(actor));
    }

    /** Replaces the currencies a SKU is sold in. A price sent without a cost keeps the cost already stored. */
    private void applyPrices(ProductSku sku, List<PriceRequest> requested) {
        Map<ContractCurrency, PriceRequest> wanted = new EnumMap<>(ContractCurrency.class);
        for (PriceRequest p : requested) wanted.put(p.currency(), p);
        sku.getPrices().removeIf(existing -> !wanted.containsKey(existing.getId().getCurrency()));
        for (PriceRequest p : wanted.values()) {
            ProductSkuPrice row = sku.priceIn(p.currency());
            if (row == null) {
                row = new ProductSkuPrice();
                row.setId(new ProductSkuPrice.Key(sku.getId(), p.currency()));
                row.setSku(sku);
                sku.getPrices().add(row);
            }
            row.setUnitPrice(p.unitPrice());
            if (p.unitCost() != null) row.setUnitCost(p.unitCost());
        }
    }

    private static SkuView skuView(ProductSku s, boolean costs) {
        List<PriceView> prices = s.getPrices().stream()
                .sorted(Comparator.comparing(p -> p.getId().getCurrency()))
                .map(p -> new PriceView(p.getId().getCurrency(), p.getUnitPrice(), costs ? p.getUnitCost() : null)).toList();
        return new SkuView(s.getId(), s.getFamily().getId(), s.getCode(), s.getName(), s.getUnit(), s.isActive(), prices);
    }
}

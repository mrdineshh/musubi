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
import java.util.Map;
import java.util.UUID;

/** Deal types (with incentive rates) and the product catalogue. Everyone who can see contracts can read them. */
@Service
@RequiredArgsConstructor
public class ContractCatalogService {

    private final ContractSupportRepositories.DealTypes dealTypes;
    private final ContractSupportRepositories.Products products;
    private final RbacService rbac;
    private final AuditLogService audit;

    @Transactional(readOnly = true)
    public Catalog catalog(User actor) {
        rbac.requirePermission(actor, "contract.view");
        return new Catalog(
                dealTypes.findAllByOrderByPositionAsc().stream()
                        .map(t -> new DealTypeView(t.getCode(), t.getLabel(), t.getIncentiveRate(), t.isActive())).toList(),
                products.findAllByOrderByPositionAscNameAsc().stream()
                        .map(p -> new ProductView(p.getId(), p.getName(), p.isActive())).toList());
    }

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

    @Transactional
    public ProductView createProduct(ProductRequest req, User actor) {
        rbac.requirePermission(actor, "contract.manage");
        String name = req.name().trim();
        if (products.existsByNameIgnoreCase(name)) throw new DuplicateResourceException("A product named \"" + name + "\" already exists.");
        ContractProduct p = new ContractProduct();
        p.setName(name);
        p.setActive(req.active() == null || req.active());
        p.setPosition((int) products.count());
        products.save(p);
        audit.log(actor, "CONTRACT_PRODUCT_CREATED", "CONTRACT", p.getId(), "Product added: " + name, null, null, null);
        return new ProductView(p.getId(), p.getName(), p.isActive());
    }

    @Transactional
    public ProductView updateProduct(UUID id, ProductRequest req, User actor) {
        rbac.requirePermission(actor, "contract.manage");
        ContractProduct p = products.findById(id).orElseThrow(() -> ResourceNotFoundException.of("Product", "id", id));
        String name = req.name().trim();
        if (!p.getName().equalsIgnoreCase(name) && products.existsByNameIgnoreCase(name)) {
            throw new DuplicateResourceException("A product named \"" + name + "\" already exists.");
        }
        p.setName(name);
        if (req.active() != null) p.setActive(req.active());
        products.save(p);
        audit.log(actor, "CONTRACT_PRODUCT_UPDATED", "CONTRACT", p.getId(), "Product updated: " + name, null, null, null);
        return new ProductView(p.getId(), p.getName(), p.isActive());
    }
}

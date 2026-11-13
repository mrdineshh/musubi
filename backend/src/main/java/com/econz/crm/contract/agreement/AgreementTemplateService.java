package com.econz.crm.contract.agreement;

import com.econz.crm.common.exception.ResourceNotFoundException;
import com.econz.crm.contract.*;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import com.econz.crm.user.UserRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.*;

/**
 * The agreement templates: which version a contract is drawn with, saving a new version, previews, and the product
 * annexures per category. Only people who manage contracts (RevOps admins, admins) may change them.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class AgreementTemplateService {

    public record TemplateVersion(UUID id, ContractKind kind, int version, String note, LocalDateTime createdAt, String createdBy,
                                  String body) {}

    public record Annexure(UUID categoryId, String category, String text) {}

    public record Field(String name, String meaning) {}

    public record Reference(List<Field> fields, List<String> blocks) {}

    private final AgreementTemplateRepository templates;
    private final ProductCategoryRepository categories;
    private final ContractSignerRepository signers;
    private final UserRepository users;
    private final RbacService rbac;
    private final ContractPdfRenderer renderer;
    private final com.econz.crm.audit.AuditLogService audit;

    /** Writes the first version of each template, and the Google Workspace annexures, from the built-in text. */
    @EventListener(ApplicationReadyEvent.class)
    @Transactional
    public void seed() {
        try {
            for (ContractKind kind : ContractKind.values()) {
                if (templates.findFirstByKindOrderByVersionDesc(kind).isEmpty()) {
                    AgreementTemplate t = new AgreementTemplate();
                    t.setKind(kind);
                    t.setVersion(1);
                    t.setBody(AgreementSource.defaultBody(kind));
                    t.setNote("First version, written from Econz's Orbit agreements");
                    templates.save(t);
                }
            }
            for (ProductCategory c : categories.findAll()) {
                if (c.getAnnexureText() == null) {
                    c.setAnnexureText(AgreementSource.defaultAnnexures(c.getName()));
                    categories.save(c);
                }
            }
        } catch (Exception e) {
            log.warn("[Agreements] Could not write the first template versions: {}", e.getMessage());
        }
    }

    // ─── Used when a document is drawn ─────────────────────────────────────────

    /** Fixes the template version on the contract the first time a document is made for it. */
    public void recordTemplate(Contract c) {
        if (c.getTemplateId() != null) return;
        templates.findFirstByKindOrderByVersionDesc(c.getKind()).ifPresent(t -> c.setTemplateId(t.getId()));
    }

    public AgreementSource sourceFor(Contract c) {
        String body = (c.getTemplateId() != null ? templates.findById(c.getTemplateId()) : templates.findFirstByKindOrderByVersionDesc(c.getKind()))
                .map(AgreementTemplate::getBody).orElseGet(() -> AgreementSource.defaultBody(c.getKind()));
        return new AgreementSource(body, annexureMap(), country(c), econzSigner(c));
    }

    private Map<String, String> annexureMap() {
        Map<String, String> out = new HashMap<>();
        for (ProductCategory c : categories.findAll()) {
            out.put(c.getName(), c.getAnnexureText() == null ? AgreementSource.defaultAnnexures(c.getName()) : c.getAnnexureText());
        }
        return out;
    }

    private static String country(Contract c) {
        return c.getCompany() == null ? null : c.getCompany().getCountryRegion();
    }

    /** Who signs for Econz: the person who did, else the one person who approves contracts (the Head of RevOps). */
    private String econzSigner(Contract c) {
        if (c.getId() != null) {
            Optional<ContractSigner> internal = signers.findByContractIdAndRole(c.getId(), ContractSigner.Role.INTERNAL);
            if (internal.isPresent() && internal.get().getName() != null) return internal.get().getName();
        }
        List<User> approvers = users.findByIsActiveTrue().stream().filter(u -> rbac.hasPermission(u, "contract.approve")).toList();
        return approvers.size() == 1 ? approvers.get(0).getDisplayName() : null;
    }

    // ─── The Templates page ────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public List<TemplateVersion> versions(ContractKind kind, User actor) {
        rbac.requirePermission(actor, "contract.manage");
        Map<UUID, String> names = new HashMap<>();
        List<AgreementTemplate> all = templates.findByKindOrderByVersionDesc(kind);
        users.findAllById(all.stream().map(AgreementTemplate::getCreatedBy).filter(Objects::nonNull).distinct().toList())
                .forEach(u -> names.put(u.getId(), u.getDisplayName()));
        List<TemplateVersion> out = new ArrayList<>();
        for (int i = 0; i < all.size(); i++) {
            AgreementTemplate t = all.get(i);
            // the body only for the current version; older ones are fetched one at a time
            out.add(view(t, names.get(t.getCreatedBy()), i == 0));
        }
        return out;
    }

    @Transactional(readOnly = true)
    public TemplateVersion version(UUID id, User actor) {
        rbac.requirePermission(actor, "contract.manage");
        AgreementTemplate t = templates.findById(id).orElseThrow(() -> ResourceNotFoundException.of("Template", "id", id));
        String by = t.getCreatedBy() == null ? null : users.findById(t.getCreatedBy()).map(User::getDisplayName).orElse(null);
        return view(t, by, true);
    }

    /** Saves the text as the next version. Values the CRM does not know are refused, so a typo never reaches a customer. */
    @Transactional
    public TemplateVersion save(ContractKind kind, String body, String note, User actor) {
        rbac.requirePermission(actor, "contract.manage");
        if (body == null || body.isBlank()) throw new IllegalArgumentException("The template is empty.");
        List<String> unknown = AgreementText.unknownValues(body, AgreementData.FIELDS.keySet());
        if (!unknown.isEmpty()) {
            throw new IllegalArgumentException("The template uses names the CRM does not know: " + String.join(", ", unknown)
                    + ". Check the list of fields beside the editor.");
        }
        int next = templates.findFirstByKindOrderByVersionDesc(kind).map(t -> t.getVersion() + 1).orElse(1);
        AgreementTemplate t = new AgreementTemplate();
        t.setKind(kind);
        t.setVersion(next);
        t.setBody(body.replace("\r\n", "\n"));
        t.setNote(note == null || note.isBlank() ? null : note.trim());
        t.setCreatedBy(actor.getId());
        templates.save(t);
        audit.log(actor, "CONTRACT_TEMPLATE_SAVED", "CONTRACT", t.getId(),
                (kind == ContractKind.NDA ? "NDA" : "Order") + " agreement template version " + next + " saved", null, null, null);
        return view(t, actor.getDisplayName(), true);
    }

    /** A PDF of the given text (or the current version) filled with a sample customer, so changes can be checked before saving. */
    @Transactional(readOnly = true)
    public byte[] preview(ContractKind kind, String body, User actor) {
        rbac.requirePermission(actor, "contract.manage");
        String text = body == null || body.isBlank()
                ? templates.findFirstByKindOrderByVersionDesc(kind).map(AgreementTemplate::getBody).orElse(AgreementSource.defaultBody(kind))
                : body;
        Contract sample = SampleContract.of(kind);
        return renderer.render(sample, new AgreementSource(text, annexureMap(), null, "Head of RevOps"), "PREVIEW",
                null, null, List.of());
    }

    @Transactional(readOnly = true)
    public List<Annexure> annexures(User actor) {
        rbac.requirePermission(actor, "contract.manage");
        return categories.findAll().stream().sorted(Comparator.comparingInt(ProductCategory::getPosition))
                .map(c -> new Annexure(c.getId(), c.getName(), c.getAnnexureText() == null ? "" : c.getAnnexureText())).toList();
    }

    @Transactional
    public Annexure saveAnnexure(UUID categoryId, String text, User actor) {
        rbac.requirePermission(actor, "contract.manage");
        ProductCategory c = categories.findById(categoryId).orElseThrow(() -> ResourceNotFoundException.of("Category", "id", categoryId));
        List<String> unknown = AgreementText.unknownValues(text, AgreementData.FIELDS.keySet());
        if (!unknown.isEmpty()) throw new IllegalArgumentException("The annexures use names the CRM does not know: " + String.join(", ", unknown) + ".");
        c.setAnnexureText(text == null ? "" : text.replace("\r\n", "\n"));
        categories.save(c);
        audit.log(actor, "CONTRACT_TEMPLATE_SAVED", "CONTRACT", c.getId(), "Annexures saved for " + c.getName(), null, null, null);
        return new Annexure(c.getId(), c.getName(), c.getAnnexureText());
    }

    public Reference reference() {
        List<Field> fields = AgreementData.FIELDS.entrySet().stream().map(e -> new Field(e.getKey(), e.getValue())).toList();
        return new Reference(fields, List.of("title-box", "signatures", "schedule-A1", "schedule-A2", "schedule-A3", "product-annexures"));
    }

    private static TemplateVersion view(AgreementTemplate t, String by, boolean withBody) {
        return new TemplateVersion(t.getId(), t.getKind(), t.getVersion(), t.getNote(), t.getCreatedAt(), by, withBody ? t.getBody() : null);
    }

    /** A made-up customer for previews: an order with a licence and a migration, or a mutual NDA. */
    static final class SampleContract {
        static Contract of(ContractKind kind) {
            Contract c = new Contract();
            c.setKind(kind);
            c.setContractNumber(kind == ContractKind.NDA ? "NDA-IN-2026-0000" : "ORD-IN-2026-0000");
            c.setTitle("Preview");
            c.setRegion(ContractRegion.IND);
            c.setCurrency(ContractCurrency.INR);
            c.setCustomerName("SAMPLE CUSTOMER PRIVATE LIMITED");
            c.setCustomerShortName("Sample Customer");
            c.setCustomerAddress("12, Sample Road, Indiranagar, Bengaluru, Karnataka 560038");
            c.setCustomerTaxId("29AAPFU0939F1ZV");
            c.setCustomerTaxType("GST");
            c.setCustomerIndustry("Information Technology");
            c.setVatPercent(new BigDecimal("18"));
            c.setSignatoryName("Asha Rao");
            c.setSignatoryDesignation("Director");
            c.setStartDate(LocalDate.now());
            c.setNdaConfidentialityYears(2);
            if (kind == ContractKind.ORDER) {
                CompanyDomain d = new CompanyDomain();
                d.setDomain("samplecustomer.com");
                c.getLineItems().add(line(d, "Google Workspace Business Starter", "Google Workspace Business", ProductSchedule.LICENCE,
                        "20", "3000", SubscriptionPlan.M12, PaymentPlan.YEARLY));
                c.getLineItems().add(line(d, "GWS - Data Migration", "Workspace Professional Services", ProductSchedule.PROFESSIONAL_SERVICE,
                        "20", "1450", SubscriptionPlan.ONE_TIME, PaymentPlan.ONE_TIME));
            }
            return c;
        }

        private static ContractLineItem line(CompanyDomain d, String name, String family, ProductSchedule s, String qty, String unit,
                                             SubscriptionPlan plan, PaymentPlan pay) {
            ContractLineItem l = new ContractLineItem();
            l.setProductName(name);
            l.setFamilyName(family);
            l.setCategoryName("Google Workspace");
            l.setSchedule(s);
            l.setQuantity(new BigDecimal(qty));
            l.setUnitSellPrice(new BigDecimal(unit));
            l.setLineTotal(new BigDecimal(unit).multiply(new BigDecimal(qty)));
            l.setUnitPrice(new BigDecimal(unit));
            l.setSubscriptionPlan(plan);
            l.setPaymentPlan(pay);
            l.setCreditDays(7);
            l.setDomain(d);
            l.setStartDate(LocalDate.now());
            return l;
        }
    }
}

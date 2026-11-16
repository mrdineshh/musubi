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
 * Named agreement templates and their versions: which one a contract is drawn with, creating, renaming, the default per
 * kind, archiving, saving a new version, and previews. Only people who manage contracts (RevOps admins, admins) may change
 * them; anyone who can see contracts may list the templates in use, to choose one for a new order or NDA.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class AgreementTemplateService {

    public record TemplateDoc(UUID id, ContractKind kind, String name, String description, boolean isDefault, boolean archived,
                              int currentVersion, UUID currentVersionId, LocalDateTime updatedAt, String updatedBy,
                              long versionCount, long usedBy) {}

    public record TemplateVersion(UUID id, UUID docId, ContractKind kind, int version, String note, LocalDateTime createdAt,
                                  String createdBy, String body) {}

    /** A template a new order or NDA can use. */
    public record TemplateOption(UUID id, String name, String description, boolean isDefault) {}

    public record Field(String name, String meaning) {}

    public record Reference(List<Field> fields, List<String> blocks) {}

    private final AgreementTemplateRepository templates;
    private final AgreementTemplateDocRepository docs;
    private final ProductCategoryRepository categories;
    private final ContractSignerRepository signers;
    private final ContractRepository contracts;
    private final UserRepository users;
    private final RbacService rbac;
    private final ContractPdfRenderer renderer;
    private final com.econz.crm.audit.AuditLogService audit;
    private final ContractWordingRepository wording;

    static String defaultName(ContractKind kind) {
        return kind == ContractKind.NDA ? "Mutual Non-Disclosure Agreement" : "Master Sales and Services Agreement";
    }

    /** Makes sure each kind has a default template with a first version, and the Google Workspace annexures exist. */
    @EventListener(ApplicationReadyEvent.class)
    @Transactional
    public void seed() {
        try {
            for (ContractKind kind : ContractKind.values()) {
                if (docs.findFirstByKindAndIsDefaultTrue(kind).isPresent()) continue;
                AgreementTemplateDoc d = new AgreementTemplateDoc();
                d.setKind(kind);
                d.setName(defaultName(kind));
                d.setDescription(kind == ContractKind.NDA ? "The standard mutual NDA, written from the Orbit NDAs."
                        : "The standard order agreement with Annexure A, written from the Orbit agreements.");
                d.setDefault(true);
                docs.save(d);
                newVersion(d, AgreementSource.defaultBody(kind), "First version, written from Econz's Orbit agreements", null);
            }
            upgradeProfessionalServicesText();
            for (ProductCategory c : categories.findAll()) {
                if (c.getAnnexureText() == null) {
                    c.setAnnexureText(AgreementSource.defaultAnnexures(c.getName()));
                    categories.save(c);
                }
            }
        } catch (Exception e) {
            log.warn("[Agreements] Could not write the first templates: {}", e.getMessage());
        }
    }

    /**
     * The professional-services paragraph and the Client's Obligations of Annexure A belong with Schedule A2, so they print only
     * when the order has professional services. Order templates written before that get it as a new version (the old version
     * stays in the history); a template that was edited around those parts is left alone.
     */
    private void upgradeProfessionalServicesText() {
        for (AgreementTemplateDoc d : docs.findAll()) {
            if (d.getKind() != ContractKind.ORDER) continue;
            templates.findFirstByDocIdOrderByVersionDesc(d.getId()).ifPresent(latest -> {
                String upgraded = onlyWithProfessionalServices(latest.getBody());
                if (upgraded != null) newVersion(d, upgraded, "Annexure A: the professional services paragraph and the Client's Obligations are printed only when the order has Schedule A2 products", null);
            });
        }
    }

    static String onlyWithProfessionalServices(String body) {
        if (body == null || body.contains("{{#if schedule.A2}}")) return null;
        int a = body.indexOf("Details of any Econz professional or managed services");
        int b = body.indexOf("{{block:schedule-A3}}");
        if (a < 0 || b < 0 || b < a || (a > 0 && body.charAt(a - 1) != '\n')) return null;
        String middle = body.substring(a, b).stripTrailing();
        if (middle.contains("{{#if") || middle.contains("{{else}}") || middle.contains("{{/if}}")) return null;
        return body.substring(0, a) + "{{#if schedule.A2}}\n" + middle + "\n{{/if}}\n\n" + body.substring(b);
    }

    // ─── Used when a document is drawn ─────────────────────────────────────────

    /** Fixes the template version on the contract the first time a document is made for it. */
    public void recordTemplate(Contract c) {
        if (c.getTemplateId() != null) return;
        docFor(c).flatMap(d -> templates.findFirstByDocIdOrderByVersionDesc(d.getId())).ifPresent(t -> {
            c.setTemplateId(t.getId());
            c.setTemplateDocId(t.getDocId());
        });
    }

    /** What the contract's documents are drawn from: its own wording if it has some, else its template's. */
    public AgreementSource sourceFor(Contract c) {
        return sourceWithBody(c, customWording(c).orElseGet(() -> templateBody(c)));
    }

    /** The same, with the given agreement text (a contract's wording being edited, for its preview). */
    public AgreementSource sourceWithBody(Contract c, String body) {
        String[] signer = econzSigner(c);
        return new AgreementSource(body, annexureMap(), country(c), signer[0], signer[1]);
    }

    /** The text of the template version the contract uses (the one fixed on it, else the newest of its template). */
    public String templateBody(Contract c) {
        Optional<AgreementTemplate> t = c.getTemplateId() != null ? templates.findById(c.getTemplateId())
                : docFor(c).flatMap(d -> templates.findFirstByDocIdOrderByVersionDesc(d.getId()));
        return t.map(AgreementTemplate::getBody).orElseGet(() -> AgreementSource.defaultBody(c.getKind()));
    }

    /** The contract's own wording, when its newest wording version has a text (none, or "back to the template", gives empty). */
    public Optional<String> customWording(Contract c) {
        if (c.getId() == null) return Optional.empty();
        return wording.findFirstByContractIdOrderByVersionDesc(c.getId()).map(ContractWording::getBody);
    }

    /** The named template a contract uses: the one chosen on it, else the default of its kind. */
    private Optional<AgreementTemplateDoc> docFor(Contract c) {
        if (c.getTemplateDocId() != null) {
            Optional<AgreementTemplateDoc> chosen = docs.findById(c.getTemplateDocId());
            if (chosen.isPresent()) return chosen;
        }
        return docs.findFirstByKindAndIsDefaultTrue(c.getKind());
    }

    /** Checks a template chosen on a contract: it must exist, be of the contract's kind and not be archived. */
    public UUID validChoice(UUID docId, ContractKind kind) {
        if (docId == null) return null;
        AgreementTemplateDoc d = requireDoc(docId);
        if (d.getKind() != kind) throw new IllegalArgumentException("\"" + d.getName() + "\" is not a template for this kind of contract.");
        if (d.isArchived()) throw new IllegalArgumentException("\"" + d.getName() + "\" is archived. Choose another template.");
        return d.getId();
    }

    /** The template's name and version for the contract page ("Master Sales and Services Agreement, version 3"). */
    public String describe(Contract c) {
        Optional<AgreementTemplate> t = c.getTemplateId() != null ? templates.findById(c.getTemplateId()) : Optional.empty();
        Optional<AgreementTemplateDoc> d = t.isPresent() ? docs.findById(t.get().getDocId()) : docFor(c);
        if (d.isEmpty()) return null;
        String own = customWording(c).isPresent() ? " (wording changed for this contract)" : "";
        return d.get().getName() + t.map(v -> ", version " + v.getVersion()).orElse("") + own;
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

    /**
     * Who signs for Econz and their designation: the person who did (their designation when they signed), else the one
     * person who approves contracts, with the designation on their profile.
     */
    private String[] econzSigner(Contract c) {
        if (c.getId() != null) {
            Optional<ContractSigner> internal = signers.findByContractIdAndRole(c.getId(), ContractSigner.Role.INTERNAL);
            if (internal.isPresent() && internal.get().getName() != null) {
                return new String[] {internal.get().getName(), internal.get().getDesignation()};
            }
        }
        List<User> approvers = users.findAll().stream().filter(u -> rbac.hasPermission(u, "contract.approve")).toList();
        return approvers.size() == 1 ? new String[] {approvers.get(0).getDisplayName(), approvers.get(0).getJobRole()} : new String[] {null, null};
    }

    // ─── Templates ─────────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public List<TemplateDoc> list(User actor) {
        rbac.requirePermission(actor, "contract.manage");
        return docs.findAllByOrderByKindAscNameAsc().stream().map(this::docView).toList();
    }

    /** The templates a new order or NDA can use, the default first. */
    @Transactional(readOnly = true)
    public List<TemplateOption> options(ContractKind kind, User actor) {
        rbac.requirePermission(actor, "contract.view");
        return docs.findAllByOrderByKindAscNameAsc().stream().filter(d -> d.getKind() == kind && !d.isArchived())
                .sorted(Comparator.comparing((AgreementTemplateDoc d) -> !d.isDefault()).thenComparing(AgreementTemplateDoc::getName))
                .map(d -> new TemplateOption(d.getId(), d.getName(), d.getDescription(), d.isDefault())).toList();
    }

    /** A new template, starting from a copy of another template's current wording or from the standard text. */
    @Transactional
    public TemplateDoc create(ContractKind kind, String name, String description, UUID copyFrom, User actor) {
        rbac.requirePermission(actor, "contract.manage");
        String clean = requireName(name);
        if (docs.existsByKindAndNameIgnoreCase(kind, clean)) throw new IllegalArgumentException("There is already a template called \"" + clean + "\".");
        String body = AgreementSource.defaultBody(kind);
        String note = "Started from the standard wording";
        if (copyFrom != null) {
            AgreementTemplateDoc source = requireDoc(copyFrom);
            if (source.getKind() != kind) throw new IllegalArgumentException("A template can only be copied from one of the same kind.");
            body = templates.findFirstByDocIdOrderByVersionDesc(copyFrom).map(AgreementTemplate::getBody).orElse(body);
            note = "Copied from \"" + source.getName() + "\"";
        }
        AgreementTemplateDoc d = new AgreementTemplateDoc();
        d.setKind(kind);
        d.setName(clean);
        d.setDescription(blankToNull(description));
        d.setCreatedBy(actor.getId());
        d.setDefault(docs.findFirstByKindAndIsDefaultTrue(kind).isEmpty());
        docs.save(d);
        newVersion(d, body, note, actor);
        audit.log(actor, "CONTRACT_TEMPLATE_SAVED", "CONTRACT", d.getId(), "Agreement template created: " + clean, null, null, null);
        return docView(d);
    }

    @Transactional
    public TemplateDoc update(UUID id, String name, String description, User actor) {
        rbac.requirePermission(actor, "contract.manage");
        AgreementTemplateDoc d = requireDoc(id);
        String clean = requireName(name);
        if (!clean.equalsIgnoreCase(d.getName()) && docs.existsByKindAndNameIgnoreCase(d.getKind(), clean)) {
            throw new IllegalArgumentException("There is already a template called \"" + clean + "\".");
        }
        d.setName(clean);
        d.setDescription(blankToNull(description));
        docs.save(d);
        audit.log(actor, "CONTRACT_TEMPLATE_SAVED", "CONTRACT", d.getId(), "Agreement template details saved: " + clean, null, null, null);
        return docView(d);
    }

    /** Makes a template the one new contracts of its kind use. */
    @Transactional
    public TemplateDoc makeDefault(UUID id, User actor) {
        rbac.requirePermission(actor, "contract.manage");
        AgreementTemplateDoc d = requireDoc(id);
        if (d.isArchived()) throw new IllegalArgumentException("An archived template cannot be the default. Restore it first.");
        docs.findFirstByKindAndIsDefaultTrue(d.getKind()).filter(o -> !o.getId().equals(id)).ifPresent(o -> {
            o.setDefault(false);
            docs.saveAndFlush(o);
        });
        d.setDefault(true);
        docs.save(d);
        audit.log(actor, "CONTRACT_TEMPLATE_SAVED", "CONTRACT", d.getId(), "Default agreement template: " + d.getName(), null, null, null);
        return docView(d);
    }

    /** Archived templates are not offered for new contracts; contracts that used one keep it. */
    @Transactional
    public TemplateDoc archive(UUID id, boolean archived, User actor) {
        rbac.requirePermission(actor, "contract.manage");
        AgreementTemplateDoc d = requireDoc(id);
        if (archived && d.isDefault()) throw new IllegalArgumentException("The default template cannot be archived. Make another one the default first.");
        d.setArchived(archived);
        docs.save(d);
        audit.log(actor, "CONTRACT_TEMPLATE_SAVED", "CONTRACT", d.getId(), (archived ? "Archived" : "Restored") + " agreement template " + d.getName(), null, null, null);
        return docView(d);
    }

    // ─── Versions ──────────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public List<TemplateVersion> versions(UUID docId, User actor) {
        rbac.requirePermission(actor, "contract.manage");
        AgreementTemplateDoc d = requireDoc(docId);
        List<AgreementTemplate> all = templates.findByDocIdOrderByVersionDesc(docId);
        Map<UUID, String> names = names(all.stream().map(AgreementTemplate::getCreatedBy).filter(Objects::nonNull).toList());
        List<TemplateVersion> out = new ArrayList<>();
        for (int i = 0; i < all.size(); i++) out.add(view(all.get(i), d.getKind(), names.get(all.get(i).getCreatedBy()), i == 0));
        return out;
    }

    @Transactional(readOnly = true)
    public TemplateVersion version(UUID id, User actor) {
        rbac.requirePermission(actor, "contract.manage");
        AgreementTemplate t = templates.findById(id).orElseThrow(() -> ResourceNotFoundException.of("Template version", "id", id));
        String by = t.getCreatedBy() == null ? null : names(List.of(t.getCreatedBy())).get(t.getCreatedBy());
        return view(t, requireDoc(t.getDocId()).getKind(), by, true);
    }

    /** Saves the text as the template's next version. Names the CRM does not know are refused, so a typo never reaches a customer. */
    @Transactional
    public TemplateVersion save(UUID docId, String body, String note, User actor) {
        rbac.requirePermission(actor, "contract.manage");
        AgreementTemplateDoc d = requireDoc(docId);
        if (body == null || body.isBlank()) throw new IllegalArgumentException("The template is empty.");
        requireKnownNames(body);
        AgreementTemplate t = newVersion(d, body, note, actor);
        d.setUpdatedAt(LocalDateTime.now());
        docs.save(d);
        audit.log(actor, "CONTRACT_TEMPLATE_SAVED", "CONTRACT", t.getId(), d.getName() + ": version " + t.getVersion() + " saved", null, null, null);
        return view(t, d.getKind(), actor.getDisplayName(), true);
    }

    /** A PDF of the given text (or the template's current version) filled with a sample customer, before saving. */
    @Transactional(readOnly = true)
    public byte[] preview(UUID docId, String body, User actor) {
        rbac.requirePermission(actor, "contract.manage");
        AgreementTemplateDoc d = requireDoc(docId);
        String text = body == null || body.isBlank()
                ? templates.findFirstByDocIdOrderByVersionDesc(docId).map(AgreementTemplate::getBody).orElse(AgreementSource.defaultBody(d.getKind()))
                : body;
        requireKnownNames(text);
        return renderer.render(SampleContract.of(d.getKind()),
                new AgreementSource(text, annexureMap(), null, actor.getDisplayName(), actor.getJobRole()), "PREVIEW", null, null, List.of());
    }

    public Reference reference() {
        List<Field> fields = AgreementData.FIELDS.entrySet().stream().map(e -> new Field(e.getKey(), e.getValue())).toList();
        return new Reference(fields, List.of("title-box", "signatures", "schedule-A1", "schedule-A2", "schedule-A3", "product-annexures"));
    }

    // ─── Helpers ───────────────────────────────────────────────────────────────

    private AgreementTemplate newVersion(AgreementTemplateDoc d, String body, String note, User actor) {
        int next = templates.findFirstByDocIdOrderByVersionDesc(d.getId()).map(t -> t.getVersion() + 1).orElse(1);
        AgreementTemplate t = new AgreementTemplate();
        t.setDocId(d.getId());
        t.setKind(d.getKind());
        t.setVersion(next);
        t.setBody(body.replace("\r\n", "\n"));
        t.setNote(blankToNull(note));
        t.setCreatedBy(actor == null ? null : actor.getId());
        return templates.save(t);
    }

    public static void requireKnownNames(String text) {
        List<String> unknown = AgreementText.unknownValues(text, AgreementData.FIELDS.keySet());
        if (!unknown.isEmpty()) {
            throw new IllegalArgumentException("The template uses names the CRM does not know: " + String.join(", ", unknown)
                    + ". Check the list of fields beside the editor.");
        }
    }

    private AgreementTemplateDoc requireDoc(UUID id) {
        return docs.findById(id).orElseThrow(() -> ResourceNotFoundException.of("Template", "id", id));
    }

    private static String requireName(String name) {
        String clean = name == null ? "" : name.trim();
        if (clean.isEmpty()) throw new IllegalArgumentException("Give the template a name.");
        if (clean.length() > 200) throw new IllegalArgumentException("The name is longer than 200 characters.");
        return clean;
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }

    private Map<UUID, String> names(List<UUID> ids) {
        Map<UUID, String> out = new HashMap<>();
        if (ids.isEmpty()) return out;
        users.findAllById(ids.stream().distinct().toList()).forEach(u -> out.put(u.getId(), u.getDisplayName()));
        return out;
    }

    private TemplateDoc docView(AgreementTemplateDoc d) {
        Optional<AgreementTemplate> cur = templates.findFirstByDocIdOrderByVersionDesc(d.getId());
        UUID by = cur.map(AgreementTemplate::getCreatedBy).orElse(d.getCreatedBy());
        String byName = by == null ? null : users.findById(by).map(User::getDisplayName).orElse(null);
        return new TemplateDoc(d.getId(), d.getKind(), d.getName(), d.getDescription(), d.isDefault(), d.isArchived(),
                cur.map(AgreementTemplate::getVersion).orElse(0), cur.map(AgreementTemplate::getId).orElse(null),
                cur.map(AgreementTemplate::getCreatedAt).orElse(d.getUpdatedAt()), byName,
                templates.countByDocId(d.getId()), contracts.countByTemplateDocId(d.getId()));
    }

    private static TemplateVersion view(AgreementTemplate t, ContractKind kind, String by, boolean withBody) {
        return new TemplateVersion(t.getId(), t.getDocId(), kind, t.getVersion(), t.getNote(), t.getCreatedAt(), by,
                withBody ? t.getBody() : null);
    }

    /** A made-up customer for previews: an order with a licence and a migration, or a mutual NDA. */
    public static final class SampleContract {
        public static Contract of(ContractKind kind) {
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
                        "120", "3000", SubscriptionPlan.M12, PaymentPlan.YEARLY));
                c.getLineItems().add(line(d, "GWS - Data Migration", "Workspace Professional Services", ProductSchedule.PROFESSIONAL_SERVICE,
                        "120", "1450", SubscriptionPlan.ONE_TIME, PaymentPlan.ONE_TIME));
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

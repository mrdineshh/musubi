package com.econz.crm.contract.agreement;

import com.econz.crm.contract.*;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.*;

/**
 * The values an agreement template can use, worked out from the contract. The wording rules come from Orbit's agreements,
 * with their mistakes fixed: the customer's legal form follows the 4th letter of its PAN instead of always "a company
 * incorporated under the Companies Act", a customer outside India is described by its country and VAT number, an industry
 * of "Other" is left out, and the term reads "on a month-to-month basis" for Flex instead of "for a period of Flex".
 */
public final class AgreementData {

    private AgreementData() {}

    public static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("dd/MM/yyyy", Locale.ENGLISH);

    /** Everything a template may refer to, with what it means, for the editor's reference list. */
    public static final Map<String, String> FIELDS;
    static {
        Map<String, String> f = new LinkedHashMap<>();
        f.put("contract.number", "Agreement number, e.g. ORD-IN-2026-0001");
        f.put("contract.effectiveDate", "Order: the first product's start date. NDA: its effective date");
        f.put("contract.executionDate", "When both parties have signed (empty until then)");
        f.put("contract.termPhrase", "\"for a period of 12 Months\", or \"on a month-to-month basis\" for Flex");
        f.put("contract.creditTerms", "Payment terms from the credit limit, e.g. \"7 Days\" (the longest of the lines)");
        f.put("schedule.A1", "Has a value only when the order has licences (Schedule A1); use it with {{#if}} to print text only then");
        f.put("schedule.A2", "Has a value only when the order has professional services (Schedule A2)");
        f.put("schedule.A3", "Has a value only when the order has technical support (Schedule A3)");
        f.put("contract.productLine", "The OEM products sold, e.g. \"Google Workspace Business\" or \"Microsoft\"");
        f.put("contract.currency", "INR, USD, AED or GBP");
        f.put("customer.name", "The customer's legal name");
        f.put("customer.shortName", "The short name (NDA: how the customer is referred to)");
        f.put("customer.partyDescription", "\"a company incorporated under the Companies Act, 1956/2013, having GSTIN: ...\" (follows the PAN and the country)");
        f.put("customer.address", "Registered office address");
        f.put("customer.industry", "Line of business; empty when unknown or \"Other\"");
        f.put("customer.indian", "Not empty for a customer in India (use with #if)");
        f.put("customer.taxLabel", "GST in India, VAT for UAE and UK, sales tax for the US");
        f.put("customer.taxId", "GSTIN, PAN or VAT number as entered");
        f.put("signatory.name", "The customer's signing authority");
        f.put("signatory.designation", "The signing authority's title");
        f.put("econz.signerName", "Who signs for Econz");
        f.put("econz.signerTitle", "Their designation, from their profile");
        f.put("nda.term", "NDA: \"two (2) years\"");
        f.put("nda.purpose", "NDA: the Permitted Purpose");
        f.put("nda.governingLaw", "NDA: \"the laws of India\"");
        FIELDS = Collections.unmodifiableMap(f);
    }

    public static final Set<String> BLOCKS = Set.of("title-box", "signatures", "schedule-A1", "schedule-A2", "schedule-A3", "product-annexures");

    public static Map<String, String> values(Contract c, String country, String econzSigner) {
        return values(c, country, econzSigner, null);
    }

    public static Map<String, String> values(Contract c, String country, String econzSigner, String econzSignerTitle) {
        Map<String, String> v = new HashMap<>();
        v.put("contract.number", nz(c.getContractNumber()));
        v.put("contract.currency", c.getCurrency() == null ? "" : c.getCurrency().name());
        LocalDate effective = c.getKind() == ContractKind.NDA ? c.getStartDate() : firstStart(c);
        v.put("contract.effectiveDate", effective == null ? "the date on which Econz first provides the Services" : effective.format(DATE));
        if (c.getKind() == ContractKind.NDA && effective == null) v.put("contract.effectiveDate", "the date of its execution");
        v.put("contract.executionDate", c.getCompletedAt() == null ? "" : stamp(c.getCompletedAt()));
        v.put("contract.termPhrase", termPhrase(c));
        v.put("contract.creditTerms", creditTerms(c));
        v.put("contract.productLine", productLine(c));
        for (ProductSchedule sch : ProductSchedule.values()) {
            boolean has = c.getKind() == ContractKind.ORDER && c.getLineItems().stream().anyMatch(l -> l.getSchedule() == sch);
            v.put("schedule." + sch.number(), has ? "yes" : "");
        }

        boolean indian = c.getRegion() == ContractRegion.IND;
        v.put("customer.name", nz(c.getCustomerName()));
        v.put("customer.shortName", blank(c.getCustomerShortName()) ? nz(c.getCustomerName()) : c.getCustomerShortName().trim());
        v.put("customer.address", address(c.getCustomerAddress()));
        v.put("customer.industry", industry(c.getCustomerIndustry()));
        v.put("customer.indian", indian ? "yes" : "");
        v.put("customer.taxLabel", taxLabel(c.getRegion()));
        v.put("customer.taxId", nz(c.getCustomerTaxId()));
        v.put("customer.partyDescription", partyDescription(indian, c.getCustomerTaxType(), c.getCustomerTaxId(), country, c.getRegion()));
        v.put("signatory.name", nz(c.getSignatoryName()));
        v.put("signatory.designation", nz(c.getSignatoryDesignation()));
        v.put("econz.signerName", nz(econzSigner));
        v.put("econz.signerTitle", nz(econzSignerTitle));
        v.put("nda.term", years(c.getNdaConfidentialityYears()));
        v.put("nda.purpose", blank(c.getNdaPurpose()) ? "sharing business leads between the Parties" : c.getNdaPurpose().trim());
        v.put("nda.governingLaw", governingLaw(c.getNdaGoverningLaw()));
        return v;
    }

    // ─── Rules ─────────────────────────────────────────────────────────────────

    static LocalDate firstStart(Contract c) {
        return c.getLineItems().stream().map(ContractLineItem::getStartDate).filter(Objects::nonNull).min(LocalDate::compareTo)
                .orElse(c.getStartDate());
    }

    /** The longest committed plan; Flex only reads month to month; one-time only falls back to a year. */
    static String termPhrase(Contract c) {
        int months = 0;
        boolean flex = false;
        for (ContractLineItem l : c.getLineItems()) {
            if (l.getSubscriptionPlan().fixedMonths() != null) months = Math.max(months, l.getSubscriptionPlan().fixedMonths());
            if (l.getSubscriptionPlan() == SubscriptionPlan.FLEX) flex = true;
        }
        if (months > 0) return "for a period of " + months + " Months";
        if (flex) return "on a month-to-month basis";
        return "for a period of 12 Months";
    }

    static String creditTerms(Contract c) {
        int days = c.getLineItems().stream().mapToInt(ContractLineItem::getCreditDays).max().orElse(0);
        return days + " Days";
    }

    /** "Google Workspace Business", "Google Workspace Enterprise", "Microsoft"...: what Orbit puts in the title and clause 1.3. */
    static String productLine(Contract c) {
        LinkedHashSet<String> names = new LinkedHashSet<>();
        for (ContractLineItem l : c.getLineItems()) {
            if (l.getSchedule() != ProductSchedule.LICENCE) continue;
            String family = nz(l.getFamilyName());
            String category = nz(l.getCategoryName());
            if (family.startsWith("Google Workspace")) names.add(family);
            else if (!category.isBlank()) names.add(category);
        }
        if (names.isEmpty()) {
            for (ContractLineItem l : c.getLineItems()) if (!nz(l.getCategoryName()).isBlank()) names.add(l.getCategoryName());
        }
        return names.isEmpty() ? "Google Workspace" : String.join(" / ", names);
    }

    /** The legal form from the 4th letter of an Indian PAN (it is also characters 3 to 12 of a GSTIN). */
    static String partyDescription(boolean indian, String taxType, String taxId, String country, ContractRegion region) {
        String id = taxId == null ? "" : taxId.trim().toUpperCase(Locale.ROOT);
        if (!indian) {
            String where = blank(country) ? regionCountry(region) : country.trim();
            String base = "a company incorporated under the laws of " + where;
            return id.isEmpty() ? base : base + ", having " + (region == ContractRegion.US ? "Tax ID" : "VAT / TRN") + ": " + id;
        }
        String pan = id.length() == 15 ? id.substring(2, 12) : id;
        char kind = pan.length() >= 4 ? pan.charAt(3) : 'C';
        String form = switch (kind) {
            case 'P' -> "an individual / sole proprietorship";
            case 'F' -> "a partnership firm / limited liability partnership registered in India";
            case 'H' -> "a Hindu Undivided Family";
            case 'T' -> "a trust registered in India";
            case 'A', 'B' -> "an association of persons";
            case 'G', 'L' -> "a government body";
            default -> "a company incorporated under the Companies Act, 1956/2013";
        };
        if (id.isEmpty()) return form;
        String label = id.length() == 15 || "GST".equalsIgnoreCase(taxType) ? "GSTIN" : "PAN";
        return form + ", having " + label + ": " + id;
    }

    static String taxLabel(ContractRegion region) {
        if (region == null) return "GST";
        return switch (region) {
            case IND -> "GST";
            case UAE, UK -> "VAT";
            case US -> "sales tax";
        };
    }

    static String regionCountry(ContractRegion r) {
        if (r == null) return "India";
        return switch (r) {
            case IND -> "India";
            case UAE -> "the United Arab Emirates";
            case UK -> "England and Wales";
            case US -> "the United States of America";
        };
    }

    /** "Other" and blanks are left out, so a document never says "engaged in the business of Other". */
    static String industry(String raw) {
        if (blank(raw)) return "";
        String s = raw.trim();
        return s.equalsIgnoreCase("other") || s.equalsIgnoreCase("others") ? "" : s;
    }

    /** Address parts joined cleanly: no leading ", ", no doubled commas. */
    static String address(String raw) {
        if (blank(raw)) return "";
        List<String> parts = new ArrayList<>();
        for (String p : raw.replace("\n", ",").split(",")) if (!p.isBlank()) parts.add(p.trim());
        return String.join(", ", parts);
    }

    private static final String[] NUMBERS = {"zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"};

    static String years(Integer y) {
        if (y == null || y <= 0) return "two (2) years";
        String word = y < NUMBERS.length ? NUMBERS[y] : String.valueOf(y);
        return word + " (" + y + ") year" + (y == 1 ? "" : "s");
    }

    static String governingLaw(String raw) {
        if (blank(raw)) return "the laws of India";
        String s = raw.trim();
        String lower = s.toLowerCase(Locale.ROOT);
        if (lower.startsWith("the laws")) return s;
        if (lower.startsWith("laws")) return "the " + s;
        return "the laws of " + s;
    }

    static String stamp(java.time.LocalDateTime utc) {
        return utc.atZone(java.time.ZoneOffset.UTC).withZoneSameInstant(java.time.ZoneId.of("Asia/Kolkata"))
                .format(DateTimeFormatter.ofPattern("dd/MM/yyyy hh:mm a", Locale.ENGLISH));
    }

    /** Indian grouping for rupees (7,44,120.00), the usual grouping for other currencies. */
    public static String money(BigDecimal v, String currency) {
        return com.econz.crm.common.util.MoneyFormat.amount(v, currency);
    }

    /** The customer's column heading over the signatures: "For and on behalf of ACME CORPORATION PVT LTD", as Econz's is. */
    public static String clientSignatureHeading(Map<String, String> values) {
        String name = values.get("customer.name");
        return "For and on behalf of " + (blank(name) ? "CLIENT" : name.trim().toUpperCase(Locale.ENGLISH));
    }

    public static final String ECONZ_SIGNATURE_HEADING = "For and on behalf of ECONZ IT SERVICES PRIVATE LIMITED";

    static boolean blank(String s) { return s == null || s.isBlank(); }

    static String nz(String s) { return s == null ? "" : s; }
}

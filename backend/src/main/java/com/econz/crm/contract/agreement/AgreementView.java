package com.econz.crm.contract.agreement;

import com.econz.crm.contract.Contract;
import com.econz.crm.contract.ContractKind;
import com.econz.crm.contract.ProductSchedule;
import com.econz.crm.contract.agreement.AgreementText.Block;
import com.econz.crm.contract.agreement.AgreementText.Kind;

import java.util.*;

/**
 * The agreement as a readable page instead of a PDF, so the customer and Econz can comment on its parts. Built from the
 * same text and values as the PDF (see {@code ContractPdfRenderer}): numbered clauses, headings, tables, the Annexure A
 * schedules with their products, the product annexures and the signature names.
 *
 * <p>Every part has a key that stays the same when the wording around it changes, so a comment stays on its part in the
 * next version: {@code c:3.2} for clause 3.2, {@code c:3.2(a)} for its sub-clause, {@code h:payment-terms} for a heading,
 * {@code A1:google-workspace-business-starter@acme.com} for a product row of Schedule A1, and for paragraphs and other
 * tables the section they are in plus their place in it. Parts in the product annexures are prefixed with {@code x1:}.
 */
public final class AgreementView {

    private AgreementView() {}

    /** A piece of text: plain, bold, italic or a link. */
    public record Segment(String text, boolean bold, boolean italic, boolean link) {}

    /** A row of a table. {@code key} is set when the row can be commented on by itself (a product in a schedule). */
    public record Row(String key, String label, List<String> cells, boolean header, boolean total) {}

    /**
     * One part of the agreement. kind: TITLE, SUBTITLE, HEADING, SUBHEADING, CLAUSE, SUBCLAUSE, PARAGRAPH, TABLE, BOX
     * (the agreement number and date), SCHEDULE (a schedule of Annexure A) or SIGNATURES. PAGEBREAK becomes a gap.
     */
    public record Part(String key, String kind, String number, String label, List<Segment> runs, List<Row> rows,
                       boolean commentable) {}

    /** The parts of the contract's agreement, in order. */
    public static List<Part> of(Contract c, AgreementSource source, String econzName, String econzTitle) {
        Map<String, String> values = AgreementData.values(c, source.country(), econzName, econzTitle);
        Builder b = new Builder(c, values, "");
        for (Block block : AgreementText.parse(AgreementText.fill(source.body(), values))) {
            if (block.kind() == Kind.BLOCK && block.name().equals("product-annexures")) {
                int n = 0;
                for (String text : source.annexuresFor(c)) {
                    n++;
                    Builder annex = new Builder(c, values, "x" + n + ":");
                    annex.used.addAll(b.used);
                    for (Block a : AgreementText.parse(AgreementText.fill(text, values))) annex.add(a);
                    b.parts.addAll(annex.parts);
                    b.used.addAll(annex.used);
                }
            } else {
                b.add(block);
            }
        }
        return b.parts;
    }

    private static final class Builder {
        final Contract c;
        final Map<String, String> values;
        final String prefix;
        final List<Part> parts = new ArrayList<>();
        final Set<String> used = new HashSet<>();
        String section = "top";
        String sectionLabel = "the opening";
        String lastClause = null;
        int counter = 0;

        Builder(Contract c, Map<String, String> values, String prefix) {
            this.c = c;
            this.values = values;
            this.prefix = prefix;
        }

        void add(Block b) {
            switch (b.kind()) {
                case TITLE -> parts.add(text("title", "TITLE", null, "the title", b));
                case SUBTITLE -> parts.add(text("subtitle", "SUBTITLE", null, "the subtitle", b));
                case HEADING, SUBHEADING -> {
                    String slug = slug(b.plain());
                    section = (b.kind() == Kind.HEADING ? "h:" : "sh:") + slug;
                    sectionLabel = shorten(b.plain(), 70);
                    lastClause = null;
                    counter = 0;
                    parts.add(text(section, b.kind().name(), null, "Heading \"" + sectionLabel + "\"", b));
                }
                case CLAUSE -> {
                    String number = b.number().endsWith(".") ? b.number().substring(0, b.number().length() - 1) : b.number();
                    lastClause = number;
                    counter = 0;
                    parts.add(text("c:" + number, "CLAUSE", b.number(), "Clause " + number, b));
                }
                case SUBCLAUSE -> {
                    String at = lastClause == null ? section : "c:" + lastClause;
                    String label = lastClause == null ? "Point " + b.number() + " under " + sectionLabel : "Clause " + lastClause + b.number();
                    parts.add(text(at + b.number(), "SUBCLAUSE", b.number(), label, b));
                }
                case PARAGRAPH -> {
                    counter++;
                    String at = lastClause == null ? section : "c:" + lastClause;
                    String where = lastClause == null ? sectionLabel : "clause " + lastClause;
                    parts.add(text(at + ":p" + counter, "PARAGRAPH", null, "Paragraph in " + where, b));
                }
                case TABLE -> {
                    counter++;
                    String key = unique(prefix + (lastClause == null ? section : "c:" + lastClause) + ":t" + counter);
                    List<Row> rows = new ArrayList<>();
                    for (int i = 0; i < b.rows().size(); i++) {
                        rows.add(new Row(i == 0 ? null : key + ":r" + i, "Table row in " + (lastClause == null ? sectionLabel : "clause " + lastClause),
                                b.rows().get(i), i == 0, false));
                    }
                    parts.add(new Part(key, "TABLE", null, "Table in " + (lastClause == null ? sectionLabel : "clause " + lastClause), null, rows, true));
                }
                case PAGEBREAK -> { /* the page shows one long document */ }
                case BLOCK -> block(b.name());
            }
        }

        void block(String name) {
            switch (name) {
                case "title-box" -> {
                    parts.add(new Part(unique(prefix + "title"), "TITLE", null, "the title", segments("MASTER SALES AND SERVICES AGREEMENT"), null, false));
                    parts.add(new Part(unique(prefix + "subtitle"), "SUBTITLE", null, "the subtitle",
                            segments("( " + values.get("contract.productLine") + " Associated Services)"), null, false));
                    List<Row> rows = List.of(
                            new Row(null, null, List.of("Agreement No.", nz(values.get("contract.number"))), false, false),
                            new Row(null, null, List.of("Execution Date", nz(values.get("contract.executionDate"))), false, false));
                    parts.add(new Part(unique(prefix + "details"), "BOX", null, "the agreement details", null, rows, true));
                }
                case "signatures" -> {
                    List<Row> rows = List.of(
                            new Row(null, null, List.of(AgreementData.clientSignatureHeading(values), AgreementData.ECONZ_SIGNATURE_HEADING), true, false),
                            new Row(null, null, List.of("Full Name: " + nz(values.get("signatory.name")), "Full Name: " + nz(values.get("econz.signerName"))), false, false),
                            new Row(null, null, List.of("Title: " + nz(values.get("signatory.designation")), "Title: " + nz(values.get("econz.signerTitle"))), false, false));
                    parts.add(new Part(unique(prefix + "signatures"), "SIGNATURES", null, "the signatures", null, rows, false));
                }
                case "schedule-A1" -> schedule(ProductSchedule.LICENCE);
                case "schedule-A2" -> schedule(ProductSchedule.PROFESSIONAL_SERVICE);
                case "schedule-A3" -> schedule(ProductSchedule.SUPPORT);
                default -> { /* unknown blocks draw nothing, as in the PDF */ }
            }
        }

        void schedule(ProductSchedule which) {
            if (c.getKind() != ContractKind.ORDER) return;
            ScheduleRows s = ScheduleRows.of(c, which);
            if (s.rows().isEmpty()) return; // only the schedules that have products are shown
            String key = unique(prefix + which.number());
            String title = "Schedule " + which.number() + ".  " + which.title() + (which == ProductSchedule.PROFESSIONAL_SERVICE ? " (if applicable)" : "");
            List<Row> rows = new ArrayList<>();
            rows.add(new Row(null, null, List.of("SKU / Product", "Quantity", "Unit Price (" + s.currency() + ")", "Commitment Type",
                    "Payment Frequency", "Credit Terms", "Total"), true, false));
            Set<String> rowKeys = new HashSet<>();
            for (ScheduleRows.Row r : s.rows()) {
                String base = which.number() + ":" + slug(r.product()) + (r.domain() == null ? "" : "@" + r.domain().toLowerCase(Locale.ENGLISH));
                String rowKey = base;
                for (int n = 2; !rowKeys.add(rowKey); n++) rowKey = base + "~" + n;
                String product = r.product() + (r.domain() == null ? "" : "\n" + r.domain());
                rows.add(new Row(prefix + rowKey, "Schedule " + which.number() + ": " + shorten(r.product(), 80) + (r.domain() == null ? "" : " (" + r.domain() + ")"),
                        List.of(product, r.quantity(), r.unitPrice(), r.commitment(), r.payment(), r.credit(), r.total()), false, false));
            }
            rows.add(new Row(null, null, List.of("Subtotal", s.money(s.subtotal())), false, true));
            rows.add(new Row(null, null, List.of(s.taxLabel() + " @ " + s.taxPercent() + "%", s.money(s.tax())), false, true));
            rows.add(new Row(null, null, List.of("Grand Total", s.money(s.grandTotal())), false, true));
            parts.add(new Part(key, "SCHEDULE", which.number(), title, null, rows, true));
        }

        Part text(String key, String kind, String number, String label, Block b) {
            List<Segment> runs = b.runs() == null ? List.of()
                    : b.runs().stream().map(r -> new Segment(r.text(), r.bold(), r.italic(), r.link())).toList();
            boolean commentable = !kind.equals("TITLE") && !kind.equals("SUBTITLE");
            return new Part(unique(prefix + key), kind, number, (prefix.isEmpty() ? "" : "Annexure: ") + label, runs, null, commentable);
        }

        String unique(String key) {
            String k = key;
            for (int n = 2; !used.add(k); n++) k = key + "~" + n;
            return k;
        }
    }

    private static List<Segment> segments(String text) {
        return List.of(new Segment(text, false, false, false));
    }

    /** "3. PAYMENT TERMS" -> "3-payment-terms". */
    static String slug(String text) {
        String s = text == null ? "" : text.toLowerCase(Locale.ENGLISH).replaceAll("[^a-z0-9]+", "-").replaceAll("(^-+|-+$)", "");
        if (s.length() > 60) s = s.substring(0, 60).replaceAll("-+$", "");
        return s.isEmpty() ? "part" : s;
    }

    private static String shorten(String s, int max) {
        String t = s == null ? "" : s.trim();
        return t.length() <= max ? t : t.substring(0, max - 1).trim() + "…";
    }

    private static String nz(String s) { return s == null ? "" : s; }
}

package com.econz.crm.contract;

import com.econz.crm.contract.agreement.AgreementData;
import com.econz.crm.contract.agreement.AgreementSource;
import com.econz.crm.contract.agreement.AgreementText;
import com.econz.crm.contract.agreement.AgreementText.Block;
import com.econz.crm.contract.agreement.AgreementText.Run;
import com.econz.crm.contract.agreement.ScheduleRows;
import com.lowagie.text.*;
import com.lowagie.text.pdf.*;
import org.springframework.stereotype.Component;

import java.awt.Color;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.List;

/**
 * Draws a contract as a PDF from its agreement template, in the layout of Econz's Orbit agreements: the Econz name and logo
 * on every page, numbered clauses, the Annexure A schedules, signature tables and a footer with the page count. Until the
 * contract is complete a watermark shows how far it has got (DRAFT, PENDING APPROVAL, AWAITING SIGNATURE); the finished
 * document carries a certificate page. The wording itself is the template's (see {@link AgreementText}).
 */
@Component
public class ContractPdfRenderer {

    /** One side's signature block. {@code signed} false leaves the signature empty. */
    public record SignatureBlock(String heading, String name, String designation, String email, boolean signed,
                                 ContractSigner.SignatureType type, String text, byte[] png, LocalDateTime signedAt) {}

    /** One row of the signing certificate. */
    public record CertificateRow(String role, String name, String email, LocalDateTime signedAt, String ip, String userAgent,
                                 String method, String documentSha256) {}

    static final Color INK = new Color(0x1f, 0x29, 0x37);
    static final Color MUTED = new Color(0x64, 0x74, 0x8b);
    static final Color LINE = new Color(0xc9, 0xd1, 0xdb);
    static final Color BRAND = new Color(0x1f, 0x4e, 0x79);
    static final Color BRAND_SOFT = new Color(0xdc, 0xe6, 0xf2);
    static final Color LINK = new Color(0x15, 0x5c, 0xc5);
    private static final DateTimeFormatter STAMP = DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm 'IST'", Locale.ENGLISH);
    private static final java.time.ZoneId IST = java.time.ZoneId.of("Asia/Kolkata");
    private static final float BODY = 9.3f;

    /** Times are stored in UTC; people read them in Indian Standard Time. */
    static String stamp(LocalDateTime utc) {
        return utc.atZone(java.time.ZoneOffset.UTC).withZoneSameInstant(IST).format(STAMP);
    }

    /** With the built-in templates (used by tests and as the fallback when none is stored). */
    public byte[] render(Contract c, String watermark, SignatureBlock econz, SignatureBlock customer, List<CertificateRow> certificate) {
        return render(c, AgreementSource.defaults(c.getKind()), watermark, econz, customer, certificate);
    }

    public byte[] render(Contract c, AgreementSource source, String watermark, SignatureBlock econz, SignatureBlock customer,
                         List<CertificateRow> certificate) {
        try {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            Document doc = new Document(PageSize.A4, 48, 48, 78, 62);
            PdfWriter writer = PdfWriter.getInstance(doc, out);
            writer.setPageEvent(new PageDecor(watermark, logo()));
            doc.addTitle(c.getContractNumber() + " " + c.getTitle());
            doc.addAuthor("Econz IT Services Pvt. Ltd.");
            doc.open();

            // who signs for Econz, with the designation from their profile: the signer once signed, else who will sign
            boolean econzSigned = econz != null && econz.signed();
            String econzName = econzSigned ? econz.name() : source.econzSigner();
            String econzTitle = econzSigned && econz.designation() != null && !econz.designation().isBlank() ? econz.designation() : source.econzSignerTitle();
            Map<String, String> values = AgreementData.values(c, source.country(), econzName, econzTitle);
            Context ctx = new Context(c, values, source, econz, customer);
            drawAll(doc, AgreementText.parse(AgreementText.fill(source.body(), values)), ctx);

            if (certificate != null && !certificate.isEmpty()) certificate(doc, c, certificate);
            doc.close();
            return out.toByteArray();
        } catch (DocumentException e) {
            throw new IllegalStateException("Could not draw the contract document: " + e.getMessage(), e);
        }
    }

    private record Context(Contract contract, Map<String, String> values, AgreementSource source, SignatureBlock econz,
                           SignatureBlock customer) {}

    // ─── Blocks ────────────────────────────────────────────────────────────────

    /** Draws the blocks; a heading followed by a table or the signatures is kept on the same page as them. */
    private void drawAll(Document doc, List<Block> blocks, Context ctx) throws DocumentException {
        for (int i = 0; i < blocks.size(); i++) {
            Block b = blocks.get(i);
            Block next = i + 1 < blocks.size() ? blocks.get(i + 1) : null;
            boolean heading = b.kind() == AgreementText.Kind.HEADING || b.kind() == AgreementText.Kind.SUBHEADING;
            PdfPTable follower = next == null ? null
                    : next.kind() == AgreementText.Kind.TABLE ? table(next.rows())
                    : next.kind() == AgreementText.Kind.BLOCK && next.name().equals("signatures") ? signatureTable(ctx) : null;
            if (heading && follower != null) {
                doc.add(together(headingParagraph(b), follower));
                i++;
            } else {
                draw(doc, b, ctx);
            }
        }
    }

    /** A heading and what follows it in one unbreakable wrapper, so a page never ends on a lone heading. */
    private PdfPTable together(Paragraph heading, PdfPTable follower) {
        PdfPTable wrap = new PdfPTable(1);
        wrap.setWidthPercentage(100);
        wrap.setKeepTogether(true);
        wrap.setSpacingBefore(heading.getSpacingBefore());
        PdfPCell h = new PdfPCell();
        h.setBorder(Rectangle.NO_BORDER);
        h.setPadding(0);
        h.addElement(heading);
        wrap.addCell(h);
        PdfPCell body = new PdfPCell(follower);
        body.setBorder(Rectangle.NO_BORDER);
        body.setPadding(0);
        body.setPaddingTop(4);
        wrap.addCell(body);
        wrap.setSpacingAfter(follower.spacingAfter());
        return wrap;
    }

    private Paragraph headingParagraph(Block b) {
        boolean big = b.kind() == AgreementText.Kind.HEADING;
        Paragraph p = new Paragraph(new Chunk(b.plain(), font(big ? 10.5f : 10, Font.BOLD | Font.UNDERLINE, BRAND)));
        p.setSpacingBefore(big ? 4 : 10);
        p.setSpacingAfter(4);
        return p;
    }

    private void draw(Document doc, Block b, Context ctx) throws DocumentException {
        switch (b.kind()) {
            case TITLE -> {
                Paragraph p = new Paragraph(b.plain(), font(15, Font.BOLD, BRAND));
                p.setAlignment(Element.ALIGN_CENTER);
                p.setSpacingBefore(4);
                p.setSpacingAfter(2);
                doc.add(p);
            }
            case SUBTITLE -> {
                Paragraph p = new Paragraph(b.plain(), font(10, Font.BOLDITALIC, MUTED));
                p.setAlignment(Element.ALIGN_CENTER);
                p.setSpacingAfter(8);
                doc.add(p);
            }
            case HEADING -> {
                doc.add(rule(8));
                Paragraph p = new Paragraph(new Chunk(b.plain(), font(10.5f, Font.BOLD | Font.UNDERLINE, BRAND)));
                p.setSpacingBefore(2);
                p.setSpacingAfter(4);
                p.setKeepTogether(true);
                doc.add(p);
            }
            case SUBHEADING -> {
                Paragraph p = new Paragraph(new Chunk(b.plain(), font(10, Font.BOLD | Font.UNDERLINE, BRAND)));
                p.setSpacingBefore(10);
                p.setSpacingAfter(4);
                doc.add(p);
            }
            case CLAUSE -> {
                Paragraph p = new Paragraph();
                p.setLeading(BODY * 1.32f);
                p.setAlignment(Element.ALIGN_JUSTIFIED);
                float hang = b.number().length() > 4 ? 26 : 20;
                p.setIndentationLeft(hang);
                p.setFirstLineIndent(-hang);
                p.add(new Chunk(b.number() + "  ", font(BODY, Font.BOLD, INK)));
                addRuns(p, b.runs(), BODY);
                p.setSpacingAfter(3);
                doc.add(p);
            }
            case SUBCLAUSE -> {
                Paragraph p = new Paragraph();
                p.setLeading(BODY * 1.32f);
                p.setAlignment(Element.ALIGN_JUSTIFIED);
                p.setIndentationLeft(46);
                p.setFirstLineIndent(-20);
                p.add(new Chunk(b.number() + "  ", font(BODY, Font.BOLD, INK)));
                addRuns(p, b.runs(), BODY);
                p.setSpacingAfter(2);
                doc.add(p);
            }
            case PARAGRAPH -> {
                Paragraph p = new Paragraph();
                p.setLeading(BODY * 1.35f);
                p.setAlignment(Element.ALIGN_JUSTIFIED);
                addRuns(p, b.runs(), BODY);
                p.setSpacingAfter(5);
                doc.add(p);
            }
            case TABLE -> doc.add(table(b.rows()));
            case PAGEBREAK -> doc.newPage();
            case BLOCK -> block(doc, b.name(), ctx);
        }
    }

    private void block(Document doc, String name, Context ctx) throws DocumentException {
        Contract c = ctx.contract();
        switch (name) {
            case "title-box" -> titleBox(doc, ctx);
            case "signatures" -> doc.add(signatureTable(ctx));
            case "schedule-A1" -> { if (c.getKind() == ContractKind.ORDER) schedule(doc, ctx, ProductSchedule.LICENCE); }
            case "schedule-A2" -> { if (c.getKind() == ContractKind.ORDER) schedule(doc, ctx, ProductSchedule.PROFESSIONAL_SERVICE); }
            case "schedule-A3" -> { if (c.getKind() == ContractKind.ORDER) schedule(doc, ctx, ProductSchedule.SUPPORT); }
            case "product-annexures" -> {
                for (String text : ctx.source().annexuresFor(c)) {
                    for (Block b : AgreementText.parse(AgreementText.fill(text, ctx.values()))) draw(doc, b, ctx);
                }
            }
            default -> { /* an unknown block draws nothing; the template editor warns about it */ }
        }
    }

    private void titleBox(Document doc, Context ctx) throws DocumentException {
        Paragraph t = new Paragraph("MASTER SALES AND SERVICES AGREEMENT", font(17, Font.BOLD, BRAND));
        t.setAlignment(Element.ALIGN_CENTER);
        doc.add(t);
        Paragraph s = new Paragraph("( " + ctx.values().get("contract.productLine") + " Associated Services)", font(10, Font.ITALIC, MUTED));
        s.setAlignment(Element.ALIGN_CENTER);
        s.setSpacingAfter(10);
        doc.add(s);
        PdfPTable box = new PdfPTable(2);
        box.setWidthPercentage(86);
        box.setWidths(new float[] {1.25f, 1f});
        box.addCell(boxCell("Agreement No.: " + ctx.values().get("contract.number")));
        String exec = ctx.values().get("contract.executionDate");
        box.addCell(boxCell("Execution Date :   " + (exec == null ? "" : exec)));
        box.setSpacingAfter(12);
        doc.add(box);
    }

    private PdfPCell boxCell(String text) {
        PdfPCell cell = new PdfPCell(new Phrase(text, font(9.5f, Font.NORMAL, INK)));
        cell.setBackgroundColor(BRAND_SOFT);
        cell.setBorderColor(LINE);
        cell.setPadding(7);
        return cell;
    }

    private PdfPTable signatureTable(Context ctx) {
        String econzName = ctx.values().get("econz.signerName");
        PdfPTable t = new PdfPTable(2);
        t.setWidthPercentage(86);
        t.setKeepTogether(true);
        t.setSpacingBefore(8);
        t.setSpacingAfter(10);
        t.addCell(headCell(AgreementData.clientSignatureHeading(ctx.values()), Element.ALIGN_LEFT));
        t.addCell(headCell(AgreementData.ECONZ_SIGNATURE_HEADING, Element.ALIGN_LEFT));
        t.addCell(signatureCell(ctx.customer()));
        t.addCell(signatureCell(ctx.econz()));
        t.addCell(lineCell("Full Name: ", ctx.values().get("signatory.name")));
        t.addCell(lineCell("Full Name: ", econzName));
        t.addCell(lineCell("Title: ", ctx.values().get("signatory.designation")));
        t.addCell(lineCell("Title: ", ctx.values().get("econz.signerTitle")));
        t.addCell(lineCell("Date: ", signedOn(ctx.customer())));
        t.addCell(lineCell("Date: ", signedOn(ctx.econz())));
        return t;
    }

    private static String signedOn(SignatureBlock b) {
        return b != null && b.signed() && b.signedAt() != null ? stamp(b.signedAt()) : "";
    }

    private PdfPCell signatureCell(SignatureBlock b) {
        PdfPCell cell = new PdfPCell();
        cell.setBorderColor(LINE);
        cell.setPadding(6);
        cell.setMinimumHeight(52);
        Paragraph label = new Paragraph("Signature:", font(BODY, Font.NORMAL, INK));
        cell.addElement(label);
        if (b != null && b.signed()) {
            try {
                if (b.type() != ContractSigner.SignatureType.TYPED && b.png() != null) {
                    Image img = Image.getInstance(b.png());
                    img.scaleToFit(150, 40);
                    cell.addElement(img);
                } else {
                    cell.addElement(new Paragraph(nz(b.text()), FontFactory.getFont(FontFactory.TIMES_ITALIC, 18, Font.NORMAL, INK)));
                }
            } catch (Exception e) {
                cell.addElement(new Paragraph(nz(b.text()), FontFactory.getFont(FontFactory.TIMES_ITALIC, 18, Font.NORMAL, INK)));
            }
        }
        return cell;
    }

    private PdfPCell lineCell(String label, String value) {
        Phrase p = new Phrase();
        p.add(new Chunk(label, font(BODY, Font.NORMAL, MUTED)));
        p.add(new Chunk(nz(value), font(BODY, Font.NORMAL, INK)));
        PdfPCell cell = new PdfPCell(p);
        cell.setBorderColor(LINE);
        cell.setPadding(6);
        cell.setMinimumHeight(22);
        return cell;
    }

    /** Schedule A1, A2 or A3: the lines of that kind, padded to five rows as in Orbit, then subtotal, tax and grand total. */
    private void schedule(Document doc, Context ctx, ProductSchedule which) throws DocumentException {
        Contract c = ctx.contract();
        String heading = "Schedule " + which.number() + ".  " + which.title() + (which == ProductSchedule.PROFESSIONAL_SERVICE ? " (if applicable)" : "");
        Paragraph h = new Paragraph(new Chunk(heading, font(10, Font.BOLD | Font.UNDERLINE, BRAND)));
        h.setSpacingBefore(10);
        h.setSpacingAfter(5);

        String cur = c.getCurrency() == null ? "" : c.getCurrency().name();
        PdfPTable t = new PdfPTable(7);
        t.setWidthPercentage(100);
        t.setWidths(new float[] {2.3f, 1.0f, 1.2f, 1.35f, 1.25f, 1.0f, 1.35f});
        t.setHeaderRows(1);
        for (String col : new String[] {"SKU / Product", "Quantity", "Unit Price (" + cur + ")", "Commitment Type", "Payment Frequency", "Credit Terms", "Total"}) {
            PdfPCell hc = headCell(col, Element.ALIGN_LEFT);
            hc.setPhrase(new Phrase(col, font(8.2f, Font.BOLD, Color.WHITE)));
            t.addCell(hc);
        }
        ScheduleRows rows = ScheduleRows.of(c, which);
        for (ScheduleRows.Row r : rows.rows()) {
            PdfPCell product = new PdfPCell();
            product.setBorderColor(INK);
            product.setPadding(5);
            product.addElement(new Paragraph(r.product(), font(8.8f, Font.NORMAL, INK)));
            if (r.domain() != null) product.addElement(new Paragraph(r.domain(), font(8.3f, Font.NORMAL, MUTED)));
            t.addCell(product);
            t.addCell(gridCell(r.quantity()));
            t.addCell(gridCell(r.unitPrice()));
            t.addCell(gridCell(r.commitment()));
            t.addCell(gridCell(r.payment()));
            t.addCell(gridCell(r.credit()));
            t.addCell(gridCell(r.total()));
        }
        for (int i = rows.rows().size(); i < 5; i++) {
            for (int k = 0; k < 7; k++) {
                PdfPCell blank = gridCell(" ");
                blank.setMinimumHeight(24);
                t.addCell(blank);
            }
        }
        doc.add(together(h, t));

        PdfPTable totals = new PdfPTable(2);
        totals.setWidthPercentage(42);
        totals.setHorizontalAlignment(Element.ALIGN_RIGHT);
        totals.setWidths(new float[] {1.4f, 1f});
        totals.setSpacingBefore(4);
        totals.setSpacingAfter(6);
        totals.addCell(plainCell("Subtotal :", 9, Font.NORMAL, MUTED, Element.ALIGN_RIGHT));
        totals.addCell(plainCell(rows.money(rows.subtotal()), 9, Font.NORMAL, INK, Element.ALIGN_RIGHT));
        totals.addCell(plainCell(rows.taxLabel() + " @ " + rows.taxPercent() + "% :", 9, Font.NORMAL, MUTED, Element.ALIGN_RIGHT));
        totals.addCell(plainCell(rows.money(rows.tax()), 9, Font.NORMAL, INK, Element.ALIGN_RIGHT));
        totals.addCell(plainCell("Grand Total:", 9.5f, Font.BOLD, LINK, Element.ALIGN_RIGHT));
        totals.addCell(plainCell(rows.money(rows.grandTotal()), 9.5f, Font.BOLD, LINK, Element.ALIGN_RIGHT));
        doc.add(totals);
    }

    private PdfPTable table(List<List<String>> rows) throws DocumentException {
        int cols = rows.stream().mapToInt(List::size).max().orElse(1);
        PdfPTable t = new PdfPTable(cols);
        t.setWidthPercentage(100);
        if (cols == 2) t.setWidths(new float[] {0.8f, 9.2f});
        t.setHeaderRows(1);
        t.setSpacingBefore(4);
        t.setSpacingAfter(8);
        boolean first = true;
        for (List<String> row : rows) {
            for (int i = 0; i < cols; i++) {
                String text = i < row.size() ? row.get(i) : "";
                if (first) t.addCell(headCell(text, Element.ALIGN_LEFT));
                else {
                    Paragraph p = new Paragraph();
                    addRuns(p, AgreementText.runs(text), 8.8f);
                    PdfPCell cell = new PdfPCell(p);
                    cell.setBorderColor(LINE);
                    cell.setPadding(5);
                    cell.setBackgroundColor(new Color(0xf5, 0xf7, 0xfa));
                    t.addCell(cell);
                }
            }
            first = false;
        }
        return t;
    }

    private void certificate(Document doc, Contract c, List<CertificateRow> rows) throws DocumentException {
        doc.newPage();
        Paragraph title = new Paragraph("Certificate of signing", font(16, Font.BOLD, BRAND));
        doc.add(title);
        Paragraph sub = new Paragraph(c.getContractNumber() + " - " + c.getTitle(), font(10, Font.NORMAL, MUTED));
        sub.setSpacingAfter(12);
        doc.add(sub);
        for (CertificateRow r : rows) {
            PdfPTable t = new PdfPTable(2);
            t.setWidthPercentage(100);
            t.setWidths(new float[] {1, 3});
            t.addCell(plainCell("Signer", 9, Font.BOLD, INK, Element.ALIGN_LEFT));
            t.addCell(plainCell(r.role() + ": " + r.name() + " <" + r.email() + ">", 9, Font.NORMAL, INK, Element.ALIGN_LEFT));
            t.addCell(plainCell("Signed at", 9, Font.BOLD, INK, Element.ALIGN_LEFT));
            t.addCell(plainCell(r.signedAt() == null ? "-" : stamp(r.signedAt()), 9, Font.NORMAL, INK, Element.ALIGN_LEFT));
            t.addCell(plainCell("Method", 9, Font.BOLD, INK, Element.ALIGN_LEFT));
            t.addCell(plainCell(r.method(), 9, Font.NORMAL, INK, Element.ALIGN_LEFT));
            t.addCell(plainCell("IP address", 9, Font.BOLD, INK, Element.ALIGN_LEFT));
            t.addCell(plainCell(nz(r.ip()).isEmpty() ? "-" : r.ip(), 9, Font.NORMAL, INK, Element.ALIGN_LEFT));
            t.addCell(plainCell("Browser", 9, Font.BOLD, INK, Element.ALIGN_LEFT));
            t.addCell(plainCell(nz(r.userAgent()).isEmpty() ? "-" : r.userAgent(), 8, Font.NORMAL, INK, Element.ALIGN_LEFT));
            t.addCell(plainCell("Document fingerprint (SHA-256)", 9, Font.BOLD, INK, Element.ALIGN_LEFT));
            t.addCell(plainCell(nz(r.documentSha256()).isEmpty() ? "-" : r.documentSha256(), 8, Font.NORMAL, INK, Element.ALIGN_LEFT));
            t.setSpacingAfter(12);
            doc.add(t);
        }
        doc.add(new Paragraph("Each signer confirmed their email address with a one-time code before signing. The fingerprint is "
                + "the SHA-256 of the document that was shown to the signer; any change to that document changes it.", font(8, Font.ITALIC, MUTED)));
    }

    // ─── Building blocks ───────────────────────────────────────────────────────

    private void addRuns(Paragraph p, List<Run> runs, float size) {
        for (Run r : runs) {
            if (r.link()) {
                Chunk link = new Chunk(r.text(), font(size, Font.UNDERLINE, LINK));
                link.setAnchor(r.text());
                p.add(link);
            } else {
                int style = (r.bold() ? Font.BOLD : 0) | (r.italic() ? Font.ITALIC : 0);
                p.add(new Chunk(r.text(), font(size, style == 0 ? Font.NORMAL : style, INK)));
            }
        }
    }

    private PdfPCell headCell(String text, int align) {
        PdfPCell cell = new PdfPCell(new Phrase(text, font(8.8f, Font.BOLD, Color.WHITE)));
        cell.setBackgroundColor(BRAND);
        cell.setBorderColor(LINE);
        cell.setPadding(6);
        cell.setHorizontalAlignment(align);
        return cell;
    }

    private PdfPCell gridCell(String text) {
        PdfPCell cell = new PdfPCell(new Phrase(text, font(8.8f, Font.NORMAL, INK)));
        cell.setBorderColor(INK);
        cell.setPadding(5);
        return cell;
    }

    private PdfPCell plainCell(String text, float size, int style, Color color, int align) {
        PdfPCell cell = new PdfPCell(new Phrase(text, font(size, style, color)));
        cell.setBorder(Rectangle.NO_BORDER);
        cell.setPadding(2.5f);
        cell.setHorizontalAlignment(align);
        return cell;
    }

    private Paragraph rule(float before) {
        Paragraph p = new Paragraph(new Chunk(new com.lowagie.text.pdf.draw.LineSeparator(0.5f, 100, LINE, Element.ALIGN_CENTER, -2)));
        p.setSpacingBefore(before);
        return p;
    }

    static Font font(float size, int style, Color color) {
        return FontFactory.getFont(FontFactory.HELVETICA, size, style, color);
    }

    private static String nz(String s) { return s == null ? "" : s; }

    private static byte[] logoBytes;

    static synchronized byte[] logo() {
        if (logoBytes == null) {
            try (InputStream in = ContractPdfRenderer.class.getResourceAsStream("/contract-templates/econz-logo.png")) {
                logoBytes = in == null ? new byte[0] : in.readAllBytes();
            } catch (Exception e) {
                logoBytes = new byte[0];
            }
        }
        return logoBytes;
    }

    // ─── Header, footer and watermark on every page ────────────────────────────

    private static final class PageDecor extends PdfPageEventHelper {
        private final String watermark;
        private final byte[] logo;
        private PdfTemplate total;
        private BaseFont base;

        PageDecor(String watermark, byte[] logo) {
            this.watermark = watermark;
            this.logo = logo;
        }

        @Override
        public void onOpenDocument(PdfWriter writer, Document document) {
            total = writer.getDirectContent().createTemplate(30, 12);
            try {
                base = BaseFont.createFont(BaseFont.HELVETICA, BaseFont.WINANSI, false);
            } catch (Exception e) {
                base = null;
            }
        }

        @Override
        public void onEndPage(PdfWriter writer, Document document) {
            try {
                Rectangle page = document.getPageSize();
                float left = document.left();
                float right = document.right();
                PdfContentByte cb = writer.getDirectContent();
                BaseFont bold = BaseFont.createFont(BaseFont.HELVETICA_BOLD, BaseFont.WINANSI, false);

                if (watermark != null && !watermark.isBlank()) {
                    PdfContentByte under = writer.getDirectContentUnder();
                    PdfGState gs = new PdfGState();
                    gs.setFillOpacity(0.10f);
                    under.saveState();
                    under.setGState(gs);
                    under.beginText();
                    under.setFontAndSize(bold, 62);
                    under.setColorFill(BRAND);
                    under.showTextAligned(Element.ALIGN_CENTER, watermark, page.getWidth() / 2, page.getHeight() / 2, 45);
                    under.endText();
                    under.restoreState();
                }

                // header: the company name on the left, the logo on the right, a rule beneath
                float top = page.getHeight() - 34;
                cb.beginText();
                cb.setFontAndSize(bold, 8.5f);
                cb.setColorFill(BRAND);
                cb.showTextAligned(Element.ALIGN_LEFT, "ECONZ IT SERVICES PRIVATE LIMITED", left, top - 16, 0);
                cb.endText();
                if (logo != null && logo.length > 0) {
                    Image img = Image.getInstance(logo);
                    img.scaleToFit(110, 34);
                    img.setAbsolutePosition(right - img.getScaledWidth(), top - 22);
                    cb.addImage(img);
                }
                cb.setColorStroke(BRAND);
                cb.setLineWidth(0.8f);
                cb.moveTo(left, top - 26);
                cb.lineTo(right, top - 26);
                cb.stroke();

                // footer: a rule, the copyright line, "Page x of y"
                cb.setColorStroke(BRAND);
                cb.setLineWidth(0.6f);
                cb.moveTo(left, 44);
                cb.lineTo(right, 44);
                cb.stroke();
                String pageText = "Page " + writer.getPageNumber() + " of ";
                cb.beginText();
                cb.setFontAndSize(base, 8);
                cb.setColorFill(MUTED);
                cb.showTextAligned(Element.ALIGN_LEFT, "© Econz IT Services Pvt. Ltd. — All rights reserved", left, 32, 0);
                float w = base.getWidthPoint(pageText, 8);
                cb.showTextAligned(Element.ALIGN_LEFT, pageText, right - w - 14, 32, 0);
                cb.endText();
                cb.addTemplate(total, right - 14, 32);
            } catch (Exception ignored) {
                // a missing header or footer must never stop the document from being made
            }
        }

        @Override
        public void onCloseDocument(PdfWriter writer, Document document) {
            if (base == null) return;
            total.beginText();
            total.setFontAndSize(base, 8);
            total.setColorFill(MUTED);
            total.showText(String.valueOf(writer.getPageNumber() - 1));
            total.endText();
        }
    }

}

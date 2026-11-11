package com.econz.crm.contract;

import com.lowagie.text.*;
import com.lowagie.text.pdf.*;
import org.springframework.stereotype.Component;

import java.awt.Color;
import java.io.ByteArrayOutputStream;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Locale;

/**
 * Draws a contract as a PDF: the parties, the commercial details (order lines or NDA terms), the signature blocks and,
 * once everyone has signed, a certificate page. Until then a watermark across every page shows how far the contract
 * has got (DRAFT, PENDING APPROVAL, AWAITING SIGNATURE).
 *
 * This is the built-in layout. The legal terms are not part of it: they come from the agreement template, and the
 * document says so where the terms belong. Amounts are written with currency codes because the standard PDF fonts have
 * no rupee or dirham sign.
 */
@Component
public class ContractPdfRenderer {

    /** One side's signature block. {@code signed} false draws an empty line. */
    public record SignatureBlock(String heading, String name, String designation, String email, boolean signed,
                                 ContractSigner.SignatureType type, String text, byte[] png, LocalDateTime signedAt) {}

    /** One row of the signing certificate. */
    public record CertificateRow(String role, String name, String email, LocalDateTime signedAt, String ip, String userAgent,
                                 String method, String documentSha256) {}

    private static final Color INK = new Color(0x0a, 0x23, 0x42);
    private static final Color MUTED = new Color(0x64, 0x74, 0x8b);
    private static final Color LINE = new Color(0xe4, 0xe7, 0xeb);
    private static final Color BRAND = new Color(0x10, 0x4b, 0x7f);
    private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("dd/MM/yyyy", Locale.ENGLISH);
    private static final DateTimeFormatter STAMP = DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm 'IST'", Locale.ENGLISH);
    private static final java.time.ZoneId IST = java.time.ZoneId.of("Asia/Kolkata");

    /** Times are stored in UTC; people read them in Indian Standard Time. */
    static String stamp(java.time.LocalDateTime utc) {
        return utc.atZone(java.time.ZoneOffset.UTC).withZoneSameInstant(IST).format(STAMP);
    }

    public byte[] render(Contract c, String watermark, SignatureBlock econz, SignatureBlock customer, List<CertificateRow> certificate) {
        try {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            Document doc = new Document(PageSize.A4, 50, 50, 56, 56);
            PdfWriter writer = PdfWriter.getInstance(doc, out);
            writer.setPageEvent(new PageDecor(c.getContractNumber(), watermark));
            doc.addTitle(c.getContractNumber() + " " + c.getTitle());
            doc.addAuthor("Econz");
            doc.open();

            header(doc, c);
            parties(doc, c);
            if (c.getKind() == ContractKind.ORDER) order(doc, c); else nda(doc, c);
            terms(doc);
            signatures(doc, econz, customer);
            if (certificate != null && !certificate.isEmpty()) certificate(doc, c, certificate);

            doc.close();
            return out.toByteArray();
        } catch (DocumentException e) {
            throw new IllegalStateException("Could not draw the contract document: " + e.getMessage(), e);
        }
    }

    // ─── Sections ──────────────────────────────────────────────────────────────

    private void header(Document doc, Contract c) throws DocumentException {
        Paragraph brand = new Paragraph("ECONZ", font(11, Font.BOLD, BRAND));
        brand.setSpacingAfter(2);
        doc.add(brand);
        Paragraph title = new Paragraph(c.getKind() == ContractKind.ORDER ? "Order Form" : "Non-Disclosure Agreement", font(22, Font.BOLD, INK));
        doc.add(title);
        Paragraph meta = new Paragraph("No. " + c.getContractNumber() + "   |   " + c.getTitle(), font(10, Font.NORMAL, MUTED));
        meta.setSpacingAfter(14);
        doc.add(meta);
    }

    private void parties(Document doc, Contract c) throws DocumentException {
        PdfPTable t = table(2, 1, 1);
        t.addCell(box("Supplier", new String[] {"Econz", regionName(c.getRegion())}));
        String[] cust = {
                c.getCustomerName() + (c.getCustomerShortName() == null || c.getCustomerShortName().isBlank() ? "" : " (" + c.getCustomerShortName() + ")"),
                nz(c.getCustomerAddress()),
                c.getCustomerTaxId() == null ? "" : (c.getCustomerTaxType() == null ? "Tax ID" : c.getCustomerTaxType()) + ": " + c.getCustomerTaxId(),
                nz(c.getCustomerIndustry())
        };
        t.addCell(box("Customer", cust));
        doc.add(t);
        doc.add(spacer(10));
    }

    private void order(Document doc, Contract c) throws DocumentException {
        PdfPTable facts = table(4, 1, 1, 1, 1);
        facts.addCell(fact("Region", regionName(c.getRegion())));
        facts.addCell(fact("Currency", c.getCurrency().name()));
        facts.addCell(fact("Term", range(c)));
        facts.addCell(fact("Bill to", c.getBillTo() == null ? "-" : c.getBillTo().label()));
        doc.add(facts);
        doc.add(spacer(10));

        PdfPTable lines = table(6, 3.1f, 2.1f, 1.4f, 0.8f, 2.3f, 1.7f);
        for (String h : new String[] {"Product", "Domain", "Plan", "Qty", "Period", "Amount"}) lines.addCell(head(h));
        for (ContractLineItem l : c.getLineItems()) {
            String terms = "Payment: " + l.getPaymentPlan().label() + "  |  Credit: " + (l.getCreditDays() == 0 ? "none" : l.getCreditDays() + " days");
            lines.addCell(cell(l.getProductName() + (l.getSkuCode() == null ? "" : "\n" + l.getSkuCode()) + "\n" + terms, 9, Font.NORMAL, Element.ALIGN_LEFT));
            lines.addCell(cell(l.getDomain() == null ? "-" : l.getDomain().getDomain(), 9, Font.NORMAL, Element.ALIGN_LEFT));
            lines.addCell(cell(l.getSubscriptionPlan().label(), 9, Font.NORMAL, Element.ALIGN_LEFT));
            lines.addCell(cell(plain(l.getQuantity()), 9, Font.NORMAL, Element.ALIGN_RIGHT));
            lines.addCell(cell(period(l), 9, Font.NORMAL, Element.ALIGN_RIGHT));
            lines.addCell(cell(money(l.getLineTotal()), 9, Font.BOLD, Element.ALIGN_RIGHT));
        }
        doc.add(lines);

        BigDecimal total = c.getTotalValue() == null ? BigDecimal.ZERO : c.getTotalValue();
        PdfPTable totals = table(2, 3, 1.6f);
        totals.setWidthPercentage(55);
        totals.setHorizontalAlignment(Element.ALIGN_RIGHT);
        totals.addCell(plainCell("Contract value (excluding tax)", 9, Font.NORMAL, Element.ALIGN_LEFT));
        totals.addCell(plainCell(c.getCurrency() + " " + money(total), 9, Font.BOLD, Element.ALIGN_RIGHT));
        if (c.getVatPercent() != null && c.getVatPercent().signum() > 0) {
            BigDecimal vat = total.multiply(c.getVatPercent()).divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP);
            totals.addCell(plainCell("VAT / GST at " + plain(c.getVatPercent()) + "%", 9, Font.NORMAL, Element.ALIGN_LEFT));
            totals.addCell(plainCell(c.getCurrency() + " " + money(vat), 9, Font.NORMAL, Element.ALIGN_RIGHT));
            totals.addCell(plainCell("Total including tax", 9, Font.BOLD, Element.ALIGN_LEFT));
            totals.addCell(plainCell(c.getCurrency() + " " + money(total.add(vat)), 9, Font.BOLD, Element.ALIGN_RIGHT));
        }
        doc.add(spacer(6));
        doc.add(totals);
        doc.add(spacer(10));
    }

    /** "01/04/2026 - 31/03/2027", or just the start date for a one-time purchase. */
    private static String period(ContractLineItem l) {
        if (l.getStartDate() == null) return "-";
        if (l.getEndDate() == null) return l.getStartDate().format(DATE);
        return l.getStartDate().format(DATE) + " - " + l.getEndDate().format(DATE);
    }

    private void nda(Document doc, Contract c) throws DocumentException {
        PdfPTable facts = table(2, 1, 1);
        facts.addCell(fact("Type", Boolean.TRUE.equals(c.getNdaMutual()) ? "Mutual (both parties disclose)" : "One-way"));
        facts.addCell(fact("Confidentiality period", c.getNdaConfidentialityYears() == null ? "-" : c.getNdaConfidentialityYears() + " years"));
        facts.addCell(fact("Effective from", c.getStartDate() == null ? "-" : c.getStartDate().format(DATE)));
        facts.addCell(fact("Governing law", nz(c.getNdaGoverningLaw()).isEmpty() ? "-" : c.getNdaGoverningLaw()));
        doc.add(facts);
        if (c.getNdaPurpose() != null && !c.getNdaPurpose().isBlank()) {
            doc.add(spacer(6));
            doc.add(new Paragraph("Purpose", font(9, Font.BOLD, MUTED)));
            doc.add(new Paragraph(c.getNdaPurpose(), font(10, Font.NORMAL, INK)));
        }
        doc.add(spacer(10));
    }

    private void terms(Document doc) throws DocumentException {
        doc.add(new Paragraph("Terms and conditions", font(11, Font.BOLD, INK)));
        Paragraph p = new Paragraph("The standard terms of this agreement are inserted here from the agreement template. "
                + "Until a template is configured this document shows the commercial details only.", font(9, Font.ITALIC, MUTED));
        p.setSpacingAfter(16);
        doc.add(p);
    }

    private void signatures(Document doc, SignatureBlock econz, SignatureBlock customer) throws DocumentException {
        PdfPTable t = table(2, 1, 1);
        t.setKeepTogether(true);
        t.addCell(signature(econz));
        t.addCell(signature(customer));
        doc.add(t);
    }

    private void certificate(Document doc, Contract c, List<CertificateRow> rows) throws DocumentException {
        doc.newPage();
        doc.add(new Paragraph("Certificate of signing", font(18, Font.BOLD, INK)));
        Paragraph sub = new Paragraph(c.getContractNumber() + " - " + c.getTitle(), font(10, Font.NORMAL, MUTED));
        sub.setSpacingAfter(12);
        doc.add(sub);
        for (CertificateRow r : rows) {
            PdfPTable t = table(2, 1, 3);
            t.addCell(plainCell("Signer", 9, Font.BOLD, Element.ALIGN_LEFT));
            t.addCell(plainCell(r.role() + ": " + r.name() + " <" + r.email() + ">", 9, Font.NORMAL, Element.ALIGN_LEFT));
            t.addCell(plainCell("Signed at", 9, Font.BOLD, Element.ALIGN_LEFT));
            t.addCell(plainCell(r.signedAt() == null ? "-" : stamp(r.signedAt()), 9, Font.NORMAL, Element.ALIGN_LEFT));
            t.addCell(plainCell("Method", 9, Font.BOLD, Element.ALIGN_LEFT));
            t.addCell(plainCell(r.method(), 9, Font.NORMAL, Element.ALIGN_LEFT));
            t.addCell(plainCell("IP address", 9, Font.BOLD, Element.ALIGN_LEFT));
            t.addCell(plainCell(nz(r.ip()).isEmpty() ? "-" : r.ip(), 9, Font.NORMAL, Element.ALIGN_LEFT));
            t.addCell(plainCell("Browser", 9, Font.BOLD, Element.ALIGN_LEFT));
            t.addCell(plainCell(nz(r.userAgent()).isEmpty() ? "-" : r.userAgent(), 8, Font.NORMAL, Element.ALIGN_LEFT));
            t.addCell(plainCell("Document fingerprint (SHA-256)", 9, Font.BOLD, Element.ALIGN_LEFT));
            t.addCell(plainCell(nz(r.documentSha256()).isEmpty() ? "-" : r.documentSha256(), 8, Font.NORMAL, Element.ALIGN_LEFT));
            t.setSpacingAfter(12);
            doc.add(t);
        }
        Paragraph note = new Paragraph("Each signer confirmed their email address with a one-time code before signing. The fingerprint is "
                + "the SHA-256 of the document that was shown to the signer; any change to that document changes it.", font(8, Font.ITALIC, MUTED));
        doc.add(note);
    }

    // ─── Building blocks ───────────────────────────────────────────────────────

    private PdfPCell signature(SignatureBlock b) {
        PdfPCell cell = new PdfPCell();
        cell.setBorderColor(LINE);
        cell.setPadding(10);
        cell.setMinimumHeight(110);
        cell.addElement(new Paragraph(b.heading(), font(9, Font.BOLD, MUTED)));
        Paragraph space = new Paragraph(" ", font(6, Font.NORMAL, INK));
        cell.addElement(space);
        if (b.signed()) {
            try {
                if (b.type() == ContractSigner.SignatureType.DRAWN && b.png() != null) {
                    Image img = Image.getInstance(b.png());
                    img.scaleToFit(170, 56);
                    cell.addElement(img);
                } else {
                    cell.addElement(new Paragraph(nz(b.text()), FontFactory.getFont(FontFactory.TIMES_ITALIC, 20, Font.NORMAL, INK)));
                }
            } catch (Exception e) {
                cell.addElement(new Paragraph(nz(b.text()), FontFactory.getFont(FontFactory.TIMES_ITALIC, 20, Font.NORMAL, INK)));
            }
        } else {
            cell.addElement(new Paragraph("Signature pending", font(9, Font.ITALIC, MUTED)));
            cell.addElement(spacer(14));
        }
        cell.addElement(new Paragraph(b.name(), font(10, Font.BOLD, INK)));
        if (b.designation() != null && !b.designation().isBlank()) cell.addElement(new Paragraph(b.designation(), font(9, Font.NORMAL, MUTED)));
        if (b.signed() && b.signedAt() != null) cell.addElement(new Paragraph("Signed " + stamp(b.signedAt()), font(8, Font.NORMAL, MUTED)));
        return cell;
    }

    private PdfPCell box(String heading, String[] lines) {
        PdfPCell cell = new PdfPCell();
        cell.setBorderColor(LINE);
        cell.setPadding(10);
        cell.addElement(new Paragraph(heading.toUpperCase(Locale.ROOT), font(8, Font.BOLD, MUTED)));
        boolean first = true;
        for (String l : lines) {
            if (l == null || l.isBlank()) continue;
            cell.addElement(new Paragraph(l, font(first ? 11 : 9, first ? Font.BOLD : Font.NORMAL, INK)));
            first = false;
        }
        return cell;
    }

    private PdfPCell fact(String label, String value) {
        PdfPCell cell = new PdfPCell();
        cell.setBorder(Rectangle.BOTTOM);
        cell.setBorderColor(LINE);
        cell.setPaddingTop(4);
        cell.setPaddingBottom(6);
        cell.addElement(new Paragraph(label, font(8, Font.NORMAL, MUTED)));
        cell.addElement(new Paragraph(value, font(10, Font.BOLD, INK)));
        return cell;
    }

    private PdfPCell head(String text) {
        PdfPCell cell = new PdfPCell(new Phrase(text, font(8, Font.BOLD, MUTED)));
        cell.setBorder(Rectangle.BOTTOM);
        cell.setBorderColor(INK);
        cell.setPadding(5);
        cell.setHorizontalAlignment(text.equals("Product") ? Element.ALIGN_LEFT : Element.ALIGN_RIGHT);
        return cell;
    }

    private PdfPCell cell(String text, float size, int style, int align) {
        PdfPCell cell = new PdfPCell(new Phrase(text, font(size, style, INK)));
        cell.setBorder(Rectangle.BOTTOM);
        cell.setBorderColor(LINE);
        cell.setPadding(5);
        cell.setHorizontalAlignment(align);
        return cell;
    }

    private PdfPCell plainCell(String text, float size, int style, int align) {
        PdfPCell cell = new PdfPCell(new Phrase(text, font(size, style, INK)));
        cell.setBorder(Rectangle.NO_BORDER);
        cell.setPadding(3);
        cell.setHorizontalAlignment(align);
        return cell;
    }

    private PdfPTable table(int cols, float... widths) throws DocumentException {
        PdfPTable t = new PdfPTable(cols);
        t.setWidthPercentage(100);
        t.setWidths(widths);
        return t;
    }

    private Paragraph spacer(float h) {
        Paragraph p = new Paragraph(" ", font(1, Font.NORMAL, INK));
        p.setLeading(h);
        return p;
    }

    private static Font font(float size, int style, Color color) {
        return FontFactory.getFont(FontFactory.HELVETICA, size, style, color);
    }

    private static String nz(String s) { return s == null ? "" : s; }

    private static String plain(BigDecimal v) { return v.stripTrailingZeros().toPlainString(); }

    private static String money(BigDecimal v) { return v == null ? "-" : String.format(Locale.ENGLISH, "%,.2f", v); }

    private static String range(Contract c) {
        String a = c.getStartDate() == null ? "-" : c.getStartDate().format(DATE);
        String b = c.getEndDate() == null ? "-" : c.getEndDate().format(DATE);
        return a + " to " + b;
    }

    private static String regionName(ContractRegion r) {
        return switch (r) {
            case IND -> "India";
            case US -> "United States";
            case UAE -> "United Arab Emirates";
            case UK -> "United Kingdom";
        };
    }

    // ─── Watermark and footer on every page ────────────────────────────────────

    private static final class PageDecor extends PdfPageEventHelper {
        private final String number;
        private final String watermark;

        PageDecor(String number, String watermark) {
            this.number = number;
            this.watermark = watermark;
        }

        @Override
        public void onEndPage(PdfWriter writer, Document document) {
            try {
                if (watermark != null && !watermark.isBlank()) {
                    PdfContentByte under = writer.getDirectContentUnder();
                    PdfGState gs = new PdfGState();
                    gs.setFillOpacity(0.10f);
                    under.saveState();
                    under.setGState(gs);
                    under.beginText();
                    under.setFontAndSize(BaseFont.createFont(BaseFont.HELVETICA_BOLD, BaseFont.WINANSI, false), 62);
                    under.setColorFill(new Color(0x10, 0x4b, 0x7f));
                    Rectangle r = document.getPageSize();
                    under.showTextAligned(Element.ALIGN_CENTER, watermark, r.getWidth() / 2, r.getHeight() / 2, 45);
                    under.endText();
                    under.restoreState();
                }
                PdfContentByte cb = writer.getDirectContent();
                cb.beginText();
                cb.setFontAndSize(BaseFont.createFont(BaseFont.HELVETICA, BaseFont.WINANSI, false), 8);
                cb.setColorFill(MUTED);
                cb.showTextAligned(Element.ALIGN_LEFT, number, 50, 30, 0);
                cb.showTextAligned(Element.ALIGN_RIGHT, "Page " + writer.getPageNumber(), document.getPageSize().getWidth() - 50, 30, 0);
                cb.endText();
            } catch (Exception ignored) {
                // a missing footer must never stop the document from being made
            }
        }
    }
}

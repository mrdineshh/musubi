package com.econz.crm.contract.agreement;

import com.econz.crm.contract.*;
import com.econz.crm.contract.agreement.AgreementText.Block;
import com.econz.crm.contract.agreement.AgreementText.Run;
import org.apache.poi.util.Units;
import org.apache.poi.wp.usermodel.HeaderFooterType;
import org.apache.poi.xwpf.usermodel.*;
import org.openxmlformats.schemas.wordprocessingml.x2006.main.*;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.math.BigInteger;
import java.util.Arrays;
import java.util.List;
import java.util.Map;

/**
 * The agreement as an editable Word document: the same template, values and schedules as the PDF, in the same layout, so
 * it can be negotiated or sent to a customer who wants Word. It has no watermark and no signatures: what is signed is the PDF.
 */
public final class AgreementDocx {

    private static final String BRAND = "1F4E79";
    private static final String INK = "1F2937";
    private static final String MUTED = "64748B";
    private static final String LINK = "155CC5";
    private static final String FONT = "Arial";
    // the box lines and fills of the PDF
    static final String LINE = "C9D1DB";
    static final String GRID = INK;
    private static final String SOFT = "DCE6F2";
    private static final String PALE = "F5F7FA";
    /** Border thickness in eighths of a point. Without one, some programs (Google Docs) draw no line at all. */
    static final int BORDER = 6;

    // A4 in twentieths of a point, and the page's side margins
    private static final int PAGE_WIDTH = 11906;
    private static final int SIDE_MARGIN = 950;
    static final int TEXT_WIDTH = PAGE_WIDTH - 2 * SIDE_MARGIN;
    /** The space between a table's edge and the text in its cells. */
    static final int CELL_PADDING = 108;
    private static final int CELL_PADDING_Y = 90;
    /** The title and signature boxes are narrower than the text and centred, as in the PDF. */
    static final int BOX_SHARE = 86;

    private AgreementDocx() {}

    public static byte[] render(Contract c, AgreementSource source) {
        try (XWPFDocument doc = new XWPFDocument(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            page(doc);
            header(doc);
            footer(doc);
            Map<String, String> values = AgreementData.values(c, source.country(), source.econzSigner(), source.econzSignerTitle());
            draw(doc, AgreementText.parse(AgreementText.fill(source.body(), values)), c, values, source);
            doc.write(out);
            return out.toByteArray();
        } catch (Exception e) {
            throw new IllegalStateException("Could not make the Word document: " + e.getMessage(), e);
        }
    }

    private static void draw(XWPFDocument doc, List<Block> blocks, Contract c, Map<String, String> values, AgreementSource source) throws Exception {
        for (Block b : blocks) {
            switch (b.kind()) {
                case TITLE -> styled(doc.createParagraph(), ParagraphAlignment.CENTER, b.plain(), 15, true, false, false, BRAND, 80, 40);
                case SUBTITLE -> styled(doc.createParagraph(), ParagraphAlignment.CENTER, b.plain(), 10, true, true, false, MUTED, 0, 160);
                case HEADING -> styled(doc.createParagraph(), ParagraphAlignment.LEFT, b.plain(), 10.5, true, false, true, BRAND, 240, 80);
                case SUBHEADING -> styled(doc.createParagraph(), ParagraphAlignment.LEFT, b.plain(), 10, true, false, true, BRAND, 200, 80);
                case CLAUSE -> clause(doc, b, b.number().length() > 4 ? 520 : 420, 0);
                case SUBCLAUSE -> clause(doc, b, 400, 520);
                case PARAGRAPH -> {
                    XWPFParagraph p = doc.createParagraph();
                    p.setAlignment(ParagraphAlignment.BOTH);
                    p.setSpacingAfter(100);
                    runs(p, b.runs(), 9.5);
                }
                case TABLE -> table(doc, b.rows());
                case PAGEBREAK -> doc.createParagraph().createRun().addBreak(BreakType.PAGE);
                case BLOCK -> block(doc, b.name(), c, values, source);
            }
        }
    }

    private static void block(XWPFDocument doc, String name, Contract c, Map<String, String> values, AgreementSource source) throws Exception {
        switch (name) {
            case "title-box" -> {
                styled(doc.createParagraph(), ParagraphAlignment.CENTER, "MASTER SALES AND SERVICES AGREEMENT", 17, true, false, false, BRAND, 0, 20);
                styled(doc.createParagraph(), ParagraphAlignment.CENTER, "( " + values.get("contract.productLine") + " Associated Services)", 10, false, true, false, MUTED, 0, 160);
                XWPFTable t = doc.createTable(1, 2);
                box(t, BOX_SHARE, TableRowAlign.CENTER, LINE, 1.25, 1);
                cell(t.getRow(0).getCell(0), "Agreement No.: " + values.get("contract.number"), false, SOFT, INK, 9.5);
                cell(t.getRow(0).getCell(1), "Execution Date : " + values.get("contract.executionDate"), false, SOFT, INK, 9.5);
                doc.createParagraph();
            }
            case "signatures" -> signatures(doc, values);
            case "schedule-A1" -> { if (c.getKind() == ContractKind.ORDER) schedule(doc, c, ProductSchedule.LICENCE); }
            case "schedule-A2" -> { if (c.getKind() == ContractKind.ORDER) schedule(doc, c, ProductSchedule.PROFESSIONAL_SERVICE); }
            case "schedule-A3" -> { if (c.getKind() == ContractKind.ORDER) schedule(doc, c, ProductSchedule.SUPPORT); }
            case "product-annexures" -> {
                for (String text : source.annexuresFor(c)) draw(doc, AgreementText.parse(AgreementText.fill(text, values)), c, values, source);
            }
            default -> { }
        }
    }

    /** Both parties' signing boxes, as in the PDF, kept on one page. */
    private static void signatures(XWPFDocument doc, Map<String, String> values) {
        XWPFTable t = doc.createTable(5, 2);
        box(t, BOX_SHARE, TableRowAlign.CENTER, LINE, 1, 1);
        cell(t.getRow(0).getCell(0), AgreementData.clientSignatureHeading(values), true, BRAND, "FFFFFF");
        cell(t.getRow(0).getCell(1), AgreementData.ECONZ_SIGNATURE_HEADING, true, BRAND, "FFFFFF");
        cell(t.getRow(1).getCell(0), "Signature:", false, null, INK);
        cell(t.getRow(1).getCell(1), "Signature:", false, null, INK);
        labelled(t.getRow(2).getCell(0), "Full Name: ", values.get("signatory.name"));
        labelled(t.getRow(2).getCell(1), "Full Name: ", values.get("econz.signerName"));
        labelled(t.getRow(3).getCell(0), "Title: ", values.get("signatory.designation"));
        labelled(t.getRow(3).getCell(1), "Title: ", values.get("econz.signerTitle"));
        labelled(t.getRow(4).getCell(0), "Date: ", "");
        labelled(t.getRow(4).getCell(1), "Date: ", "");
        for (int r = 0; r < 5; r++) {
            XWPFTableRow row = t.getRow(r);
            if (r > 0) height(row, r == 1 ? 52 : 22);
            row.setCantSplitRow(true);
            if (r < 4) row.getTableCells().forEach(cell -> cell.getParagraphs().forEach(p -> p.setKeepNext(true)));
        }
        doc.createParagraph();
    }

    private static void schedule(XWPFDocument doc, Contract c, ProductSchedule which) {
        ScheduleRows rows = ScheduleRows.of(c, which);
        if (rows.rows().isEmpty()) return; // only the schedules that have products are printed
        String heading = "Schedule " + which.number() + ".  " + which.title() + (which == ProductSchedule.PROFESSIONAL_SERVICE ? " (if applicable)" : "");
        styled(doc.createParagraph(), ParagraphAlignment.LEFT, heading, 10, true, false, true, BRAND, 200, 80);
        XWPFTable t = doc.createTable(rows.rows().size() + 1, 7);
        box(t, 100, null, GRID, 2.3, 1.0, 1.2, 1.35, 1.25, 1.0, 1.35);   // the same proportions as the PDF
        t.getRow(0).setRepeatHeader(true);
        String cur = c.getCurrency() == null ? "" : c.getCurrency().name();
        String[] head = {"SKU / Product", "Quantity", "Unit Price (" + cur + ")", "Commitment Type", "Payment Frequency", "Credit Terms", "Total"};
        for (int i = 0; i < 7; i++) cell(t.getRow(0).getCell(i), head[i], true, BRAND, "FFFFFF");
        for (int r = 0; r < rows.rows().size(); r++) {
            ScheduleRows.Row row = rows.rows().get(r);
            String[] v = {row.product(), row.quantity(), row.unitPrice(), row.commitment(), row.payment(), row.credit(), row.total()};
            for (int i = 0; i < 7; i++) cell(t.getRow(r + 1).getCell(i), v[i], false, null, INK);
            if (row.domain() != null) {
                XWPFRun domain = t.getRow(r + 1).getCell(0).getParagraphs().get(0).createRun();
                domain.addBreak();
                write(domain, row.domain(), false, MUTED, 8.3);
            }
            t.getRow(r + 1).setCantSplitRow(true);
        }
        // subtotal, tax and grand total, in a small table with no lines at the right
        XWPFTable totals = doc.createTable(3, 2);
        box(totals, 42, TableRowAlign.RIGHT, null, 1.4, 1);
        total(totals.getRow(0), "Subtotal :", rows.money(rows.subtotal()), false);
        total(totals.getRow(1), rows.taxLabel() + " @ " + rows.taxPercent() + "% :", rows.money(rows.tax()), false);
        total(totals.getRow(2), "Grand Total:", rows.money(rows.grandTotal()), true);
    }

    private static void total(XWPFTableRow row, String label, String amount, boolean grand) {
        cell(row.getCell(0), label, grand, null, grand ? LINK : MUTED, 9);
        cell(row.getCell(1), amount, grand, null, grand ? LINK : INK, 9);
        row.getTableCells().forEach(c -> c.getParagraphs().get(0).setAlignment(ParagraphAlignment.RIGHT));
    }

    private static void table(XWPFDocument doc, List<List<String>> rows) {
        int cols = rows.stream().mapToInt(List::size).max().orElse(1);
        XWPFTable t = doc.createTable(rows.size(), cols);
        double[] shares = new double[cols];
        Arrays.fill(shares, 1);
        if (cols == 2) { shares[0] = 0.8; shares[1] = 9.2; }   // a number or letter beside its text, as in the PDF
        box(t, 100, null, LINE, shares);
        t.getRow(0).setRepeatHeader(true);
        for (int r = 0; r < rows.size(); r++) {
            for (int i = 0; i < cols; i++) {
                String text = i < rows.get(r).size() ? rows.get(r).get(i) : "";
                if (r == 0) cell(t.getRow(r).getCell(i), text, true, BRAND, "FFFFFF");
                else cell(t.getRow(r).getCell(i), text, false, PALE, INK);
            }
        }
        doc.createParagraph();
    }

    // ─── Pieces ────────────────────────────────────────────────────────────────

    private static void clause(XWPFDocument doc, Block b, int hang, int left) {
        XWPFParagraph p = doc.createParagraph();
        p.setAlignment(ParagraphAlignment.BOTH);
        p.setIndentationLeft(left + hang);
        p.setIndentationHanging(hang);
        p.setSpacingAfter(60);
        XWPFRun num = p.createRun();
        num.setText(b.number());
        num.setBold(true);
        num.setFontFamily(FONT);
        num.setFontSize(9.5);
        num.setColor(INK);
        num.addTab();
        runs(p, b.runs(), 9.5);
    }

    private static void runs(XWPFParagraph p, List<Run> runs, double size) {
        for (Run r : runs) {
            XWPFRun run;
            if (r.link()) {
                run = p.createHyperlinkRun(r.text());
                run.setUnderline(UnderlinePatterns.SINGLE);
                run.setColor(LINK);
            } else {
                run = p.createRun();
                run.setColor(INK);
            }
            run.setText(r.text());
            run.setBold(r.bold());
            run.setItalic(r.italic());
            run.setFontFamily(FONT);
            run.setFontSize(size);
        }
    }

    private static void styled(XWPFParagraph p, ParagraphAlignment align, String text, double size, boolean bold, boolean italic,
                               boolean underline, String color, int before, int after) {
        p.setAlignment(align);
        p.setSpacingBefore(before);
        p.setSpacingAfter(after);
        if (underline) p.setKeepNext(true);   // a heading never ends a page on its own
        XWPFRun r = p.createRun();
        r.setText(text);
        r.setFontFamily(FONT);
        r.setFontSize(size);
        r.setBold(bold);
        r.setItalic(italic);
        if (underline) r.setUnderline(UnderlinePatterns.SINGLE);
        r.setColor(color);
    }

    private static void cell(XWPFTableCell cell, String text, boolean bold, String fill, String color) {
        cell(cell, text, bold, fill, color, 8.8);
    }

    private static void cell(XWPFTableCell cell, String text, boolean bold, String fill, String color, double size) {
        if (fill != null) cell.setColor(fill);
        XWPFParagraph p = cell.getParagraphs().get(0);
        p.setSpacingAfter(0);
        String[] lines = text.split("\n", -1);
        for (int i = 0; i < lines.length; i++) {
            XWPFRun r = p.createRun();
            write(r, lines[i], bold, color, size);
            if (i < lines.length - 1) r.addBreak();
        }
    }

    /** "Title: Director": the label muted, the value in ink. */
    private static void labelled(XWPFTableCell cell, String label, String value) {
        XWPFParagraph p = cell.getParagraphs().get(0);
        p.setSpacingAfter(0);
        write(p.createRun(), label, false, MUTED, 9.5);
        write(p.createRun(), value == null ? "" : value, false, INK, 9.5);
    }

    private static void write(XWPFRun r, String text, boolean bold, String color, double size) {
        r.setText(text);
        r.setBold(bold);
        r.setFontFamily(FONT);
        r.setFontSize(size);
        r.setColor(color);
    }

    private static void height(XWPFTableRow row, int points) {
        row.setHeight(points * 20);
        row.setHeightRule(TableRowHeightRule.AT_LEAST);
    }

    /**
     * Sizes and draws a table as the PDF does. A full-width table is indented by one cell padding so that its edges sit
     * on the page margins (Word and Google Docs place a table by where its first cell's text begins); a narrower one is
     * centred or set at the right.
     *
     * @param percent how much of the text width the table takes
     * @param align   where a narrower table sits; null for a full-width one
     * @param colour  the colour of its lines; null for none
     * @param shares  the proportions of the columns
     */
    private static void box(XWPFTable t, int percent, TableRowAlign align, String colour, double... shares) {
        int width = (int) Math.round(TEXT_WIDTH * percent / 100.0);
        t.setCellMargins(CELL_PADDING_Y, CELL_PADDING, CELL_PADDING_Y, CELL_PADDING);
        t.setWidth(String.valueOf(width));
        if (align == null) {
            CTTblPr properties = t.getCTTbl().getTblPr();
            CTTblWidth indent = properties.isSetTblInd() ? properties.getTblInd() : properties.addNewTblInd();
            indent.setType(STTblWidth.DXA);
            indent.setW(BigInteger.valueOf(CELL_PADDING));
        } else {
            t.setTableAlignment(align);
        }

        XWPFTable.XWPFBorderType line = colour == null ? XWPFTable.XWPFBorderType.NONE : XWPFTable.XWPFBorderType.SINGLE;
        int size = colour == null ? 0 : BORDER;
        String ink = colour == null ? "auto" : colour;
        t.setTopBorder(line, size, 0, ink);
        t.setLeftBorder(line, size, 0, ink);
        t.setBottomBorder(line, size, 0, ink);
        t.setRightBorder(line, size, 0, ink);
        t.setInsideHBorder(line, size, 0, ink);
        t.setInsideVBorder(line, size, 0, ink);

        double total = Arrays.stream(shares).sum();
        int[] widths = new int[shares.length];
        int used = 0;
        for (int i = 0; i < shares.length; i++) {
            widths[i] = i == shares.length - 1 ? width - used : (int) Math.round(width * shares[i] / total);
            used += widths[i];
        }
        CTTblGrid grid = t.getCTTbl().getTblGrid() != null ? t.getCTTbl().getTblGrid() : t.getCTTbl().addNewTblGrid();
        while (grid.sizeOfGridColArray() > 0) grid.removeGridCol(0);
        for (int w : widths) grid.addNewGridCol().setW(BigInteger.valueOf(w));
        for (XWPFTableRow row : t.getRows()) {
            for (int i = 0; i < widths.length && i < row.getTableCells().size(); i++) {
                row.getCell(i).setWidthType(TableWidthType.DXA);
                row.getCell(i).setWidth(String.valueOf(widths[i]));
            }
        }
    }

    private static void page(XWPFDocument doc) {
        CTSectPr sect = doc.getDocument().getBody().addNewSectPr();
        CTPageSz size = sect.addNewPgSz();
        size.setW(BigInteger.valueOf(PAGE_WIDTH));
        size.setH(BigInteger.valueOf(16838));
        CTPageMar mar = sect.addNewPgMar();
        mar.setTop(BigInteger.valueOf(1300));
        mar.setBottom(BigInteger.valueOf(1100));
        mar.setLeft(BigInteger.valueOf(SIDE_MARGIN));
        mar.setRight(BigInteger.valueOf(SIDE_MARGIN));
        mar.setHeader(BigInteger.valueOf(450));
        mar.setFooter(BigInteger.valueOf(450));
    }

    private static void header(XWPFDocument doc) throws Exception {
        XWPFHeader h = doc.createHeader(HeaderFooterType.DEFAULT);
        XWPFTable t = h.createTable(1, 2);
        t.setWidth("100%");
        t.removeBorders();
        XWPFParagraph left = t.getRow(0).getCell(0).getParagraphs().get(0);
        XWPFRun name = left.createRun();
        name.setText("ECONZ IT SERVICES PRIVATE LIMITED");
        name.setBold(true);
        name.setFontFamily(FONT);
        name.setFontSize(8.5);
        name.setColor(BRAND);
        XWPFParagraph right = t.getRow(0).getCell(1).getParagraphs().get(0);
        right.setAlignment(ParagraphAlignment.RIGHT);
        byte[] logo = logo();
        if (logo.length > 0) {
            try (InputStream in = new ByteArrayInputStream(logo)) {
                right.createRun().addPicture(in, Document.PICTURE_TYPE_PNG, "econz-logo.png", Units.toEMU(100), Units.toEMU(35));
            }
        }
    }

    private static void footer(XWPFDocument doc) {
        XWPFFooter f = doc.createFooter(HeaderFooterType.DEFAULT);
        XWPFParagraph p = f.createParagraph();
        XWPFRun r = p.createRun();
        r.setText("© Econz IT Services Pvt. Ltd. — All rights reserved          Page ");
        r.setFontFamily(FONT);
        r.setFontSize(8);
        r.setColor(MUTED);
        p.getCTP().addNewFldSimple().setInstr("PAGE");
        XWPFRun of = p.createRun();
        of.setText(" of ");
        of.setFontFamily(FONT);
        of.setFontSize(8);
        of.setColor(MUTED);
        p.getCTP().addNewFldSimple().setInstr("NUMPAGES");
    }

    private static byte[] logo() {
        try (InputStream in = AgreementDocx.class.getResourceAsStream("/contract-templates/econz-logo.png")) {
            return in == null ? new byte[0] : in.readAllBytes();
        } catch (Exception e) {
            return new byte[0];
        }
    }
}

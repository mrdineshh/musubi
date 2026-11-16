package com.econz.crm.contract;

import com.econz.crm.company.Company;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Base64;
import java.util.List;
import java.util.UUID;

import com.lowagie.text.pdf.PdfReader;

import static org.junit.jupiter.api.Assertions.*;

/** Draws sample documents. They are also written to target/contract-samples so the layout can be looked at. */
class ContractPdfRendererTest {

    private final ContractPdfRenderer renderer = new ContractPdfRenderer();

    // a 1x1 transparent PNG stands in for a drawn signature
    private static final byte[] PNG = Base64.getDecoder().decode(
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=");

    private Contract order() {
        Contract c = new Contract();
        c.setId(UUID.randomUUID());
        c.setContractNumber("ORD-IN-2026-0001");
        c.setKind(ContractKind.ORDER);
        c.setTitle("Annual Workspace licence - Acme");
        c.setRegion(ContractRegion.IND);
        c.setCurrency(ContractCurrency.INR);
        c.setCompany(Company.builder().id(UUID.randomUUID()).companyName("Acme Corp").build());
        c.setCustomerName("Acme Corporation Pvt Ltd");
        c.setCustomerAddress("1 Main Road, Pune 411001");
        c.setCustomerTaxId("27ABCDE1234F1Z5");
        c.setCustomerIndustry("Retail");
        c.setVatPercent(new BigDecimal("18"));
        c.setStartDate(LocalDate.of(2026, 4, 1));
        c.setEndDate(LocalDate.of(2027, 3, 31));
        CompanyDomain d = new CompanyDomain();
        d.setDomain("acme.com");
        c.setDomain(d);
        c.setTotalValue(new BigDecimal("2300.00"));
        ContractLineItem a = new ContractLineItem();
        a.setProductName("Workspace Business");
        a.setSkuCode("GWS-BIZ");
        a.setQuantity(new BigDecimal("2"));
        a.setUnitPrice(new BigDecimal("1000.00"));
        a.setDiscountPercent(new BigDecimal("10"));
        a.setLineTotal(new BigDecimal("1800.00"));
        a.setListTotal(new BigDecimal("2000.00"));
        a.setBuyPrice(new BigDecimal("1600.00"));
        a.setSubscriptionPlan(SubscriptionPlan.M12);
        a.setPaymentPlan(PaymentPlan.YEARLY);
        a.setCreditDays(0);
        a.setDomain(d);
        a.setStartDate(LocalDate.of(2026, 4, 1));
        a.setEndDate(LocalDate.of(2027, 3, 31));
        ContractLineItem b = new ContractLineItem();
        b.setProductName("Onboarding");
        b.setQuantity(BigDecimal.ONE);
        b.setUnitPrice(new BigDecimal("500.00"));
        b.setDiscountPercent(BigDecimal.ZERO);
        b.setLineTotal(new BigDecimal("500.00"));
        b.setSubscriptionPlan(SubscriptionPlan.ONE_TIME);
        b.setSchedule(ProductSchedule.PROFESSIONAL_SERVICE);
        b.setPaymentPlan(PaymentPlan.QUARTERLY);
        b.setCreditDays(30);
        b.setDomain(d);
        b.setStartDate(LocalDate.of(2026, 4, 1));
        c.setBillTo(BillTo.RESELLER);
        c.setCustomerShortName("ACME");
        c.setCustomerTaxType("GST");
        c.getLineItems().addAll(List.of(a, b));
        return c;
    }

    private ContractPdfRenderer.SignatureBlock signed(String heading, String name, String role, boolean drawn) {
        return new ContractPdfRenderer.SignatureBlock(heading, name, role, name.toLowerCase().replace(' ', '.') + "@x.com", true,
                drawn ? ContractSigner.SignatureType.DRAWN : ContractSigner.SignatureType.TYPED, name, drawn ? PNG : null,
                LocalDateTime.of(2026, 3, 12, 10, 30));
    }

    private ContractPdfRenderer.SignatureBlock pending(String heading, String name, String role) {
        return new ContractPdfRenderer.SignatureBlock(heading, name, role, "x@x.com", false, null, null, null, null);
    }

    private static String text(byte[] pdf) throws Exception {
        // PDFBox reads the body (OpenPDF's own extractor skips text inside some tables); OpenPDF's reads the rotated watermark
        try (var doc = org.apache.pdfbox.Loader.loadPDF(pdf)) {
            String body = new org.apache.pdfbox.text.PDFTextStripper().getText(doc);
            String first = new com.lowagie.text.pdf.parser.PdfTextExtractor(new PdfReader(pdf)).getTextFromPage(1);
            return (body + " " + first).replaceAll("\\s+", " ");
        }
    }

    private static int pages(byte[] pdf) throws Exception {
        return new PdfReader(pdf).getNumberOfPages();
    }

    private void check(byte[] pdf, String name) throws Exception {
        assertTrue(pdf.length > 1500, "a real document, not an empty one");
        assertEquals("%PDF", new String(pdf, 0, 4, StandardCharsets.US_ASCII));
        Path dir = Path.of("target", "contract-samples");
        Files.createDirectories(dir);
        Files.write(dir.resolve(name), pdf);
    }

    @Test
    void anOrderWaitingForApprovalIsDrawnFromTheTemplateAndWatermarked() throws Exception {
        byte[] pdf = renderer.render(order(), "PENDING APPROVAL", pending("For Econz", "Head of RevOps", "RevOps Admin"),
                pending("For the customer", "Jane Doe", "CFO"), null);
        check(pdf, "order-pending.pdf");
        String t = text(pdf);
        assertTrue(t.contains("MASTER SALES AND SERVICES AGREEMENT") && t.contains("ORD-IN-2026-0001"), t);
        assertTrue(t.contains("Acme Corporation Pvt Ltd") && t.contains("GSTIN: 27ABCDE1234F1Z5"), t);
        assertTrue(t.contains("a company incorporated under the Companies Act"), "the legal form follows the PAN");
        assertTrue(t.contains("engaged in the business of Retail"), t);
        assertTrue(t.contains("Workspace Business") && t.contains("Onboarding") && t.contains("acme.com"), t);
        assertTrue(t.contains("900.00") && t.contains("1,800.00"), "unit price x quantity = total, as in Orbit");
        assertTrue(t.contains("1,800.00") && t.contains("324.00") && t.contains("2,124.00"), "Schedule A1: subtotal, 18% GST and grand total: " + t);
        assertTrue(t.contains("500.00") && t.contains("90.00") && t.contains("590.00"), "Schedule A2 has its own totals: " + t);
        assertTrue(t.contains("12 Months") && t.contains("One - time"), "the commitment of each line");
        assertTrue(t.contains("Yearly") && t.contains("Quarterly") && t.contains("30 Days"), "payment frequency and credit: " + t);
        assertTrue(t.contains("Schedule A1") && t.contains("Schedule A2"), "the schedules that have products are printed");
        assertFalse(t.contains("Schedule A3"), "no technical support products, so no empty Schedule A3 table: " + t);
        assertTrue(t.contains("Details of any Econz professional or managed services"), "A2 text is printed when A2 has products");
        assertFalse(t.contains("Schedule A5"), "the lines have no product category, so no product annexures");
        assertFalse(t.contains("2,000.00") || t.contains("1,600.00"), "list and buy prices are never printed");
        assertFalse(t.contains("incentive"), "internal sales incentive is never printed");
        assertTrue(t.contains("PENDING APPROVAL"), "watermark");
        assertTrue(t.contains("For and on behalf of ACME CORPORATION PVT LTD"), "the customer's signature heading names them, as Econz's does");
        assertFalse(t.contains("on behalf of CLIENT"), t);
        assertTrue(t.contains("Page 1 of " + pages(pdf)), "page x of y in the footer");
    }

    @Test
    void aFullySignedOrderHasBothSignaturesAndACertificate() throws Exception {
        List<ContractPdfRenderer.CertificateRow> cert = List.of(
                new ContractPdfRenderer.CertificateRow("Econz", "Head Person", "head@econz.net", LocalDateTime.of(2026, 3, 12, 9, 0),
                        "10.0.0.1", "Mozilla/5.0", "Drawn signature", "ab".repeat(32)),
                new ContractPdfRenderer.CertificateRow("Customer", "Jane Doe", "jane@acme.com", LocalDateTime.of(2026, 3, 12, 10, 30),
                        "203.0.113.9", "Mozilla/5.0 (Windows NT 10.0)", "Typed name", "cd".repeat(32)));
        byte[] without = renderer.render(order(), null, signed("For Econz", "Head Person", "Head of RevOps", true),
                signed("For the customer", "Jane Doe", "CFO", false), List.of());
        byte[] pdf = renderer.render(order(), null, signed("For Econz", "Head Person", "Head of RevOps", true),
                signed("For the customer", "Jane Doe", "CFO", false), cert);
        check(pdf, "order-signed.pdf");
        String t = text(pdf);
        assertEquals(pages(without) + 1, pages(pdf), "the document and its certificate page");
        assertTrue(t.contains("Certificate of signing") && t.contains("jane@acme.com") && t.contains("203.0.113.9"), t);
        assertTrue(t.contains("ab".repeat(32)) && t.contains("cd".repeat(32)), "document fingerprints");
        assertTrue(t.contains("Jane Doe") && t.contains("Head Person") && t.contains("Head of RevOps"), "the signer's own designation is printed");
        assertFalse(t.contains("AWAITING") || t.contains("PENDING APPROVAL") || t.contains("DRAFT"), "the final copy has no watermark");
    }

    @Test
    void anNdaIsMutualAndDescribesAForeignCustomerByItsCountry() throws Exception {
        Contract nda = order();
        nda.setKind(ContractKind.NDA);
        nda.setContractNumber("NDA-US-2026-0002");
        nda.setRegion(ContractRegion.US);
        nda.setCustomerTaxId(null);
        nda.getLineItems().clear();
        nda.setNdaMutual(true);
        nda.setNdaConfidentialityYears(3);
        nda.setNdaGoverningLaw("Laws of the State of Delaware");
        nda.setNdaPurpose("evaluating a possible Workspace migration");
        byte[] pdf = renderer.render(nda, "AWAITING SIGNATURE", signed("For Econz", "Head Person", "Head of RevOps", false),
                pending("For the customer", "Jane Doe", "CFO"), null);
        check(pdf, "nda-awaiting.pdf");
        String t = text(pdf);
        assertTrue(t.contains("MUTUAL NON-DISCLOSURE AGREEMENT"), t);
        assertTrue(t.contains("incorporated under the laws of the United States of America"), "no Companies Act for a foreign customer: " + t);
        assertFalse(t.contains("#VALUE") || t.contains("{{"), "no broken or unfilled fields");
        assertTrue(t.contains("three (3) years") && t.contains("the Laws of the State of Delaware"), t);
        assertTrue(t.contains("evaluating a possible Workspace migration"), t);
        assertFalse(t.contains("Schedule A1"), "no product schedules on an NDA");
        assertTrue(t.contains("AWAITING SIGNATURE"));
    }
}

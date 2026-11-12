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
import com.lowagie.text.pdf.parser.PdfTextExtractor;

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
        PdfReader reader = new PdfReader(pdf);
        PdfTextExtractor ex = new PdfTextExtractor(reader);
        StringBuilder sb = new StringBuilder();
        for (int i = 1; i <= reader.getNumberOfPages(); i++) sb.append(ex.getTextFromPage(i)).append('\n');
        return sb.toString();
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
    void anOrderWaitingForApprovalIsWatermarked() throws Exception {
        byte[] pdf = renderer.render(order(), "PENDING APPROVAL", pending("For Econz", "Head of RevOps", "RevOps Admin"),
                pending("For the customer", "Jane Doe", "CFO"), null);
        check(pdf, "order-pending.pdf");
        String t = text(pdf);
        assertTrue(t.contains("Order Form") && t.contains("ORD-IN-2026-0001"), t);
        assertTrue(t.contains("Acme Corporation Pvt Ltd") && t.contains("27ABCDE1234F1Z5"), t);
        assertTrue(t.contains("Workspace Business") && t.contains("GWS-BIZ"), t);
        assertTrue(t.contains("1,800.00") && t.contains("2,300.00"), "line and contract totals");
        assertTrue(t.contains("414.00") && t.contains("2,714.00"), "18% tax and the total including tax: " + t);
        assertTrue(t.contains("acme.com") && t.contains("01/04/2026") && t.contains("31/03/2027"), "domain and term");
        assertTrue(t.contains("12 months") && t.contains("One-time"), "the plan of each line");
        assertTrue(t.contains("Yearly") && t.contains("Quarterly") && t.contains("30 days") && t.contains("none"), "payment plan and credit: " + t);
        assertTrue(t.contains("Bill to") && t.contains("Reseller") && t.contains("(ACME)") && t.contains("GST: 27ABCDE1234F1Z5"), t);
        assertFalse(t.contains("Unit price") || t.contains("2,000.00") || t.contains("1,600.00"), "list and buy prices are never printed");
        assertTrue(t.contains("PENDING APPROVAL"), "watermark");
        assertTrue(t.contains("Signature pending"), "unsigned blocks say so");
        assertTrue(t.contains("Terms and conditions"), "the terms placeholder");
        assertFalse(t.contains("incentive"), "internal sales incentive is never printed");
        assertEquals(1, pages(pdf));
    }

    @Test
    void aFullySignedOrderHasBothSignaturesAndACertificate() throws Exception {
        List<ContractPdfRenderer.CertificateRow> cert = List.of(
                new ContractPdfRenderer.CertificateRow("Econz", "Head Person", "head@econz.net", LocalDateTime.of(2026, 3, 12, 9, 0),
                        "10.0.0.1", "Mozilla/5.0", "Drawn signature", "ab".repeat(32)),
                new ContractPdfRenderer.CertificateRow("Customer", "Jane Doe", "jane@acme.com", LocalDateTime.of(2026, 3, 12, 10, 30),
                        "203.0.113.9", "Mozilla/5.0 (Windows NT 10.0)", "Typed name", "cd".repeat(32)));
        byte[] pdf = renderer.render(order(), null, signed("For Econz", "Head Person", "Head of RevOps", true),
                signed("For the customer", "Jane Doe", "CFO", false), cert);
        check(pdf, "order-signed.pdf");
        String t = text(pdf);
        assertEquals(2, pages(pdf), "the document and its certificate page");
        assertTrue(t.contains("Certificate of signing") && t.contains("jane@acme.com") && t.contains("203.0.113.9"), t);
        assertTrue(t.contains("ab".repeat(32)) && t.contains("cd".repeat(32)), "document fingerprints");
        assertTrue(t.contains("Jane Doe") && t.contains("Head Person"));
        assertFalse(t.contains("Signature pending"));
        assertFalse(t.contains("AWAITING") || t.contains("PENDING APPROVAL") || t.contains("DRAFT"), "the final copy has no watermark");
    }

    @Test
    void anNdaShowsItsTermsInsteadOfProducts() throws Exception {
        Contract nda = order();
        nda.setKind(ContractKind.NDA);
        nda.setContractNumber("NDA-US-2026-0002");
        nda.setRegion(ContractRegion.US);
        nda.getLineItems().clear();
        nda.setNdaMutual(true);
        nda.setNdaConfidentialityYears(3);
        nda.setNdaGoverningLaw("Laws of the State of Delaware");
        nda.setNdaPurpose("Evaluating a possible Workspace migration.");
        byte[] pdf = renderer.render(nda, "AWAITING SIGNATURE", signed("For Econz", "Head Person", "Head of RevOps", false),
                pending("For the customer", "Jane Doe", "CFO"), null);
        check(pdf, "nda-awaiting.pdf");
        String t = text(pdf);
        assertTrue(t.contains("Non-Disclosure Agreement") && t.contains("NDA-US-2026-0002"), t);
        assertTrue(t.contains("Mutual") && t.contains("3 years") && t.contains("Delaware"), t);
        assertTrue(t.contains("Evaluating a possible Workspace migration"), t);
        assertFalse(t.contains("Unit price"), "no product table on an NDA");
        assertTrue(t.contains("AWAITING SIGNATURE"));
    }
}

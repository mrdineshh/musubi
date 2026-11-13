package com.econz.crm.contract;

import com.econz.crm.access.VisibilityScopeHelper;
import com.econz.crm.company.Company;
import com.econz.crm.rbac.RbacService;
import com.lowagie.text.pdf.PdfReader;
import com.lowagie.text.pdf.parser.PdfTextExtractor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/** The real renderer with in-memory storage: what a document says depends on the contract's stage and its signatures. */
class ContractDocumentServiceTest {

    private ContractDocumentRepository documents;
    private ContractDocumentDataRepository data;
    private ContractSignerRepository signers;
    private ContractDocumentService service;
    private final List<ContractSigner> signed = new ArrayList<>();

    @BeforeEach
    void setUp() {
        documents = mock(ContractDocumentRepository.class);
        data = mock(ContractDocumentDataRepository.class);
        signers = mock(ContractSignerRepository.class);
        when(documents.save(any(ContractDocument.class))).thenAnswer(i -> {
            ContractDocument d = i.getArgument(0);
            d.setId(UUID.randomUUID());
            return d;
        });
        when(signers.findByContractId(any())).thenAnswer(i -> signed);
        // the built-in templates stand in for the stored ones
        var templates = mock(com.econz.crm.contract.agreement.AgreementTemplateService.class);
        when(templates.sourceFor(any())).thenAnswer(i -> com.econz.crm.contract.agreement.AgreementSource.defaults(((Contract) i.getArgument(0)).getKind()));
        service = new ContractDocumentService(new ContractPdfRenderer(), documents, data, signers, mock(ContractRepository.class),
                mock(ContractDocumentSearchRepository.class), mock(VisibilityScopeHelper.class), mock(RbacService.class), templates);
    }

    private Contract contract(ContractStatus status) {
        Contract c = new Contract();
        c.setId(UUID.randomUUID());
        c.setContractNumber("ORD-IN-2026-0007");
        c.setTitle("Licence");
        c.setKind(ContractKind.ORDER);
        c.setStatus(status);
        c.setRegion(ContractRegion.IND);
        c.setCurrency(ContractCurrency.INR);
        c.setCompany(Company.builder().id(UUID.randomUUID()).companyName("Acme").build());
        c.setCustomerName("Acme Corp");
        c.setSignatoryName("Jane Doe");
        c.setSignatoryDesignation("CFO");
        c.setStartDate(LocalDate.of(2026, 4, 1));
        c.setEndDate(LocalDate.of(2027, 3, 31));
        c.setTotalValue(new BigDecimal("1000.00"));
        ContractLineItem l = new ContractLineItem();
        l.setProductName("Workspace");
        l.setQuantity(BigDecimal.ONE);
        l.setUnitPrice(new BigDecimal("1000"));
        l.setDiscountPercent(BigDecimal.ZERO);
        l.setLineTotal(new BigDecimal("1000.00"));
        c.getLineItems().add(l);
        return c;
    }

    private ContractSigner signer(ContractSigner.Role role, String name) {
        ContractSigner s = new ContractSigner();
        s.setRole(role);
        s.setName(name);
        s.setEmail(name.toLowerCase().replace(' ', '.') + "@x.com");
        s.setStatus(ContractSigner.Status.SIGNED);
        s.setSignatureType(ContractSigner.SignatureType.TYPED);
        s.setSignatureText(name);
        s.setSignedAt(LocalDateTime.of(2026, 3, 12, 10, 0));
        s.setSignedIp("10.1.1.1");
        s.setDocumentSha256("a".repeat(64));
        return s;
    }

    private String text(UUID unused) throws Exception {
        ArgumentCaptor<ContractDocumentData> cap = ArgumentCaptor.forClass(ContractDocumentData.class);
        verify(data, atLeastOnce()).save(cap.capture());
        byte[] pdf = cap.getValue().getData();
        try (var doc = org.apache.pdfbox.Loader.loadPDF(pdf)) {
            String body = new org.apache.pdfbox.text.PDFTextStripper().getText(doc);
            String first = new com.lowagie.text.pdf.parser.PdfTextExtractor(new PdfReader(pdf)).getTextFromPage(1);
            return (body + " " + first).replaceAll("\\s+", " ");
        }
    }

    @Test
    void theWatermarkFollowsTheStatusAndTheFinalCopyHasNone() {
        assertEquals("DRAFT", ContractDocumentService.watermark(ContractStatus.DRAFT));
        assertEquals("DRAFT", ContractDocumentService.watermark(ContractStatus.REJECTED));
        assertEquals("PENDING APPROVAL", ContractDocumentService.watermark(ContractStatus.PENDING_APPROVAL));
        for (ContractStatus s : new ContractStatus[] {ContractStatus.APPROVED, ContractStatus.INTERNAL_SIGNED,
                ContractStatus.SENT_FOR_SIGNATURE, ContractStatus.CUSTOMER_SIGNED}) {
            assertEquals("AWAITING SIGNATURE", ContractDocumentService.watermark(s), s.name());
        }
        assertNull(ContractDocumentService.watermark(ContractStatus.COMPLETED));
    }

    @Test
    void aStoredDocumentRecordsItsStageSizeAndFingerprint() throws Exception {
        ContractDocument d = service.generate(contract(ContractStatus.PENDING_APPROVAL), null, "Submitted for approval");
        assertEquals(ContractStatus.PENDING_APPROVAL, d.getStage());
        assertEquals("ORD-IN-2026-0007-pending-approval.pdf", d.getFileName());
        assertTrue(d.getSizeBytes() > 1000);
        assertEquals(64, d.getSha256().length());
        assertTrue(text(d.getId()).contains("PENDING APPROVAL"));
    }

    @Test
    void anOrderSignedByEconzShowsThatSignatureAndAwaitsTheCustomer() throws Exception {
        signed.add(signer(ContractSigner.Role.INTERNAL, "Head Person"));
        ContractDocument d = service.generate(contract(ContractStatus.INTERNAL_SIGNED), null, "Signed by Econz");
        String t = text(d.getId());
        assertTrue(t.contains("Head Person") && t.contains("AWAITING SIGNATURE"), t);
        assertTrue(t.contains("Jane Doe") || t.contains("Full Name"), "the customer's block is there, unsigned");
    }

    @Test
    void theCompletedDocumentHasBothSignaturesAndACertificateAndNoWatermark() throws Exception {
        signed.add(signer(ContractSigner.Role.INTERNAL, "Head Person"));
        signed.add(signer(ContractSigner.Role.CUSTOMER, "Jane Doe"));
        ContractDocument d = service.generate(contract(ContractStatus.COMPLETED), null, "Signed by both sides");
        String t = text(d.getId());
        assertTrue(t.contains("Certificate of signing") && t.contains("jane.doe@x.com"), t);
        assertTrue(t.contains("a".repeat(64)));
        assertFalse(t.contains("AWAITING") || t.contains("Signature pending"));
    }

    @Test
    void timesOnDocumentsAreShownInIndianTime() {
        assertEquals("11/11/2026 13:00 IST", ContractPdfRenderer.stamp(LocalDateTime.of(2026, 11, 11, 7, 30)));
        assertEquals("12/03/2026 03:30 IST", ContractPdfRenderer.stamp(LocalDateTime.of(2026, 3, 11, 22, 0)), "crosses midnight");
    }
}

package com.econz.crm.contract.agreement;

import com.econz.crm.contract.*;
import org.apache.poi.xwpf.extractor.XWPFWordExtractor;
import org.apache.poi.xwpf.usermodel.XWPFDocument;
import org.junit.jupiter.api.Test;

import java.io.ByteArrayInputStream;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.*;

/** The template language and the wording rules that fix the mistakes seen in Orbit's agreements. */
class AgreementTemplateTest {

    @Test
    void valuesAndIfBlocksAreFilledIn() {
        String t = "Hello {{customer.name}}. {{#if customer.industry}}In {{customer.industry}}.{{else}}No industry.{{/if}} {{unknown.thing}}!";
        assertEquals("Hello Acme. In Retail. !", AgreementText.fill(t, Map.of("customer.name", "Acme", "customer.industry", "Retail")));
        assertEquals("Hello Acme. No industry. !", AgreementText.fill(t, Map.of("customer.name", "Acme", "customer.industry", "")));
    }

    @Test
    void misspelledNamesAreFoundBeforeTheyReachACustomer() {
        String t = "{{customer.name}} {{customer.nmae}} {{#if customer.indain}}x{{/if}} {{block:signatures}} {{block:signature}}";
        assertEquals(List.of("customer.nmae", "customer.indain", "block:signature"), AgreementText.unknownValues(t, AgreementData.FIELDS.keySet()));
    }

    @Test
    void linesBecomeHeadingsClausesTablesAndBlocks() {
        List<AgreementText.Block> b = AgreementText.parse("## 1. DEFINITIONS\n1.1 **\"Fees\"** means\n(a) first\n| No | Item |\n| 1. | One |\n{{block:signatures}}\n{{pagebreak}}\nPlain https://x.y/z");
        assertEquals(AgreementText.Kind.HEADING, b.get(0).kind());
        assertEquals("1.1", b.get(1).number());
        assertTrue(b.get(1).runs().get(0).bold());
        assertEquals(AgreementText.Kind.SUBCLAUSE, b.get(2).kind());
        assertEquals(2, b.get(3).rows().size());
        assertEquals("signatures", b.get(4).name());
        assertEquals(AgreementText.Kind.PAGEBREAK, b.get(5).kind());
        assertTrue(b.get(6).runs().get(1).link());
    }

    @Test
    void theCustomersLegalFormFollowsThePan() {
        // Orbit called every customer "a company incorporated under the Companies Act"
        assertTrue(AgreementData.partyDescription(true, "GST", "06AAKCC8710G1ZP", null, ContractRegion.IND).startsWith("a company incorporated under the Companies Act"));
        assertEquals("an individual / sole proprietorship, having PAN: INKPK2728C",
                AgreementData.partyDescription(true, "PAN", "INKPK2728C", null, ContractRegion.IND));
        assertTrue(AgreementData.partyDescription(true, "PAN", "AARFN7279D", null, ContractRegion.IND).startsWith("a partnership firm / limited liability partnership"));
        assertTrue(AgreementData.partyDescription(true, "GST", "06AAKCC8710G1ZP", null, ContractRegion.IND).endsWith("GSTIN: 06AAKCC8710G1ZP"));
    }

    @Test
    void aCustomerOutsideIndiaIsDescribedByItsCountryAndNeverGetsABrokenTaxField() {
        // Orbit printed "Companies Act, 1996/2013, having GST / PAN #VALUE!" for a Dubai company
        assertEquals("a company incorporated under the laws of the United Arab Emirates",
                AgreementData.partyDescription(false, null, null, null, ContractRegion.UAE));
        assertEquals("a company incorporated under the laws of Saudi Arabia, having VAT / TRN: 300123",
                AgreementData.partyDescription(false, "VAT", "300123", "Saudi Arabia", ContractRegion.UAE));
    }

    @Test
    void wordingThatOrbitGotWrong() {
        assertEquals("", AgreementData.industry("Other"), "never \"engaged in the business of Other\"");
        assertEquals("19/1, KONGU NAGAR 2nd STREET, Erode", AgreementData.address(", 19/1, KONGU NAGAR 2nd STREET,, Erode"));
        assertEquals("two (2) years", AgreementData.years(2));
        assertEquals("the laws of India", AgreementData.governingLaw(null));
        assertEquals("the laws of India", AgreementData.governingLaw("India"));

        Contract flex = new Contract();
        flex.getLineItems().add(line(SubscriptionPlan.FLEX, 0));
        assertEquals("on a month-to-month basis", AgreementData.termPhrase(flex), "never \"for a period of Flex\"");
        Contract mixed = new Contract();
        mixed.getLineItems().add(line(SubscriptionPlan.M24, 7));
        mixed.getLineItems().add(line(SubscriptionPlan.ONE_TIME, 30));
        assertEquals("for a period of 24 Months", AgreementData.termPhrase(mixed));
        assertEquals("30 Days", AgreementData.creditTerms(mixed), "the longest credit, never the payment frequency");
    }

    @Test
    void theBuiltInTemplatesOnlyUseKnownNames() {
        Set<String> known = AgreementData.FIELDS.keySet();
        assertEquals(List.of(), AgreementText.unknownValues(AgreementSource.defaultBody(ContractKind.ORDER), known));
        assertEquals(List.of(), AgreementText.unknownValues(AgreementSource.defaultBody(ContractKind.NDA), known));
        assertEquals(List.of(), AgreementText.unknownValues(AgreementSource.defaultAnnexures("Google Workspace"), known));
    }

    @Test
    void theWordCopyCarriesTheSameWordingAndSchedules() throws Exception {
        Contract c = AgreementTemplateService.SampleContract.of(ContractKind.ORDER);
        byte[] docx = AgreementDocx.render(c, AgreementSource.defaults(ContractKind.ORDER));
        try (XWPFDocument doc = new XWPFDocument(new ByteArrayInputStream(docx)); XWPFWordExtractor ex = new XWPFWordExtractor(doc)) {
            String t = ex.getText();
            assertTrue(t.contains("MASTER SALES AND SERVICES AGREEMENT"));
            assertTrue(t.contains("SAMPLE CUSTOMER PRIVATE LIMITED"));
            assertTrue(t.contains("Schedule A1") && t.contains("60,000.00"), "20 x 3,000 in Schedule A1");
            assertTrue(t.contains("Schedule A5. GOOGLE WORKSPACE SERVICE LEVEL AGREEMENT"));
            assertFalse(t.contains("{{"), "nothing left unfilled");
        }
    }

    /** A table must start and end on the page margins, in the order and in the NDA. */
    @Test
    void everyTableInTheWordCopyLinesUpWithTheText() throws Exception {
        for (ContractKind kind : ContractKind.values()) {
            byte[] docx = AgreementDocx.render(AgreementTemplateService.SampleContract.of(kind), AgreementSource.defaults(kind));
            try (XWPFDocument doc = new XWPFDocument(new ByteArrayInputStream(docx))) {
                assertFalse(doc.getTables().isEmpty());
                for (var table : doc.getTables()) {
                    var properties = table.getCTTbl().getTblPr();
                    assertEquals(String.valueOf(AgreementDocx.CELL_PADDING), String.valueOf(properties.getTblInd().getW()));
                    assertEquals(AgreementDocx.TEXT_WIDTH, table.getWidth());
                    assertEquals(AgreementDocx.CELL_PADDING, table.getCellMarginLeft());
                    long columns = table.getCTTbl().getTblGrid().getGridColList().stream()
                            .mapToLong(c -> Long.parseLong(String.valueOf(c.getW()))).sum();
                    assertEquals(AgreementDocx.TEXT_WIDTH, columns);
                    assertEquals(table.getRow(0).getTableCells().size(), table.getCTTbl().getTblGrid().sizeOfGridColArray());
                }
            }
        }
    }

    @Test
    void onlyTheSchedulesWithProductsAreInTheWordCopyAndThePage() throws Exception {
        Contract c = AgreementTemplateService.SampleContract.of(ContractKind.ORDER);
        c.getLineItems().removeIf(l -> l.getSchedule() == ProductSchedule.PROFESSIONAL_SERVICE); // licences only
        byte[] docx = AgreementDocx.render(c, AgreementSource.defaults(ContractKind.ORDER));
        try (XWPFDocument doc = new XWPFDocument(new ByteArrayInputStream(docx)); XWPFWordExtractor ex = new XWPFWordExtractor(doc)) {
            String t = ex.getText();
            assertTrue(t.contains("Schedule A1."));
            assertFalse(t.contains("Schedule A2."), "no professional services, so no Schedule A2");
            assertFalse(t.contains("Schedule A3."), "no technical support, so no Schedule A3");
            assertFalse(t.contains("Details of any Econz professional or managed services"), "its paragraph goes with it");
            assertFalse(t.contains("Client's Obligations"), "and so do the Client's Obligations");
        }
        List<AgreementView.Part> parts = AgreementView.of(c, AgreementSource.defaults(ContractKind.ORDER), null, null);
        assertEquals(1, parts.stream().filter(p -> p.kind().equals("SCHEDULE")).count());
        AgreementView.Part a1 = parts.stream().filter(p -> p.key().equals("A1")).findFirst().orElseThrow();
        assertEquals(1, a1.rows().stream().filter(r -> r.key() != null).count(), "one product, one row, no blank rows");
    }

    @Test
    void aStoredTemplateGetsTheProfessionalServicesCondition() {
        String body = AgreementSource.defaultBody(ContractKind.ORDER);
        assertTrue(body.contains("{{#if schedule.A2}}"), "the built-in wording already has it");
        String old = body.replace("{{#if schedule.A2}}\n", "").replace("\n{{/if}}\n\n{{block:schedule-A3}}", "\n\n{{block:schedule-A3}}");
        assertFalse(old.contains("{{#if schedule.A2}}"));
        String upgraded = AgreementTemplateService.onlyWithProfessionalServices(old);
        assertNotNull(upgraded);
        assertTrue(upgraded.contains("{{#if schedule.A2}}\nDetails of any Econz professional"));
        assertNull(AgreementTemplateService.onlyWithProfessionalServices(upgraded), "done once, not again");
        assertNull(AgreementTemplateService.onlyWithProfessionalServices("A template written from scratch"), "an edited template is left alone");
        assertEquals(List.of(), AgreementText.unknownValues(upgraded, AgreementData.FIELDS.keySet()));
    }

    private static ContractLineItem line(SubscriptionPlan plan, int credit) {
        ContractLineItem l = new ContractLineItem();
        l.setSubscriptionPlan(plan);
        l.setCreditDays(credit);
        l.setQuantity(BigDecimal.ONE);
        l.setLineTotal(BigDecimal.TEN);
        l.setStartDate(LocalDate.of(2026, 1, 1));
        return l;
    }
}

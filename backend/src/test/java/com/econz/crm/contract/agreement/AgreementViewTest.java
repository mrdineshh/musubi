package com.econz.crm.contract.agreement;

import com.econz.crm.contract.Contract;
import com.econz.crm.contract.ContractKind;
import org.junit.jupiter.api.Test;

import java.util.*;

import static org.junit.jupiter.api.Assertions.*;

/** The agreement as a page for reviewing: every part has a key that comments can stay on. */
class AgreementViewTest {

    private static List<AgreementView.Part> order() {
        Contract c = AgreementTemplateService.SampleContract.of(ContractKind.ORDER);
        AgreementSource source = new AgreementSource(AgreementSource.defaultBody(ContractKind.ORDER),
                Map.of("Google Workspace", AgreementSource.defaultAnnexures("Google Workspace")), null, "Head Person", "Head of RevOps");
        return AgreementView.of(c, source, "Head Person", "Head of RevOps");
    }

    private static AgreementView.Part part(List<AgreementView.Part> parts, String key) {
        return parts.stream().filter(p -> p.key().equals(key)).findFirst().orElseThrow(() -> new AssertionError("no part " + key));
    }

    @Test
    void clausesHaveKeysByTheirNumber() {
        List<AgreementView.Part> parts = order();
        AgreementView.Part p = part(parts, "c:2.1");
        assertEquals("CLAUSE", p.kind());
        assertEquals("Clause 2.1", p.label());
        assertTrue(p.commentable());
        assertTrue(p.runs().stream().map(AgreementView.Segment::text).reduce("", String::concat).startsWith("Econz agrees to resell"));
    }

    @Test
    void everyKeyIsUnique() {
        List<AgreementView.Part> parts = order();
        Set<String> keys = new HashSet<>();
        for (AgreementView.Part p : parts) {
            assertTrue(keys.add(p.key()), "duplicate key " + p.key());
            if (p.rows() != null) for (AgreementView.Row r : p.rows()) if (r.key() != null) assertTrue(keys.add(r.key()), "duplicate row key " + r.key());
        }
    }

    @Test
    void eachProductInASchedulecanBeCommentedOnByItself() {
        List<AgreementView.Part> parts = order();
        AgreementView.Part a1 = part(parts, "A1");
        assertEquals("SCHEDULE", a1.kind());
        AgreementView.Row row = a1.rows().stream().filter(r -> r.key() != null).findFirst().orElseThrow();
        assertEquals("A1:google-workspace-business-starter@samplecustomer.com", row.key());
        assertEquals("Schedule A1: Google Workspace Business Starter (samplecustomer.com)", row.label());
        assertTrue(row.cells().get(0).startsWith("Google Workspace Business Starter"));
        assertTrue(a1.rows().stream().anyMatch(r -> r.total() && r.cells().get(0).equals("Grand Total")));
    }

    @Test
    void theProductAnnexuresAreIncludedWithTheirOwnKeys() {
        List<AgreementView.Part> parts = order();
        assertTrue(parts.stream().anyMatch(p -> p.key().startsWith("x1:")), "the Google Workspace annexures");
        assertTrue(parts.stream().filter(p -> p.key().startsWith("x1:")).allMatch(p -> p.label().startsWith("Annexure: ")));
    }

    @Test
    void theSignaturesNameTheCustomerAndAreNotCommentable() {
        AgreementView.Part s = part(order(), "signatures");
        assertFalse(s.commentable());
        assertEquals("For and on behalf of SAMPLE CUSTOMER PRIVATE LIMITED", s.rows().get(0).cells().get(0));
        assertEquals("For and on behalf of ECONZ IT SERVICES PRIVATE LIMITED", s.rows().get(0).cells().get(1));
        assertTrue(s.rows().get(2).cells().get(1).contains("Head of RevOps"));
    }

    @Test
    void anNdaHasNoSchedules() {
        Contract c = AgreementTemplateService.SampleContract.of(ContractKind.NDA);
        List<AgreementView.Part> parts = AgreementView.of(c, AgreementSource.defaults(ContractKind.NDA), "Head Person", "Head of RevOps");
        assertTrue(parts.stream().noneMatch(p -> p.kind().equals("SCHEDULE")));
        assertTrue(parts.stream().anyMatch(p -> p.kind().equals("CLAUSE")));
    }

    @Test
    void aKeyStaysWhenTheWordingAroundItChanges() {
        Contract c = AgreementTemplateService.SampleContract.of(ContractKind.ORDER);
        String body = AgreementSource.defaultBody(ContractKind.ORDER);
        String changed = body.replace("2.4 The Client must ensure", "2.4 The Client shall promptly ensure");
        assertNotEquals(body, changed);
        AgreementView.Part before = part(AgreementView.of(c, new AgreementSource(body, Map.of(), null, null, null), null, null), "c:2.4");
        AgreementView.Part after = part(AgreementView.of(c, new AgreementSource(changed, Map.of(), null, null, null), null, null), "c:2.4");
        assertEquals(before.key(), after.key());
        assertNotEquals(before.runs(), after.runs());
    }
}

package com.econz.crm.contract;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class TaxIdsTest {

    @Test
    void cleansUpWhatWasTyped() {
        assertEquals("22AAAAA0000A1Z5", TaxIds.normalize(" 22aaaaa0000a1z5 "));
        assertEquals("ABCDE1234F", TaxIds.normalize("abcde-1234 f"));
        assertNull(TaxIds.normalize("   "));
        assertNull(TaxIds.normalize(null));
    }

    @Test
    void acceptsRealLookingNumbers() {
        assertNull(TaxIds.gstProblem("27AAPFU0939F1ZV"));
        assertNull(TaxIds.panProblem("ABCDE1234F"));
        assertNull(TaxIds.gstProblem(null));
    }

    @Test
    void rejectsWrongShapes() {
        assertNotNull(TaxIds.panProblem("ABCDE12345"));
        assertNotNull(TaxIds.gstProblem("22AAAAA0000A1Z"));
        assertNotNull(TaxIds.gstProblem("99AAAAA0000A1Z5x"));
    }

    @Test
    void rejectsAMistypedCheckCharacterAndAnImpossibleState() {
        assertNotNull(TaxIds.gstProblem("22AAAAA0000A1Z6"));
        assertNotNull(TaxIds.gstProblem("00AAAAA0000A1Z5"));
    }

    @Test
    void thePanInsideTheGstNumberMustBeTheCompanysPan() {
        assertNull(TaxIds.mismatch("27AAPFU0939F1ZV", "AAPFU0939F"));
        assertNotNull(TaxIds.mismatch("27AAPFU0939F1ZV", "ABCDE1234F"));
        assertNull(TaxIds.mismatch("27AAPFU0939F1ZV", null));
    }
}

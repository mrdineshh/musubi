package com.econz.crm.audit;

import org.junit.jupiter.api.Test;

import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

class AuditTrailInterceptorTest {

    private static final String ID = "d7376cee-f1ad-449d-ba13-fac55b9f3aac";

    @Test
    void changesAndRecordOpensAreRecorded_plainListsAreNot() {
        assertEquals("REQUEST_CREATE", AuditTrailInterceptor.action("POST", "/api/v1/companies"));
        assertEquals("REQUEST_UPDATE", AuditTrailInterceptor.action("PATCH", "/api/v1/deals/" + ID));
        assertEquals("REQUEST_DELETE", AuditTrailInterceptor.action("DELETE", "/api/v1/contacts/" + ID));
        assertEquals("RECORD_VIEWED", AuditTrailInterceptor.action("GET", "/api/v1/contacts/" + ID));
        assertNull(AuditTrailInterceptor.action("GET", "/api/v1/contacts"));
        assertNull(AuditTrailInterceptor.action("OPTIONS", "/api/v1/contacts"));
    }

    @Test
    void tokensAreMasked_idsAndWordsAreKept() {
        assertEquals("/api/v1/public/sign/***/code", AuditTrailInterceptor.mask("/api/v1/public/sign/AbC123_secretTOKEN/code"));
        assertEquals("/api/v1/contacts/" + ID, AuditTrailInterceptor.mask("/api/v1/contacts/" + ID));
        assertEquals("CONTACTS", AuditTrailInterceptor.objectType("/api/v1/contacts/" + ID));
        assertEquals(UUID.fromString(ID), AuditTrailInterceptor.recordId("/api/v1/contacts/" + ID));
        assertTrue(AuditTrailInterceptor.isMachineTraffic("/api/v1/gmail/webhook"));
    }
}

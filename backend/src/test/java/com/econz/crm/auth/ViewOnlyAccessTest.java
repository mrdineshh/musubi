package com.econz.crm.auth;

import com.econz.crm.rbac.RbacService;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** What someone who has signed in but has no role yet may do: read, and nothing else. */
class ViewOnlyAccessTest {

    @Test
    void onlyReadingRequestsPass() {
        assertTrue(FirebaseAuthFilter.isReadRequest("GET", "/api/v1/contacts"));
        assertTrue(FirebaseAuthFilter.isReadRequest("POST", "/api/v1/reports/drilldown"));
        assertTrue(FirebaseAuthFilter.isReadRequest("POST", "/api/v1/report-builder/run"));
        assertFalse(FirebaseAuthFilter.isReadRequest("POST", "/api/v1/contacts"));
        assertFalse(FirebaseAuthFilter.isReadRequest("PATCH", "/api/v1/deals/1"));
        assertFalse(FirebaseAuthFilter.isReadRequest("DELETE", "/api/v1/companies/1"));
        assertFalse(FirebaseAuthFilter.isReadRequest("POST", "/api/v1/report-builder/saved"));
        assertFalse(FirebaseAuthFilter.isReadRequest("POST", "/api/v1/integrations/google/oauth/start"));
    }

    @Test
    void onlyViewPermissionsAreGiven() {
        assertTrue(RbacService.isViewPermission("company.view"));
        assertTrue(RbacService.isViewPermission("report.view_all_records"));
        assertTrue(RbacService.isViewPermission("team.view_members"));
        assertFalse(RbacService.isViewPermission("audit.view"));
        assertFalse(RbacService.isViewPermission("user.view"));
        assertFalse(RbacService.isViewPermission("role.view"));
        assertFalse(RbacService.isViewPermission("property.view"));
        assertFalse(RbacService.isViewPermission("company.create"));
        assertFalse(RbacService.isViewPermission("contract.approve"));
        assertFalse(RbacService.isViewPermission("view.manage"));
        assertFalse(RbacService.isViewPermission("extension.use"));
    }
}

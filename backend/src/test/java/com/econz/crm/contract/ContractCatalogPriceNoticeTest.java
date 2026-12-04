package com.econz.crm.contract;

import com.econz.crm.audit.AuditLogService;
import com.econz.crm.common.exception.ForbiddenException;
import com.econz.crm.contract.dto.ContractDtos.PriceNotice;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.ResultSetExtractor;

import java.util.Map;
import java.util.TreeMap;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** The "prices need updating" switch on Products and rates, and the audit line for a changed price. */
class ContractCatalogPriceNoticeTest {

    private final RbacService rbac = mock(RbacService.class);
    private final AuditLogService audit = mock(AuditLogService.class);
    private final JdbcTemplate jdbc = mock(JdbcTemplate.class);
    private ContractCatalogService service;
    private final User admin = User.builder().id(UUID.randomUUID()).name("Asha Admin").email("a@econz.net").build();

    @BeforeEach
    void setUp() {
        service = new ContractCatalogService(null, null, null, null, rbac, audit, jdbc);
    }

    private void currently(boolean on) {
        when(jdbc.query(anyString(), any(ResultSetExtractor.class))).thenReturn(new PriceNotice(on, null, null));
    }

    @Test
    void switchingItOnIsAuditedWithWho() {
        currently(false);
        service.setPriceNotice(true, admin);
        verify(jdbc).update(contains("UPDATE contract_price_notice"), eq(true), eq("Asha Admin"));
        verify(audit).log(eq(admin), eq("CONTRACT_PRICE_NOTICE_CHANGED"), eq("CONTRACT"), any(),
                eq("Prices marked as needing an update"), eq(Map.of("needsUpdate", false)), eq(Map.of("needsUpdate", true)), any());
    }

    @Test
    void switchingItOffIsAudited() {
        currently(true);
        service.setPriceNotice(false, admin);
        verify(audit).log(eq(admin), eq("CONTRACT_PRICE_NOTICE_CHANGED"), eq("CONTRACT"), any(),
                eq("Prices marked as up to date"), any(), any(), any());
    }

    @Test
    void pressingTheSameSideAgainWritesNoAuditEntry() {
        currently(true);
        service.setPriceNotice(true, admin);
        verify(audit, never()).log(any(), eq("CONTRACT_PRICE_NOTICE_CHANGED"), any(), any(), any(), any(), any(), any());
    }

    @Test
    void onlyAContractManagerCanSwitchIt() {
        doThrow(new ForbiddenException("no")).when(rbac).requirePermission(admin, "contract.manage");
        assertThrows(ForbiddenException.class, () -> service.setPriceNotice(false, admin));
        verify(jdbc, never()).update(anyString(), anyBoolean(), anyString());
    }

    @Test
    void priceChangesAreListedOnePerLine() {
        Map<String, String> before = new TreeMap<>(Map.of("USD/ANNUAL", "10", "INR/ANNUAL", "800", "EUR/ANNUAL", "9"));
        Map<String, String> after = new TreeMap<>(Map.of("USD/ANNUAL", "12", "INR/ANNUAL", "800", "GBP/ANNUAL", "7"));
        String text = ContractCatalogService.describePriceChanges(before, after);
        assertTrue(text.contains("USD/ANNUAL 10 to 12"), text);
        assertTrue(text.contains("GBP/ANNUAL added at 7"), text);
        assertTrue(text.contains("EUR/ANNUAL removed"), text);
        assertTrue(!text.contains("INR"), "an unchanged price is not mentioned: " + text);
        assertEquals("", ContractCatalogService.describePriceChanges(before, before));
    }
}

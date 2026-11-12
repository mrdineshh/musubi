package com.econz.crm.contract;

import com.econz.crm.audit.AuditLogService;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class ContractFxServiceTest {

    private final Map<ContractCurrency, ContractFxRate> table = new EnumMap<>(ContractCurrency.class);
    private ContractFxService service;
    private RbacService rbac;
    private final User manager = User.builder().id(UUID.randomUUID()).name("Head").email("h@econz.net").build();
    private final ObjectMapper mapper = new ObjectMapper();

    @BeforeEach
    void setUp() {
        ContractFxRateRepository repo = mock(ContractFxRateRepository.class);
        rbac = mock(RbacService.class);
        when(repo.findAll()).thenAnswer(i -> new ArrayList<>(table.values()));
        when(repo.findById(any())).thenAnswer(i -> Optional.ofNullable(table.get(i.<ContractCurrency>getArgument(0))));
        when(repo.save(any(ContractFxRate.class))).thenAnswer(i -> {
            ContractFxRate r = i.getArgument(0);
            table.put(r.getCurrency(), r);
            return r;
        });
        service = new ContractFxService(repo, rbac, mock(AuditLogService.class), mapper);
    }

    private void put(ContractCurrency c, String rate, ContractFxRate.Source source) {
        ContractFxRate r = new ContractFxRate();
        r.setCurrency(c);
        r.setRateToInr(new BigDecimal(rate));
        r.setSource(source);
        r.setUpdatedAt(LocalDateTime.now());
        table.put(c, r);
    }

    private com.fasterxml.jackson.databind.JsonNode body(String json) throws Exception {
        return mapper.readTree(json);
    }

    @Test
    void theServiceAnswerIsInvertedIntoRupeesPerUnit() throws Exception {
        assertTrue(service.applyRates(body("{\"result\":\"success\",\"rates\":{\"USD\":0.0125,\"AED\":0.0442,\"GBP\":0.0095,\"EUR\":0.01}}")));
        assertEquals(0, new BigDecimal("80").compareTo(table.get(ContractCurrency.USD).getRateToInr()));
        assertEquals(ContractFxRate.Source.AUTO, table.get(ContractCurrency.USD).getSource());
        assertEquals(0, new BigDecimal("22.62443439").compareTo(table.get(ContractCurrency.AED).getRateToInr()));
        assertNotNull(table.get(ContractCurrency.GBP));
    }

    @Test
    void aFailedOrNonsenseAnswerChangesNothing() throws Exception {
        assertFalse(service.applyRates(body("{\"result\":\"error\"}")));
        assertFalse(service.applyRates(body("{\"result\":\"success\",\"rates\":{\"USD\":0,\"AED\":\"x\"}}")));
        assertTrue(table.isEmpty());
    }

    @Test
    void aRateSetByHandIsNotOverwrittenByTheRefresh() throws Exception {
        put(ContractCurrency.USD, "85", ContractFxRate.Source.MANUAL);
        service.applyRates(body("{\"result\":\"success\",\"rates\":{\"USD\":0.0125}}"));
        assertEquals(0, new BigDecimal("85").compareTo(table.get(ContractCurrency.USD).getRateToInr()));
        assertEquals(ContractFxRate.Source.MANUAL, table.get(ContractCurrency.USD).getSource());
    }

    @Test
    void aHugeJumpIsTreatedAsBadDataAndIgnored() throws Exception {
        put(ContractCurrency.USD, "83", ContractFxRate.Source.AUTO);
        service.applyRates(body("{\"result\":\"success\",\"rates\":{\"USD\":0.0065}}")); // would be 153.8
        assertEquals(0, new BigDecimal("83").compareTo(table.get(ContractCurrency.USD).getRateToInr()));
        service.applyRates(body("{\"result\":\"success\",\"rates\":{\"USD\":0.0119}}")); // 84.03: an ordinary move
        assertEquals(0, new BigDecimal("84.03361345").compareTo(table.get(ContractCurrency.USD).getRateToInr()));
    }

    @Test
    void onlyAContractManagerSetsARateAndInrIsFixed() {
        doThrow(new com.econz.crm.common.exception.ForbiddenException("no")).when(rbac).requirePermission(any(), eq("contract.manage"));
        assertThrows(com.econz.crm.common.exception.ForbiddenException.class, () -> service.setManual(ContractCurrency.USD, BigDecimal.TEN, manager));
        reset(rbac);
        assertThrows(IllegalArgumentException.class, () -> service.setManual(ContractCurrency.INR, BigDecimal.TEN, manager));
        assertThrows(IllegalArgumentException.class, () -> service.setManual(ContractCurrency.USD, BigDecimal.ZERO, manager));
        assertThrows(IllegalArgumentException.class, () -> service.setManual(ContractCurrency.USD, new BigDecimal("-3"), manager));
        service.setManual(ContractCurrency.USD, new BigDecimal("84.5"), manager);
        assertEquals(ContractFxRate.Source.MANUAL, table.get(ContractCurrency.USD).getSource());
        assertEquals(manager.getId(), table.get(ContractCurrency.USD).getUpdatedBy());
    }

    @Test
    void aCompletedContractKeepsTheRateOfTheDayAndInrIsOne() {
        put(ContractCurrency.USD, "83", ContractFxRate.Source.AUTO);
        Contract usd = new Contract();
        usd.setCurrency(ContractCurrency.USD);
        service.lockOn(usd);
        assertEquals(0, new BigDecimal("83").compareTo(usd.getFxRateToInr()));

        put(ContractCurrency.USD, "90", ContractFxRate.Source.AUTO);
        service.lockOn(usd);
        assertEquals(0, new BigDecimal("83").compareTo(usd.getFxRateToInr()), "already locked");

        Contract inr = new Contract();
        inr.setCurrency(ContractCurrency.INR);
        service.lockOn(inr);
        assertEquals(0, BigDecimal.ONE.compareTo(inr.getFxRateToInr()));

        Contract gbp = new Contract();
        gbp.setCurrency(ContractCurrency.GBP);
        service.lockOn(gbp);
        assertNull(gbp.getFxRateToInr(), "no rate exists, nothing is invented");
    }
}

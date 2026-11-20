package com.econz.crm.assistant.tools;

import com.econz.crm.assistant.dto.AssistantDtos.PageContext;
import com.econz.crm.contract.*;
import com.econz.crm.contract.dto.ContractDtos.*;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

/** The assistant reads contracts through the same services and permissions as the Contracts pages. */
class ContractAssistantTest {

    private final ObjectMapper mapper = new ObjectMapper().findAndRegisterModules();
    private final ContractService contracts = mock(ContractService.class);
    private final ContractDashboardService dashboard = mock(ContractDashboardService.class);
    private final RbacService rbac = mock(RbacService.class);
    private final User user = User.builder().id(UUID.randomUUID()).name("U").email("u@econz.net").build();
    private final UUID id = UUID.randomUUID();
    private ToolContext ctx;

    @BeforeEach
    void setUp() {
        ctx = new ToolContext(user, new PageContext("/contracts", "contracts", id.toString()));
        when(rbac.hasPermission(user, "contract.view")).thenReturn(true);
    }

    private ContractSummary summary() {
        return new ContractSummary(id, "ORD-IN-2026-0001", ContractKind.ORDER, "Licence", ContractStatus.COMPLETED, "Completed",
                UUID.randomUUID(), "Acme", "Acme Corp", "acme.com", ContractRegion.IND, "PSNB", ContractCurrency.INR,
                new BigDecimal("2300"), LocalDate.of(2026, 11, 11), LocalDate.of(2027, 11, 11), new PersonRef(UUID.randomUUID(), "Owner", "o@econz.net", null),
                "Jane Doe", LocalDateTime.now(), LocalDateTime.now(), "ACTIVE", false);
    }

    private ContractView view(BigDecimal cost, BigDecimal margin) {
        SignerView customer = new SignerView(ContractSigner.Role.CUSTOMER, "Jane Doe", "jane@acme.com", "CFO", ContractSigner.Status.SIGNED,
                LocalDateTime.of(2026, 11, 11, 7, 30), 1, null, null);
        EventView ev = new EventView(UUID.randomUUID(), "STATUS_CHANGED", null, ContractStatus.COMPLETED, "Jane Doe (customer)",
                "Both sides have signed", LocalDateTime.of(2026, 11, 11, 7, 30));
        boolean costs = cost != null;
        LineItemView line = new LineItemView(UUID.randomUUID(), null, "101", "SKU A", "Workspace", "Standard",
                new BigDecimal("2"), SubscriptionPlan.M12, PaymentPlan.YEARLY, 30, UUID.randomUUID(), "acme.com", "ACTIVE",
                LocalDate.of(2026, 11, 11), LocalDate.of(2027, 11, 10), LocalDate.of(2027, 11, 11), 12, new BigDecimal("1000"),
                new BigDecimal("2000"), costs ? new BigDecimal("20") : null, costs ? new BigDecimal("1600") : null, costs ? BigDecimal.ZERO : null,
                costs ? new BigDecimal("1600") : null, new BigDecimal("1800"), costs ? new BigDecimal("200") : null,
                costs ? new BigDecimal("11.11") : null, new BigDecimal("10.00"), new BigDecimal("1800"), UUID.randomUUID(), new BigDecimal("78.26"),
                new BigDecimal("900"), costs ? new BigDecimal("800") : null, com.econz.crm.contract.ProductSchedule.LICENCE, new BigDecimal("1000"), true);
        return new ContractView(summary(), null, null, null, new BigDecimal("20"), new BigDecimal("2300"),
                cost, margin, null, null, new BigDecimal("1"), 12, "ACME", null, null, null, null, null, BillTo.DIRECT, "cc@x.com",
                null, "jane@acme.com", "999", "CFO", null,
                null, null, null, null, null, null, null, LocalDateTime.now(), List.of(line), List.of(ev), List.of(), false, false, false,
                "ACTIVE", List.of(customer), List.of(), false, false, false, SigningMethod.ONLINE, false, false, null, null, null, null, false, false);
    }

    @Test
    void searchReturnsTheRowsTheUserMaySeeAndStoresThemForCharts() {
        when(contracts.list(any(), eq(ContractKind.ORDER), any(), any(), any(), any(), any(Pageable.class), eq(user)))
                .thenReturn(new PageImpl<>(List.of(summary())));
        ContractTools.QueryContracts tool = new ContractTools.QueryContracts(contracts, rbac, mapper);
        JsonNode out = tool.execute(args("{\"kind\":\"order\"}"), ctx);
        assertEquals(1, out.path("returned").asInt());
        assertEquals("ORD-IN-2026-0001", out.path("rows").get(0).path("number").asText());
        assertEquals(2300.0, out.path("rows").get(0).path("totalValue").asDouble());
        assertNotNull(ctx.result(out.path("resultId").asText()));
        assertFalse(out.toString().contains("jane@acme.com"));
    }

    @Test
    void withoutContractPermissionTheToolsAreHiddenAndRefuse() {
        when(rbac.hasPermission(user, "contract.view")).thenReturn(false);
        ContractTools.QueryContracts q = new ContractTools.QueryContracts(contracts, rbac, mapper);
        ContractTools.ContractsOverview o = new ContractTools.ContractsOverview(dashboard, rbac, mapper);
        ContractTools.ContractDetail d = new ContractTools.ContractDetail(contracts, rbac, mapper);
        assertFalse(q.isAvailableTo(user));
        assertFalse(o.isAvailableTo(user));
        assertFalse(d.isAvailableTo(user));
        assertThrows(ToolException.class, () -> q.execute(args("{}"), ctx));
        assertThrows(ToolException.class, () -> o.execute(args("{}"), ctx));
        assertThrows(ToolException.class, () -> d.execute(args("{\"contractId\":\"" + id + "\"}"), ctx));
    }

    @Test
    void aBadFilterValueIsExplainedToTheModel() {
        ContractTools.QueryContracts q = new ContractTools.QueryContracts(contracts, rbac, mapper);
        ToolException e = assertThrows(ToolException.class, () -> q.execute(args("{\"status\":\"WON\"}"), ctx));
        assertTrue(e.getMessage().contains("status"), e.getMessage());
    }

    @Test
    void detailNeverRevealsEmailAddressesAndOnlyShowsCostWhenTheServiceFilledIt() {
        when(contracts.get(id, user)).thenReturn(view(null, null));
        ContractTools.ContractDetail tool = new ContractTools.ContractDetail(contracts, rbac, mapper);
        JsonNode out = tool.execute(args("{\"contractId\":\"" + id + "\"}"), ctx);
        String text = out.toString();
        assertFalse(text.contains("jane@acme.com"), "customer email must not be returned");
        assertFalse(text.contains("@"), text);
        assertFalse(out.has("totalCost"));
        assertFalse(out.has("margin"));
        assertEquals("SKU A", out.path("lines").get(0).path("product").asText());
        assertEquals("Customer", out.path("signers").get(0).path("party").asText());
        assertTrue(out.path("lines").get(0).path("renewalDealCreated").asBoolean());
        assertEquals("12 months", out.path("lines").get(0).path("plan").asText());
        assertEquals("acme.com", out.path("lines").get(0).path("domain").asText());
        assertFalse(out.path("lines").get(0).has("buyPrice"), "no buy price without cost access");
        assertFalse(out.path("lines").get(0).has("profit"));
        assertFalse(out.has("ccEmails"), "the CC list is not for the assistant");

        when(contracts.get(id, user)).thenReturn(view(new BigDecimal("1750"), new BigDecimal("550")));
        JsonNode approver = tool.execute(args("{\"contractId\":\"" + id + "\"}"), ctx);
        assertEquals(1750.0, approver.path("totalCost").asDouble());
        assertEquals(550.0, approver.path("margin").asDouble());
        assertEquals(1600.0, approver.path("lines").get(0).path("buyPrice").asDouble());
        assertEquals(200.0, approver.path("lines").get(0).path("profit").asDouble());
    }

    @Test
    void detailFindsAContractByItsNumberAndNotByAPartialMatch() {
        when(contracts.list(eq("ord-in-2026-0001"), any(), any(), any(), any(), any(), any(Pageable.class), eq(user)))
                .thenReturn(new PageImpl<>(List.of(summary())));
        when(contracts.get(id, user)).thenReturn(view(null, null));
        ContractTools.ContractDetail tool = new ContractTools.ContractDetail(contracts, rbac, mapper);
        assertEquals("ORD-IN-2026-0001", tool.execute(args("{\"number\":\"ord-in-2026-0001\"}"), ctx).path("number").asText());

        when(contracts.list(eq("ORD-IN-2026-00"), any(), any(), any(), any(), any(), any(Pageable.class), eq(user)))
                .thenReturn(new PageImpl<>(List.of(summary())));
        assertThrows(ToolException.class, () -> tool.execute(args("{\"number\":\"ORD-IN-2026-00\"}"), ctx));
        assertThrows(ToolException.class, () -> tool.execute(args("{}"), ctx));
    }

    @Test
    void overviewHandsBackChartableResultsAndTheDefinition() {
        Dashboard d = new Dashboard(LocalDate.of(2026, 11, 11), null, new BigDecimal("1200000"), BigDecimal.ZERO, null, BigDecimal.ZERO,
                BigDecimal.ZERO, 0, BigDecimal.ZERO, 1, 1, 1, 0, 0, 0,
                List.of(new TrendPoint("2026-11", new BigDecimal("1200000"), BigDecimal.ZERO)),
                List.of(new MixItem("Workspace", new BigDecimal("1200000"), new BigDecimal("100.0"))), List.of(), List.of(), List.of(),
                List.of(), List.of(), List.of(ContractCurrency.GBP), List.of());
        when(dashboard.dashboard(null, user)).thenReturn(d);
        ContractTools.ContractsOverview tool = new ContractTools.ContractsOverview(dashboard, rbac, mapper);
        JsonNode out = tool.execute(args("{}"), ctx);
        assertEquals(1200000.0, out.path("arr").asDouble());
        assertEquals("INR", out.path("currency").asText());
        assertTrue(out.path("definitions").asText().contains("ARR"));
        assertEquals("GBP", out.path("missingRates").get(0).asText());
        assertEquals(List.of("month", "arr", "booked"), ctx.result(out.path("trendResultId").asText()).columns());
        assertEquals("Workspace", ctx.result(out.path("byCategoryResultId").asText()).rows().get(0).get("name"));
    }

    @Test
    void navigationToContractsFollowsTheContractPermissions() {
        NavigateTool nav = new NavigateTool(rbac, mapper);
        nav.execute(args("{\"route\":\"/contracts\",\"label\":\"Open\"}"), ctx);
        nav.execute(args("{\"route\":\"/contracts/" + id + "\",\"label\":\"Open\"}"), ctx);
        assertEquals(2, ctx.blocks().getActions().size());
        assertThrows(ToolException.class, () -> nav.execute(args("{\"route\":\"/contracts/settings\",\"label\":\"x\"}"), ctx), "needs contract.manage");
        assertThrows(ToolException.class, () -> nav.execute(args("{\"route\":\"/contracts/new\",\"label\":\"x\"}"), ctx), "needs contract.create");
        assertThrows(ToolException.class, () -> nav.execute(args("{\"route\":\"/contracts/not-an-id\",\"label\":\"x\"}"), ctx));
        when(rbac.hasPermission(user, "contract.manage")).thenReturn(true);
        nav.execute(args("{\"route\":\"/contracts/settings\",\"label\":\"x\"}"), ctx);
    }

    private JsonNode args(String json) {
        try {
            return mapper.readTree(json);
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }
}

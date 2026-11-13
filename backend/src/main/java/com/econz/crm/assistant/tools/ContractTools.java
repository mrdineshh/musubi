package com.econz.crm.assistant.tools;

import com.econz.crm.assistant.tools.ToolContext.StoredResult;
import com.econz.crm.common.exception.ResourceNotFoundException;
import com.econz.crm.contract.*;
import com.econz.crm.contract.dto.ContractDtos.*;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.util.*;

/**
 * Contracts for the assistant: the dashboard figures, a search over orders and NDAs, and one contract in detail.
 *
 * <p>All three read through the same services as the Contracts pages, so the user gets exactly what they could see
 * there: contracts outside their visibility do not exist for them, costs and margin are filled only for people who
 * approve or manage contracts, and the customer's email addresses and anything about signing links are never returned.
 */
public final class ContractTools {

    private ContractTools() {}

    private static final int MAX_ROWS = 50;
    private static final int MAX_EVENTS = 15;

    private static double num(BigDecimal v) {
        return v == null ? 0 : v.doubleValue();
    }

    private static <E extends Enum<E>> E enumArg(JsonNode args, String name, Class<E> type) {
        String v = args.path(name).asText("").trim();
        if (v.isEmpty()) return null;
        try {
            return Enum.valueOf(type, v.toUpperCase());
        } catch (IllegalArgumentException e) {
            throw new ToolException(name + " must be one of " + Arrays.toString(type.getEnumConstants()) + ".");
        }
    }

    // ─── Dashboard ─────────────────────────────────────────────────────────────

    @Component
    @RequiredArgsConstructor
    public static class ContractsOverview implements AssistantTool {

        private final ContractDashboardService dashboard;
        private final RbacService rbac;
        private final ObjectMapper mapper;

        @Override
        public String name() {
            return "contracts_overview";
        }

        @Override
        public String description() {
            return "The Contracts dashboard figures, over the orders the user may see, in INR: ARR (annual contract value of completed "
                    + "orders in force today), ARR a year ago and growth, value booked in the last 12 months, orders waiting for approval or "
                    + "signature (pipeline) and their value, ARR from customers who will not renew, active customers, new customers, contracts "
                    + "ending within 60 days, NDA counts, the monthly ARR trend, ARR by product category and family, region and deal type, "
                    + "the biggest customers and the next expiries. Optional region filter. Orders in a currency with no exchange rate are left "
                    + "out and named in missingRates. Returns resultIds usable with render_chart: trend (label month; values arr, booked) and "
                    + "byCategory (label name; value arr).";
        }

        @Override
        public ObjectNode parameters() {
            return Schemas.object(null, "region", Schemas.enumStr("Optional: only this region", enumNames(ContractRegion.class)));
        }

        @Override
        public boolean isAvailableTo(User user) {
            return rbac.hasPermission(user, "contract.view");
        }

        @Override
        public JsonNode execute(JsonNode args, ToolContext ctx) {
            if (!rbac.hasPermission(ctx.user(), "contract.view")) throw new ToolException("The current user does not have access to contracts.");
            Dashboard d = dashboard.dashboard(enumArg(args, "region", ContractRegion.class), ctx.user());

            ObjectNode out = mapper.valueToTree(d);
            out.put("currency", "INR");
            out.put("definitions", "ARR = annual contract value of completed orders whose term includes today. Growth = ARR now against ARR a year ago, "
                    + "from the contracts' own dates. Completed contracts use the exchange rate locked when they were completed.");

            List<Map<String, Object>> trendRows = new ArrayList<>();
            for (TrendPoint p : d.trend()) trendRows.add(row("month", p.month(), "arr", num(p.arr()), "booked", num(p.booked())));
            StoredResult trend = ctx.store("CONTRACT_ARR_TREND", List.of("month", "arr", "booked"), trendRows);
            out.put("trendResultId", trend.id());

            List<Map<String, Object>> mixRows = new ArrayList<>();
            for (MixItem m : d.byCategory()) mixRows.add(row("name", m.name(), "arr", num(m.amount()), "percent", num(m.percent())));
            StoredResult mix = ctx.store("CONTRACT_ARR_BY_CATEGORY", List.of("name", "arr", "percent"), mixRows);
            out.put("byCategoryResultId", mix.id());

            ctx.addSource("CONTRACTS", "Contracts dashboard");
            return out;
        }
    }

    // ─── Search ────────────────────────────────────────────────────────────────

    @Component
    @RequiredArgsConstructor
    public static class QueryContracts implements AssistantTool {

        private final ContractService contracts;
        private final RbacService rbac;
        private final ObjectMapper mapper;

        @Override
        public String name() {
            return "query_contracts";
        }

        @Override
        public String description() {
            return "List orders and NDAs the user may see, newest first (at most 50). Filter by kind (ORDER or NDA), status, region or free "
                    + "text (contract number, title or customer name). Each row has the contract id, number, kind, title, customer, status, "
                    + "deal type, currency, total value, start and end date, owner and, for completed ones, lifecycle (ACTIVE, EXPIRING_SOON, "
                    + "EXPIRED). Values are in the contract's own currency: never add different currencies together. Use contract_detail for "
                    + "one contract's lines and history, and contracts_overview for totals in INR. Returns a resultId usable with render_chart.";
        }

        @Override
        public ObjectNode parameters() {
            return Schemas.object(null,
                    "kind", Schemas.enumStr("ORDER or NDA", enumNames(ContractKind.class)),
                    "status", Schemas.enumStr("Workflow status", enumNames(ContractStatus.class)),
                    "region", Schemas.enumStr("Region", enumNames(ContractRegion.class)),
                    "search", Schemas.str("Text to look for in the contract number, title or customer name"),
                    "limit", Schemas.integer("How many rows (default 25, at most 50)"));
        }

        @Override
        public boolean isAvailableTo(User user) {
            return rbac.hasPermission(user, "contract.view");
        }

        @Override
        public JsonNode execute(JsonNode args, ToolContext ctx) {
            User user = ctx.user();
            if (!rbac.hasPermission(user, "contract.view")) throw new ToolException("The current user does not have access to contracts.");
            int limit = Math.max(1, Math.min(MAX_ROWS, args.path("limit").asInt(25)));
            String search = args.path("search").asText("").trim();

            Page<ContractSummary> page = contracts.list(search.isEmpty() ? null : search,
                    enumArg(args, "kind", ContractKind.class), enumArg(args, "status", ContractStatus.class),
                    enumArg(args, "region", ContractRegion.class), null, null,
                    PageRequest.of(0, limit, Sort.by(Sort.Direction.DESC, "createdAt")), user);

            List<String> columns = List.of("id", "number", "kind", "title", "customer", "status", "dealType", "currency", "totalValue",
                    "startDate", "endDate", "owner", "lifecycle");
            List<Map<String, Object>> rows = new ArrayList<>();
            for (ContractSummary s : page.getContent()) {
                Map<String, Object> r = new LinkedHashMap<>();
                r.put("id", s.id().toString());
                r.put("number", s.contractNumber());
                r.put("kind", s.kind().name());
                r.put("title", s.title());
                r.put("customer", s.customerName());
                r.put("status", s.status().name());
                r.put("dealType", s.dealType());
                r.put("currency", s.currency().name());
                r.put("totalValue", s.kind() == ContractKind.ORDER ? num(s.totalValue()) : null);
                r.put("startDate", s.startDate() == null ? null : s.startDate().toString());
                r.put("endDate", s.endDate() == null ? null : s.endDate().toString());
                r.put("owner", s.owner() == null ? null : s.owner().name());
                r.put("lifecycle", s.lifecycle());
                rows.add(r);
            }
            StoredResult stored = ctx.store("CONTRACT", columns, rows);

            ObjectNode out = mapper.createObjectNode();
            out.put("resultId", stored.id());
            out.put("returned", rows.size());
            out.put("totalMatching", page.getTotalElements());
            if (page.getTotalElements() > rows.size()) out.put("note", "Only the newest " + rows.size() + " are shown.");
            out.set("columns", mapper.valueToTree(columns));
            out.set("rows", mapper.valueToTree(rows));
            ctx.addSource("CONTRACTS", "Contracts");
            return out;
        }
    }

    // ─── One contract ──────────────────────────────────────────────────────────

    @Component
    @RequiredArgsConstructor
    public static class ContractDetail implements AssistantTool {

        private final ContractService contracts;
        private final RbacService rbac;
        private final ObjectMapper mapper;

        @Override
        public String name() {
            return "contract_detail";
        }

        @Override
        public String description() {
            return "One contract in detail: status, customer, term, value, annual value (ACV), the deal type's partner discount (percent off the list price), "
                    + "the product lines (subscription plan, payment plan, credit days, domain, dates, quantity, selling price and annual value, and a renewal "
                    + "deal per recurring line), who has signed and when, the rejection reason if any and the latest timeline events. Buy price, profit and "
                    + "margin are included only when the user is allowed to see them. Pass the contract id (from query_contracts, or the contract page the "
                    + "user is on) or the contract number such as ORD-IN-2026-0001.";
        }

        @Override
        public ObjectNode parameters() {
            return Schemas.object(null,
                    "contractId", Schemas.str("The contract's id (UUID)"),
                    "number", Schemas.str("The contract number, e.g. ORD-IN-2026-0001"));
        }

        @Override
        public boolean isAvailableTo(User user) {
            return rbac.hasPermission(user, "contract.view");
        }

        @Override
        public JsonNode execute(JsonNode args, ToolContext ctx) {
            User user = ctx.user();
            if (!rbac.hasPermission(user, "contract.view")) throw new ToolException("The current user does not have access to contracts.");
            UUID id = resolve(args, user);
            ContractView v;
            try {
                v = contracts.get(id, user);
            } catch (ResourceNotFoundException e) {
                throw new ToolException("No contract with that id is visible to this user.");
            }
            ContractSummary s = v.summary();

            ObjectNode out = mapper.createObjectNode();
            out.put("id", s.id().toString());
            out.put("number", s.contractNumber());
            out.put("kind", s.kind().name());
            out.put("title", s.title());
            out.put("status", s.status().name());
            out.put("customer", s.customerName());
            if (s.domain() != null) out.put("domain", s.domain());
            if (v.domainStatus() != null) out.put("domainStatus", v.domainStatus());
            out.put("region", s.region() == null ? null : s.region().name());
            out.put("currency", s.currency().name());
            if (s.dealType() != null) out.put("dealType", s.dealType());
            if (s.startDate() != null) out.put("startDate", s.startDate().toString());
            if (s.endDate() != null) out.put("endDate", s.endDate().toString());
            if (v.termMonths() != null) out.put("termMonths", v.termMonths());
            if (s.owner() != null) out.put("owner", s.owner().name());
            out.put("signingMethod", v.signingMethod() == SigningMethod.EXTERNAL ? "customer signs in their own tool, signed copy uploaded" : "CRM signing link and code");
            if (s.lifecycle() != null) out.put("lifecycle", s.lifecycle());
            if (s.kind() == ContractKind.ORDER) {
                out.put("totalValue", num(s.totalValue()));
                out.put("acv", num(v.acv()));
                if (v.partnerDiscountPercent() != null) out.put("partnerDiscountPercent", num(v.partnerDiscountPercent()));
                if (v.fxRateToInr() != null) out.put("lockedRateToInr", num(v.fxRateToInr()));
                // Filled by the service only for people who approve or manage contracts
                if (v.totalCost() != null) out.put("totalCost", num(v.totalCost()));
                if (v.marginAmount() != null) out.put("margin", num(v.marginAmount()));
                if (v.marginPercent() != null) out.put("marginPercent", num(v.marginPercent()));
                if (v.belowCost() != null) out.put("belowCost", v.belowCost());
                ArrayNode lines = out.putArray("lines");
                for (LineItemView l : v.lineItems()) {
                    ObjectNode n = lines.addObject();
                    n.put("product", l.productName()).put("quantity", num(l.quantity())).put("plan", l.subscriptionPlan().label())
                            .put("paymentPlan", l.paymentPlan().label()).put("creditDays", l.creditDays());
                    if (l.domain() != null) n.put("domain", l.domain());
                    if (l.startDate() != null) n.put("start", l.startDate().toString());
                    if (l.endDate() != null) n.put("end", l.endDate().toString());
                    n.put("unitSellPrice", num(l.unitSellPrice())).put("schedule", l.schedule().name()).put("sellingPrice", num(l.sellingPrice())).put("annualValue", num(l.acv()));
                    if (l.customerDiscountPercent() != null) n.put("customerDiscountPercent", num(l.customerDiscountPercent()));
                    // The service fills these only for people who may see costs
                    if (l.buyPrice() != null) n.put("buyPrice", num(l.buyPrice()));
                    if (l.profit() != null) n.put("profit", num(l.profit()));
                    if (l.marginPercent() != null) n.put("marginPercent", num(l.marginPercent()));
                    n.put("renewalDealCreated", l.renewalDealId() != null);
                }
            } else {
                if (v.ndaMutual() != null) out.put("mutual", v.ndaMutual());
                if (v.ndaConfidentialityYears() != null) out.put("confidentialityYears", v.ndaConfidentialityYears());
            }
            if (v.rejectionReason() != null && s.status() == ContractStatus.REJECTED) out.put("rejectionReason", v.rejectionReason());

            ArrayNode signers = out.putArray("signers");
            for (SignerView sg : v.signers()) {
                ObjectNode n = signers.addObject();
                n.put("party", sg.role() == ContractSigner.Role.INTERNAL ? "Econz" : "Customer");
                n.put("name", sg.name());
                n.put("status", sg.status().name());
                if (sg.signedAt() != null) n.put("signedAtUtc", sg.signedAt().toString());
                n.put("remindersSent", sg.remindersSent());
            }

            ArrayNode events = out.putArray("recentEvents");
            List<EventView> all = v.events();
            for (EventView e : all.subList(0, Math.min(all.size(), MAX_EVENTS))) { // the view lists newest first
                events.addObject().put("when", e.createdAt() == null ? null : e.createdAt().toString()).put("by", e.actorName())
                        .put("what", e.detail());
            }
            out.put("note", "Times are UTC. Email addresses and signing links are never shown by this tool.");
            ctx.addSource("CONTRACTS", s.contractNumber());
            return out;
        }

        private UUID resolve(JsonNode args, User user) {
            String raw = args.path("contractId").asText("").trim();
            if (!raw.isEmpty()) {
                try {
                    return UUID.fromString(raw);
                } catch (IllegalArgumentException e) {
                    throw new ToolException("contractId must be a UUID.");
                }
            }
            String number = args.path("number").asText("").trim();
            if (number.isEmpty()) throw new ToolException("Give either contractId or number.");
            Page<ContractSummary> found = contracts.list(number, null, null, null, null, null, PageRequest.of(0, 5), user);
            return found.getContent().stream().filter(s -> s.contractNumber().equalsIgnoreCase(number)).findFirst()
                    .map(ContractSummary::id)
                    .orElseThrow(() -> new ToolException("No contract numbered '" + number + "' is visible to this user."));
        }
    }

    // ─── Helpers ───────────────────────────────────────────────────────────────

    private static Map<String, Object> row(Object... kv) {
        Map<String, Object> m = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) m.put((String) kv[i], kv[i + 1]);
        return m;
    }

    private static <E extends Enum<E>> List<String> enumNames(Class<E> type) {
        return Arrays.stream(type.getEnumConstants()).map(Enum::name).toList();
    }
}

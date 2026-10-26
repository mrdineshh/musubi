package com.econz.crm.assistant.tools;

import com.econz.crm.assistant.dto.AssistantBlocks;
import com.econz.crm.assistant.tools.ToolContext.StoredResult;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * Tools that produce UI blocks (charts, record cards, KPI tiles). Charts and cards are built from the rows
 * of an earlier data tool call, referenced by resultId, so the numbers shown come straight from the data and
 * are never re-typed by the model.
 */
public final class PresentationTools {

    private PresentationTools() {}

    private static final int MAX_POINTS = 60;

    @Component
    @RequiredArgsConstructor
    public static class RenderChart implements AssistantTool {

        private final ObjectMapper mapper;

        @Override
        public String name() {
            return "render_chart";
        }

        @Override
        public String description() {
            return "Draw a chart in the chat from the rows of an earlier query_records or run_report call. "
                    + "Use bar for comparing categories, line for trends over time, pie/doughnut for shares of a whole "
                    + "(few categories only). One call draws one chart; call again for more.";
        }

        @Override
        public ObjectNode parameters() {
            return Schemas.object(new String[]{"resultId", "chartType", "title", "labelColumn", "valueColumns"},
                    "resultId", Schemas.str("resultId returned by query_records or run_report"),
                    "chartType", Schemas.enumStr("Chart type", List.of("bar", "line", "pie", "doughnut")),
                    "title", Schemas.str("Chart title that says what and for which period/currency"),
                    "labelColumn", Schemas.str("Column providing the x-axis / slice labels"),
                    "valueColumns", Schemas.array("Numeric column(s) to plot, one dataset each", Schemas.str("Column name")));
        }

        @Override
        public JsonNode execute(JsonNode args, ToolContext ctx) {
            StoredResult res = ctx.result(args.path("resultId").asText());
            String labelCol = args.path("labelColumn").asText();
            if (!res.columns().contains(labelCol)) {
                throw new ToolException("labelColumn '" + labelCol + "' not in result columns " + res.columns());
            }
            List<String> valueCols = new ArrayList<>();
            args.path("valueColumns").forEach(n -> valueCols.add(n.asText()));
            if (valueCols.isEmpty()) throw new ToolException("valueColumns is required.");
            for (String c : valueCols) {
                if (!res.columns().contains(c)) throw new ToolException("valueColumn '" + c + "' not in result columns " + res.columns());
            }
            if (res.rows().isEmpty()) throw new ToolException("The result has no rows, so there is nothing to chart.");

            List<Map<String, Object>> rows = res.rows().size() > MAX_POINTS ? res.rows().subList(0, MAX_POINTS) : res.rows();
            List<String> labels = new ArrayList<>();
            for (Map<String, Object> r : rows) labels.add(String.valueOf(r.get(labelCol)));

            List<AssistantBlocks.Dataset> datasets = new ArrayList<>();
            for (String c : valueCols) {
                List<Double> data = new ArrayList<>();
                for (Map<String, Object> r : rows) data.add(toDouble(r.get(c), c));
                datasets.add(new AssistantBlocks.Dataset(c, data));
            }

            ctx.blocks().getCharts().add(new AssistantBlocks.Chart(
                    args.path("chartType").asText("bar"), args.path("title").asText(""), labels, datasets));

            ObjectNode out = mapper.createObjectNode();
            out.put("ok", true);
            out.put("points", labels.size());
            if (res.rows().size() > MAX_POINTS) out.put("note", "Chart limited to the first " + MAX_POINTS + " rows.");
            return out;
        }

        private static Double toDouble(Object v, String col) {
            if (v == null) return 0d;
            if (v instanceof Number n) return n.doubleValue();
            try {
                return Double.parseDouble(String.valueOf(v).replace(",", "").replaceAll("[^0-9.\\-]", ""));
            } catch (NumberFormatException e) {
                throw new ToolException("Column '" + col + "' is not numeric.");
            }
        }
    }

    @Component
    @RequiredArgsConstructor
    public static class ShowRecords implements AssistantTool {

        private final ObjectMapper mapper;

        @Override
        public String name() {
            return "show_records";
        }

        @Override
        public String description() {
            return "Show clickable record cards (deals, companies, contacts or campaigns) in the chat, taken from a query_records "
                    + "LIST-mode result. Use when the user asks to see or open specific records. Max 10 cards.";
        }

        @Override
        public ObjectNode parameters() {
            return Schemas.object(new String[]{"resultId"},
                    "resultId", Schemas.str("resultId of a LIST-mode query_records call that included the record ids"),
                    "limit", Schemas.integer("How many cards to show (default 5, max 10)"));
        }

        @Override
        public JsonNode execute(JsonNode args, ToolContext ctx) {
            StoredResult res = ctx.result(args.path("resultId").asText());
            if (!res.columns().contains("id")) {
                throw new ToolException("This result has no record ids. Use a LIST-mode query_records result.");
            }
            int limit = Math.max(1, Math.min(10, args.path("limit").asInt(5)));
            int n = 0;
            for (Map<String, Object> r : res.rows()) {
                if (n >= limit) break;
                AssistantBlocks.Card card = toCard(res.entity(), r);
                if (card == null) throw new ToolException("Cards are only available for DEAL, COMPANY, CONTACT and CAMPAIGN results.");
                ctx.blocks().getCards().add(card);
                n++;
            }
            ObjectNode out = mapper.createObjectNode();
            out.put("ok", true);
            out.put("cardsShown", n);
            return out;
        }

        private static AssistantBlocks.Card toCard(String entity, Map<String, Object> r) {
            String id = String.valueOf(r.get("id"));
            return switch (entity) {
                case "DEAL" -> new AssistantBlocks.Card("DEAL", id,
                        str(r, "dealName", "Deal"),
                        join(" · ", str(r, "companyName", null), str(r, "dealStage", null)),
                        join(" ", str(r, "currency", null), str(r, "amount", null)),
                        "blue", List.of("/deals", id));
                case "COMPANY" -> new AssistantBlocks.Card("COMPANY", id,
                        str(r, "companyName", "Company"),
                        join(" · ", str(r, "industry", null), str(r, "city", null)),
                        str(r, "lifecycleStage", null),
                        "green", List.of("/companies", id));
                case "CAMPAIGN" -> new AssistantBlocks.Card("CAMPAIGN", id,
                        str(r, "name", "Campaign"),
                        join(" · ", str(r, "owner", null), str(r, "goal", null)),
                        str(r, "status", null),
                        "green", List.of("/campaigns", id));
                case "CONTACT" -> new AssistantBlocks.Card("CONTACT", id,
                        join(" ", str(r, "firstName", null), str(r, "lastName", null)),
                        join(" · ", str(r, "jobTitle", null), str(r, "companyName", null)),
                        str(r, "leadStatus", null),
                        "blue", List.of("/contacts", id));
                default -> null;
            };
        }

        private static String str(Map<String, Object> r, String key, String fallback) {
            Object v = r.get(key);
            return v == null || String.valueOf(v).isBlank() ? fallback : String.valueOf(v);
        }

        private static String join(String sep, String... parts) {
            List<String> kept = new ArrayList<>();
            for (String p : parts) if (p != null && !p.isBlank()) kept.add(p);
            return kept.isEmpty() ? null : String.join(sep, kept);
        }
    }

    @Component
    @RequiredArgsConstructor
    public static class ShowMetrics implements AssistantTool {

        private final ObjectMapper mapper;

        @Override
        public String name() {
            return "show_metrics";
        }

        @Override
        public String description() {
            return "Show up to 4 headline KPI tiles in the chat (label, value, optional sub-text). Use for the one to "
                    + "four numbers that answer the question. Values must come from tool results you have already fetched.";
        }

        @Override
        public ObjectNode parameters() {
            return Schemas.object(new String[]{"metrics"},
                    "metrics", Schemas.array("The tiles", Schemas.object(new String[]{"label", "value"},
                            "label", Schemas.str("Short label, e.g. Open pipeline"),
                            "value", Schemas.str("Formatted value, e.g. INR 48.6L or 72%"),
                            "sub", Schemas.str("Small supporting text, e.g. 12 open deals"))));
        }

        @Override
        public JsonNode execute(JsonNode args, ToolContext ctx) {
            int n = 0;
            for (JsonNode m : args.path("metrics")) {
                if (n >= 4) break;
                String sub = m.path("sub").asText("");
                ctx.blocks().getMetrics().add(new AssistantBlocks.Metric(
                        m.path("label").asText(""), m.path("value").asText(""), sub.isBlank() ? null : sub));
                n++;
            }
            ObjectNode out = mapper.createObjectNode();
            out.put("ok", true);
            out.put("tilesShown", n);
            return out;
        }
    }
}

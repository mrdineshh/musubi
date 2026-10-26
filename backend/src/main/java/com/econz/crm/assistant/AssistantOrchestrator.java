package com.econz.crm.assistant;

import com.econz.crm.assistant.dto.AssistantBlocks;
import com.econz.crm.assistant.dto.AssistantDtos.PageContext;
import com.econz.crm.assistant.gemini.GeminiClient;
import com.econz.crm.assistant.tools.AssistantTool;
import com.econz.crm.assistant.tools.DescribeSchemaTool;
import com.econz.crm.assistant.tools.ToolContext;
import com.econz.crm.assistant.tools.ToolException;
import com.econz.crm.common.exception.ForbiddenException;
import com.econz.crm.user.User;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import lombok.extern.slf4j.Slf4j;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.function.Consumer;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Runs one assistant turn: sends the conversation to Gemini, executes any tool calls the model makes (as the
 * current user), feeds the results back, and repeats until the model answers in text.
 *
 * <p>Deliberately not transactional: model calls can take many seconds and must not hold a DB connection.
 * Each tool opens its own short read-only transaction.
 */
@Component
@Slf4j
public class AssistantOrchestrator {

    /** A prior message replayed to the model as plain text. */
    public record HistoryTurn(String role, String text) {}

    public record Outcome(String text, AssistantBlocks blocks, String model, int promptTokens, int completionTokens) {}

    private static final int MAX_TOOL_RESULT_CHARS = 80_000;

    private final GeminiClient gemini;
    private final AssistantProperties props;
    private final ObjectMapper mapper;
    private final Map<String, AssistantTool> tools;
    private final String promptTemplate;

    private final DescribeSchemaTool schema;

    public AssistantOrchestrator(GeminiClient gemini, AssistantProperties props, ObjectMapper mapper,
                                 List<AssistantTool> toolList, DescribeSchemaTool schema) {
        this.schema = schema;
        this.gemini = gemini;
        this.props = props;
        this.mapper = mapper;
        this.tools = toolList.stream().collect(Collectors.toMap(AssistantTool::name, Function.identity()));
        try {
            this.promptTemplate = new String(new ClassPathResource("assistant/system-prompt.md").getInputStream().readAllBytes(), StandardCharsets.UTF_8);
        } catch (IOException e) {
            throw new IllegalStateException("assistant/system-prompt.md is missing from the classpath", e);
        }
        log.info("[Assistant] Loaded {} tools: {}", tools.size(), tools.keySet());
    }

    public Outcome run(User user, List<HistoryTurn> history, String userMessage, PageContext page) {
        return run(user, history, userMessage, page, status -> { });
    }

    /**
     * @param progress receives short human-readable status lines ("Querying deals…") as the turn advances, so the
     *                 UI can show what is happening during a long answer
     */
    public Outcome run(User user, List<HistoryTurn> history, String userMessage, PageContext page, Consumer<String> progress) {
        ToolContext ctx = new ToolContext(user, page);
        progress.accept("Understanding your question…");
        String systemPrompt = buildSystemPrompt(user, page);
        ArrayNode declarations = declarationsFor(user);

        List<ObjectNode> contents = new ArrayList<>();
        for (HistoryTurn h : history) {
            contents.add(textTurn("assistant".equals(h.role()) ? "model" : "user", h.text()));
        }
        contents.add(textTurn("user", userMessage));

        int promptTokens = 0;
        int completionTokens = 0;
        GeminiClient.Result result = null;
        int nudges = 0;

        for (int step = 1; step <= props.maxToolSteps(); step++) {
            result = gemini.generate(systemPrompt, contents, declarations);
            promptTokens += result.promptTokens();
            completionTokens += result.completionTokens();

            if (result.calls().isEmpty()) {
                // The model sometimes ends a tool-using turn with no text at all. Ask once or twice for the
                // written answer (and any chart it still owes) instead of showing the user an empty reply.
                if (result.text().isBlank() && nudges < 2 && step < props.maxToolSteps()) {
                    nudges++;
                    log.warn("[Assistant] Empty final turn at step {} for user {} - nudging ({})", step, user.getEmail(), nudges);
                    contents.add(textTurn("user", "Now write your answer for the user in plain text, based on the data you have "
                            + "retrieved. If they asked for a chart and none has been drawn yet, call render_chart first."));
                    continue;
                }
                return finish(result.text(), ctx, promptTokens, completionTokens);
            }

            // Echo the model turn exactly (keeps thought signatures), then answer every call it made.
            contents.add(result.modelContent());
            ObjectNode responseTurn = mapper.createObjectNode();
            responseTurn.put("role", "user");
            ArrayNode parts = responseTurn.putArray("parts");
            for (GeminiClient.FunctionCall call : result.calls()) {
                progress.accept(progressLabel(call));
                ObjectNode fr = parts.addObject().putObject("functionResponse");
                fr.put("name", call.name());
                fr.set("response", executeTool(call, ctx));
            }
            contents.add(responseTurn);
            progress.accept("Analysing the results…");
        }

        // Step budget used up: ask for a final answer with no more tool calls.
        log.warn("[Assistant] Tool step limit ({}) reached for user {}", props.maxToolSteps(), user.getEmail());
        contents.add(textTurn("user", "Answer now using only the data already retrieved. If it is not enough, say what is missing."));
        result = gemini.generate(systemPrompt, contents, null);
        promptTokens += result.promptTokens();
        completionTokens += result.completionTokens();
        return finish(result.text(), ctx, promptTokens, completionTokens);
    }

    // ─── Progress wording ────────────────────────────────────────────────────

    private String progressLabel(GeminiClient.FunctionCall call) {
        JsonNode args = call.args();
        return switch (call.name()) {
            case "query_records" -> "Querying " + friendlyEntity(args == null ? "" : args.path("entity").asText("")) + "…";
            case "activities_by_record" -> "Counting activity per " + (args == null ? "record" : args.path("recordType").asText("record").toLowerCase()) + "…";
            case "run_report" -> "Running the " + (args == null ? "" : args.path("reportKey").asText("").replace('-', ' ')) + " report…";
            case "campaign_insights" -> "Reading the campaign's results…";
            case "get_dashboard" -> "Reading dashboard figures…";
            case "list_reports" -> "Looking up available reports…";
            case "describe_schema" -> "Checking which fields are available…";
            case "get_app_guide" -> "Checking the product guide…";
            case "navigate" -> "Preparing a link…";
            case "render_chart" -> "Drawing the chart…";
            case "show_records" -> "Preparing record cards…";
            case "show_metrics" -> "Summarising the key numbers…";
            default -> "Working on it…";
        };
    }

    private static String friendlyEntity(String entity) {
        return switch (entity.toUpperCase()) {
            case "DEAL" -> "deals";
            case "COMPANY" -> "companies";
            case "CONTACT" -> "contacts";
            case "CAMPAIGN" -> "campaigns";
            case "ACTIVITY" -> "activities";
            case "MEETING" -> "meetings";
            case "EMAIL_THREAD" -> "email conversations";
            default -> "your CRM data";
        };
    }

    // ─── Tool execution ──────────────────────────────────────────────────────

    private JsonNode executeTool(GeminiClient.FunctionCall call, ToolContext ctx) {
        AssistantTool tool = tools.get(call.name());
        if (tool == null || !tool.isAvailableTo(ctx.user())) {
            return error("Unknown or unavailable tool '" + call.name() + "'.");
        }
        long start = System.currentTimeMillis();
        try {
            JsonNode args = call.args() == null || call.args().isMissingNode() ? mapper.createObjectNode() : call.args();
            JsonNode out = tool.execute(args, ctx);
            String json = mapper.writeValueAsString(out);
            log.info("[Assistant] tool={} ok in {}ms ({} chars)", call.name(), System.currentTimeMillis() - start, json.length());
            if (json.length() > MAX_TOOL_RESULT_CHARS) {
                return error("The result was too large to read. Narrow the query with filters, grouping or a smaller limit.");
            }
            return out instanceof ObjectNode ? out : mapper.createObjectNode().set("result", out);
        } catch (ToolException e) {
            log.warn("[Assistant] tool={} rejected: {} | args={}", call.name(), e.getMessage(), call.args());
            return error(e.getMessage());
        } catch (ForbiddenException e) {
            return error("The current user does not have permission for this: " + e.getMessage());
        } catch (Exception e) {
            // Never leak internals to the model (or user); log them here.
            log.error("[Assistant] tool={} failed", call.name(), e);
            return error("The tool failed unexpectedly. Try a simpler query or tell the user the data could not be retrieved.");
        }
    }

    private ObjectNode error(String message) {
        return mapper.createObjectNode().put("error", message);
    }

    // ─── Helpers ─────────────────────────────────────────────────────────────

    private Outcome finish(String text, ToolContext ctx, int promptTokens, int completionTokens) {
        String answer = text == null ? "" : text.trim();
        if (answer.isEmpty()) {
            AssistantBlocks b = ctx.blocks();
            boolean hasContent = !(b.getCards().isEmpty() && b.getMetrics().isEmpty() && b.getCharts().isEmpty() && b.getActions().isEmpty());
            answer = hasContent
                    ? "Here is what I found."
                    : "I wasn't able to put together an answer for that. Please try rephrasing, or ask for a specific breakdown "
                    + "(for example \"deal count by stage as a bar chart\").";
        }
        return new Outcome(answer, ctx.blocks(), gemini.modelName(), promptTokens, completionTokens);
    }

    private ArrayNode declarationsFor(User user) {
        ArrayNode arr = mapper.createArrayNode();
        for (AssistantTool t : tools.values()) {
            if (!t.isAvailableTo(user)) continue;
            ObjectNode d = arr.addObject();
            d.put("name", t.name());
            d.put("description", t.description());
            ObjectNode params = t.parameters();
            // Gemini rejects an OBJECT schema with no properties.
            if (params.path("properties").size() > 0) d.set("parameters", params);
        }
        return arr;
    }

    private String buildSystemPrompt(User user, PageContext page) {
        String role = user.getRole() != null ? user.getRole().getName() : "unknown";
        String where = "unknown";
        if (page != null) {
            StringBuilder sb = new StringBuilder();
            if (page.currentUrl() != null) sb.append(page.currentUrl());
            if (page.moduleName() != null) sb.append(" (module: ").append(page.moduleName()).append(')');
            if (page.recordId() != null) sb.append(" — viewing record id ").append(page.recordId());
            if (sb.length() > 0) where = sb.toString();
        }
        return promptTemplate
                .replace("{{userName}}", user.getDisplayName())
                .replace("{{userEmail}}", user.getEmail())
                .replace("{{role}}", role)
                .replace("{{today}}", LocalDate.now().toString())
                .replace("{{page}}", where)
                .replace("{{schema}}", schema.promptSummary());
    }

    private ObjectNode textTurn(String role, String text) {
        ObjectNode n = mapper.createObjectNode();
        n.put("role", role);
        n.putArray("parts").addObject().put("text", text);
        return n;
    }
}

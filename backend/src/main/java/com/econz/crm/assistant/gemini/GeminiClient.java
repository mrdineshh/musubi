package com.econz.crm.assistant.gemini;

import com.econz.crm.assistant.AssistantProperties;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.google.auth.oauth2.GoogleCredentials;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;

/**
 * Thin client for the Vertex AI {@code generateContent} REST endpoint, authenticated with
 * Application Default Credentials (the Cloud Run service account in production,
 * {@code gcloud auth application-default login} locally). No API key is used.
 *
 * <p>Conversation turns are passed as raw JSON "contents" so that parts the model returned
 * (including thought signatures that Gemini 3 requires to be echoed back with tool results)
 * are replayed exactly as received.
 */
@Component
@Slf4j
public class GeminiClient {

    private static final String SCOPE = "https://www.googleapis.com/auth/cloud-platform";
    private static final int MAX_ATTEMPTS = 3;

    private final AssistantProperties props;
    private final ObjectMapper mapper;
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();

    private GoogleCredentials credentials;

    public GeminiClient(AssistantProperties props, ObjectMapper mapper) {
        this.props = props;
        this.mapper = mapper;
    }

    public record FunctionCall(String name, JsonNode args) {}

    /**
     * @param modelContent the model turn exactly as returned ({@code {"role":"model","parts":[...]}}),
     *                     to be appended to the history before sending tool results
     */
    public record Result(String text, List<FunctionCall> calls, ObjectNode modelContent,
                         int promptTokens, int completionTokens) {}

    public String modelName() {
        return props.gemini().model();
    }

    /**
     * Limits for one call that differ from the configured defaults, e.g. a designed HTML email needs far more output
     * (and time) than a chat answer. A null field keeps the configured value.
     */
    public record Options(Integer maxOutputTokens, Integer timeoutSeconds) {
        public static final Options DEFAULTS = new Options(null, null);
    }

    public Result generate(String systemPrompt, List<ObjectNode> contents, ArrayNode functionDeclarations) {
        return generate(systemPrompt, contents, functionDeclarations, Options.DEFAULTS);
    }

    public Result generate(String systemPrompt, List<ObjectNode> contents, ArrayNode functionDeclarations, Options options) {
        ObjectNode body = mapper.createObjectNode();

        body.putObject("systemInstruction").putArray("parts").addObject().put("text", systemPrompt);

        ArrayNode contentsNode = body.putArray("contents");
        contents.forEach(contentsNode::add);

        if (functionDeclarations != null && !functionDeclarations.isEmpty()) {
            body.putArray("tools").addObject().set("functionDeclarations", functionDeclarations);
        }

        ObjectNode gen = body.putObject("generationConfig");
        gen.put("temperature", props.gemini().temperature());
        gen.put("maxOutputTokens", options.maxOutputTokens() != null ? options.maxOutputTokens() : props.gemini().maxOutputTokens());
        String level = props.gemini().thinkingLevel();
        if (thinkingEnabled && level != null && !level.isBlank()) {
            gen.putObject("thinkingConfig").put("thinkingLevel", level.trim().toUpperCase());
        }

        long start = System.currentTimeMillis();
        int timeout = options.timeoutSeconds() != null ? options.timeoutSeconds() : props.gemini().timeoutSeconds();
        JsonNode response;
        try {
            response = post(body, timeout);
        } catch (ThinkingLevelRejected e) {
            // This model does not accept the setting: stop sending it and retry once without.
            log.warn("[Assistant] Model rejected thinkingLevel '{}'; continuing without it. Set ASSISTANT_GEMINI_THINKING_LEVEL to blank to silence this.", level);
            thinkingEnabled = false;
            ((ObjectNode) body.get("generationConfig")).remove("thinkingConfig");
            response = post(body, timeout);
        }
        Result result = parse(response);
        log.info("[Assistant] gemini call {}ms prompt={} out={} thinking={} toolCalls={}",
                System.currentTimeMillis() - start, result.promptTokens(), result.completionTokens(),
                response.path("usageMetadata").path("thoughtsTokenCount").asInt(0), result.calls().size());
        return result;
    }

    private volatile boolean thinkingEnabled = true;

    private static final class ThinkingLevelRejected extends RuntimeException {
        ThinkingLevelRejected() {
            super(null, null, false, false);
        }
    }

    // ─── HTTP ────────────────────────────────────────────────────────────────

    private JsonNode post(ObjectNode body, int timeoutSeconds) {
        String payload;
        try {
            payload = mapper.writeValueAsString(body);
        } catch (IOException e) {
            throw new GeminiException("Could not build the model request.", e);
        }

        HttpRequest request = HttpRequest.newBuilder(URI.create(endpoint()))
                .timeout(Duration.ofSeconds(timeoutSeconds))
                .header("Authorization", "Bearer " + accessToken())
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(payload))
                .build();

        GeminiException last = null;
        for (int attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
            try {
                HttpResponse<String> res = http.send(request, HttpResponse.BodyHandlers.ofString());
                int status = res.statusCode();
                if (status == 200) {
                    return mapper.readTree(res.body());
                }
                log.warn("[Assistant] Gemini HTTP {} (attempt {}): {}", status, attempt, truncate(res.body()));
                if (status == 429 || status >= 500) {
                    last = new GeminiException("The AI service is busy right now. Please try again in a moment.");
                    sleep(attempt * 800L);
                    continue;
                }
                if (status == 401 || status == 403) {
                    throw new GeminiException("The AI service rejected the server's credentials. "
                            + "Check Vertex AI access for project " + props.gemini().projectId() + ".");
                }
                if (status == 400 && thinkingEnabled && res.body() != null && res.body().toLowerCase().contains("thinking")) {
                    throw new ThinkingLevelRejected();
                }
                if (status == 404) {
                    throw new GeminiException("The AI model '" + props.gemini().model()
                            + "' was not found for this project/location.");
                }
                throw new GeminiException("The AI service returned an error (HTTP " + status + ").");
            } catch (GeminiException e) {
                throw e;
            } catch (IOException e) {
                log.warn("[Assistant] Gemini call failed (attempt {}): {}", attempt, e.toString());
                last = new GeminiException("Could not reach the AI service.", e);
                sleep(attempt * 800L);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                throw new GeminiException("The request was interrupted.", e);
            }
        }
        throw last != null ? last : new GeminiException("The AI service is unavailable.");
    }

    private String endpoint() {
        AssistantProperties.Gemini g = props.gemini();
        // The "global" location has no regional prefix on the host.
        String host = "global".equals(g.location())
                ? "aiplatform.googleapis.com"
                : g.location() + "-aiplatform.googleapis.com";
        return "https://" + host + "/v1/projects/" + g.projectId() + "/locations/" + g.location()
                + "/publishers/google/models/" + g.model() + ":generateContent";
    }

    private synchronized String accessToken() {
        try {
            if (credentials == null) {
                credentials = GoogleCredentials.getApplicationDefault().createScoped(SCOPE);
            }
            credentials.refreshIfExpired();
            return credentials.getAccessToken().getTokenValue();
        } catch (IOException e) {
            throw new GeminiException("No Google credentials available for the AI service. Locally, run "
                    + "'gcloud auth application-default login'.", e);
        }
    }

    // ─── Response parsing ────────────────────────────────────────────────────

    private Result parse(JsonNode res) {
        JsonNode candidate = res.path("candidates").path(0);
        if (candidate.isMissingNode()) {
            String block = res.path("promptFeedback").path("blockReason").asText("");
            throw new GeminiException(block.isEmpty()
                    ? "The AI service returned no answer."
                    : "The request was blocked by the AI safety filter (" + block + ").");
        }

        ObjectNode modelContent = mapper.createObjectNode();
        modelContent.put("role", "model");
        ArrayNode partsOut = modelContent.putArray("parts");

        StringBuilder text = new StringBuilder();
        List<FunctionCall> calls = new ArrayList<>();

        for (JsonNode part : candidate.path("content").path("parts")) {
            partsOut.add(part);
            if (part.has("functionCall")) {
                JsonNode fc = part.get("functionCall");
                calls.add(new FunctionCall(fc.path("name").asText(), fc.path("args")));
            } else if (part.has("text") && !part.path("thought").asBoolean(false)) {
                text.append(part.get("text").asText());
            }
        }

        if (partsOut.isEmpty()) {
            String reason = candidate.path("finishReason").asText("");
            if ("SAFETY".equals(reason) || "PROHIBITED_CONTENT".equals(reason)) {
                throw new GeminiException("The answer was blocked by the AI safety filter.");
            }
            // An empty turn with MAX_TOKENS etc.: surface a clear message instead of a blank bubble.
            throw new GeminiException("The AI service returned an empty answer. Please rephrase and try again.");
        }

        JsonNode usage = res.path("usageMetadata");
        return new Result(text.toString().trim(), calls, modelContent,
                usage.path("promptTokenCount").asInt(0), usage.path("candidatesTokenCount").asInt(0));
    }

    private static String truncate(String s) {
        return s == null ? "" : (s.length() > 600 ? s.substring(0, 600) + "…" : s);
    }

    private static void sleep(long ms) {
        try {
            Thread.sleep(ms);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }
}

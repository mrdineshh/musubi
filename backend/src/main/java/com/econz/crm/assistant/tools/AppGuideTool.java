package com.econz.crm.assistant.tools;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import lombok.extern.slf4j.Slf4j;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.*;

/**
 * Looks up how-to knowledge about the CRM itself from {@code assistant/app-guide.md}: one "## " section per
 * topic. This is what lets the assistant act as a product guide ("how do I create a deal?").
 */
@Component
@Slf4j
public class AppGuideTool implements AssistantTool {

    private record Section(String title, String body) {}

    private final ObjectMapper mapper;
    private final List<Section> sections = new ArrayList<>();

    public AppGuideTool(ObjectMapper mapper) {
        this.mapper = mapper;
        try {
            String md = new String(new ClassPathResource("assistant/app-guide.md").getInputStream().readAllBytes(), StandardCharsets.UTF_8);
            for (String chunk : md.split("(?m)^## ")) {
                if (chunk.isBlank() || chunk.startsWith("#")) continue;
                int nl = chunk.indexOf('\n');
                sections.add(new Section(chunk.substring(0, nl).trim(), chunk.substring(nl + 1).trim()));
            }
        } catch (IOException e) {
            log.error("[Assistant] Could not load app-guide.md: {}", e.getMessage());
        }
    }

    @Override
    public String name() {
        return "get_app_guide";
    }

    @Override
    public String description() {
        return "Look up how to use the CRM itself: where features live, step-by-step how-tos (create a deal, share a "
                + "record, connect Google, export, saved views, permissions, ...). Use for any 'how do I', 'where is', or "
                + "'what does this page do' question. Pass a short topic, or leave it empty to list all topics. "
                + "Base how-to answers only on this guide and never invent buttons or pages.";
    }

    @Override
    public ObjectNode parameters() {
        return Schemas.object(null, "topic", Schemas.str("Keywords, e.g. 'create deal' or 'share record' (empty = list topics)"));
    }

    @Override
    public JsonNode execute(JsonNode args, ToolContext ctx) {
        String topic = args.path("topic").asText("").trim().toLowerCase();
        ObjectNode out = mapper.createObjectNode();

        if (topic.isEmpty()) {
            ArrayNode titles = out.putArray("topics");
            sections.forEach(s -> titles.add(s.title()));
            return out;
        }

        String[] words = Arrays.stream(topic.split("\\W+")).filter(w -> w.length() > 2).toArray(String[]::new);
        List<Map.Entry<Section, Integer>> scored = new ArrayList<>();
        for (Section s : sections) {
            int score = 0;
            String title = s.title().toLowerCase();
            String body = s.body().toLowerCase();
            for (String w : words) {
                if (title.contains(w)) score += 5;
                if (body.contains(w)) score += 1;
            }
            if (score > 0) scored.add(Map.entry(s, score));
        }
        scored.sort((a, b) -> b.getValue() - a.getValue());

        if (scored.isEmpty()) {
            out.put("found", false);
            out.put("message", "No guide entry matched. Say you are not sure how to do that rather than guessing.");
            ArrayNode titles = out.putArray("topics");
            sections.forEach(s -> titles.add(s.title()));
            return out;
        }

        ArrayNode arr = out.putArray("sections");
        scored.stream().limit(2).forEach(e -> arr.addObject().put("title", e.getKey().title()).put("content", e.getKey().body()));
        ctx.addSource("GUIDE", scored.get(0).getKey().title());
        return out;
    }
}

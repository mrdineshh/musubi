package com.econz.crm.assistant.tools;

import com.econz.crm.assistant.dto.AssistantBlocks;
import com.econz.crm.assistant.dto.AssistantDtos.PageContext;
import com.econz.crm.user.User;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Per-request state shared by the tools of one assistant turn: who is asking, what UI blocks have been
 * produced so far, and the data returned by earlier tool calls (so charts/cards are built from the
 * real rows by reference instead of the model re-typing numbers).
 */
public class ToolContext {

    /** Rows kept from a data tool call so later tools (charts, cards) can reference them. */
    public record StoredResult(String id, String entity, List<String> columns, List<Map<String, Object>> rows) {}

    private final User user;
    private final PageContext page;
    private final AssistantBlocks blocks = new AssistantBlocks();
    private final Map<String, StoredResult> results = new LinkedHashMap<>();

    public ToolContext(User user, PageContext page) {
        this.user = user;
        this.page = page;
    }

    public User user() {
        return user;
    }

    public PageContext page() {
        return page;
    }

    public AssistantBlocks blocks() {
        return blocks;
    }

    public StoredResult store(String entity, List<String> columns, List<Map<String, Object>> rows) {
        String id = "r" + (results.size() + 1);
        StoredResult stored = new StoredResult(id, entity, columns, rows);
        results.put(id, stored);
        return stored;
    }

    public StoredResult result(String id) {
        StoredResult r = results.get(id);
        if (r == null) {
            throw new ToolException("Unknown resultId '" + id + "'. Use a resultId returned by a data tool in this conversation turn.");
        }
        return r;
    }

    public void addSource(String kind, String label) {
        boolean dup = blocks.getSources().stream().anyMatch(s -> s.getKind().equals(kind) && s.getLabel().equals(label));
        if (!dup) {
            blocks.getSources().add(new AssistantBlocks.Source(kind, label));
        }
    }
}

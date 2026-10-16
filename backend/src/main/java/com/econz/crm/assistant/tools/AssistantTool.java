package com.econz.crm.assistant.tools;

import com.econz.crm.user.User;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;

/**
 * A function the model may call. Every tool executes as the logged-in user and must apply that
 * user's permissions and record visibility itself — the model is never trusted with access decisions.
 * Tools are strictly read-only.
 */
public interface AssistantTool {

    String name();

    /** Shown to the model; say when to use the tool and what it returns. */
    String description();

    /** JSON-schema (OBJECT) of the arguments. */
    ObjectNode parameters();

    /** Tools a user can never use are hidden from the model entirely. */
    default boolean isAvailableTo(User user) {
        return true;
    }

    /**
     * @return a JSON-serialisable result the model reads
     * @throws ToolException for a problem the model can fix (bad argument, no permission); the message
     *                       is returned to the model as an error so it can adjust.
     */
    JsonNode execute(JsonNode args, ToolContext ctx);
}

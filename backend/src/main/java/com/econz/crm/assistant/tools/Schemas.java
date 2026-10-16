package com.econz.crm.assistant.tools;

import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.fasterxml.jackson.databind.node.ObjectNode;

import java.util.List;

/** Tiny helpers for writing Gemini function-parameter schemas without noise. */
final class Schemas {

    private static final JsonNodeFactory F = JsonNodeFactory.instance;

    private Schemas() {}

    static ObjectNode object(String[] required, Object... namesAndSchemas) {
        ObjectNode obj = F.objectNode();
        obj.put("type", "OBJECT");
        ObjectNode props = obj.putObject("properties");
        for (int i = 0; i < namesAndSchemas.length; i += 2) {
            props.set((String) namesAndSchemas[i], (ObjectNode) namesAndSchemas[i + 1]);
        }
        if (required != null && required.length > 0) {
            ArrayNode req = obj.putArray("required");
            for (String r : required) req.add(r);
        }
        return obj;
    }

    static ObjectNode str(String description) {
        ObjectNode n = F.objectNode();
        n.put("type", "STRING");
        n.put("description", description);
        return n;
    }

    static ObjectNode enumStr(String description, List<String> values) {
        ObjectNode n = str(description);
        ArrayNode e = n.putArray("enum");
        values.forEach(e::add);
        return n;
    }

    static ObjectNode integer(String description) {
        ObjectNode n = F.objectNode();
        n.put("type", "INTEGER");
        n.put("description", description);
        return n;
    }

    static ObjectNode array(String description, ObjectNode items) {
        ObjectNode n = F.objectNode();
        n.put("type", "ARRAY");
        n.put("description", description);
        n.set("items", items);
        return n;
    }
}

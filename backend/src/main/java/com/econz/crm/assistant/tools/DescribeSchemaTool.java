package com.econz.crm.assistant.tools;

import com.econz.crm.property.CustomProperty;
import com.econz.crm.property.CustomPropertyRepository;
import com.econz.crm.property.EntityType;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.List;

@Component
@RequiredArgsConstructor
public class DescribeSchemaTool implements AssistantTool {

    private final ObjectMapper mapper;
    private final CustomPropertyRepository customProperties;

    /**
     * Field list for the system prompt: the fixed schema plus the organisation's currently active custom
     * properties, so the model can use both without an extra lookup call.
     */
    public String promptSummary() {
        StringBuilder sb = new StringBuilder(QuerySchema.promptSummary());
        StringBuilder custom = new StringBuilder();
        for (EntityType type : EntityType.values()) {
            List<CustomProperty> props = activeProperties(type);
            if (props.isEmpty()) continue;
            custom.append("- ").append(type).append(": ");
            for (int i = 0; i < props.size(); i++) {
                CustomProperty p = props.get(i);
                if (i > 0) custom.append("; ");
                custom.append("custom.").append(p.getInternalName()).append(" (").append(p.getLabel()).append(", ")
                        .append(p.getDataType().name().toLowerCase());
                if (p.getDataType().name().equals("ENUM") && p.getEnumOptions() != null && !p.getEnumOptions().isEmpty()) {
                    custom.append(": ").append(String.join("/", p.getEnumOptions()));
                }
                custom.append(')');
            }
            custom.append('\n');
        }
        if (custom.length() > 0) {
            sb.append("Custom properties (organisation-defined extra fields; use the name exactly as given in filters, select, groupBy and aggregates):\n")
                    .append(custom);
        }
        return sb.toString();
    }

    private List<CustomProperty> activeProperties(EntityType type) {
        try {
            return customProperties.findByEntityTypeAndIsActiveTrueOrderByCreatedAtAsc(type);
        } catch (RuntimeException e) {
            return List.of(); // never let a metadata lookup break the whole assistant
        }
    }

    @Override
    public String name() {
        return "describe_schema";
    }

    @Override
    public String description() {
        return "List the entities and fields that query_records can read, including custom properties, with each field's "
                + "type and meaning. The schema is already in your instructions, so only call this if you are unsure.";
    }

    @Override
    public ObjectNode parameters() {
        return Schemas.object(null,
                "entity", Schemas.enumStr("Limit to one entity (optional)",
                        List.of("DEAL", "COMPANY", "CONTACT", "ACTIVITY", "MEETING", "EMAIL_THREAD")));
    }

    @Override
    public JsonNode execute(JsonNode args, ToolContext ctx) {
        String only = args.path("entity").asText("").trim();
        ObjectNode out = mapper.createObjectNode();
        ArrayNode entities = out.putArray("entities");
        for (QuerySchema.EntitySpec spec : QuerySchema.all()) {
            if (!only.isEmpty() && !spec.key().equalsIgnoreCase(only)) continue;
            ObjectNode e = entities.addObject();
            e.put("entity", spec.key());
            e.put("description", spec.description());
            ArrayNode fields = e.putArray("fields");
            spec.fields().values().forEach(f -> fields.addObject()
                    .put("name", f.name())
                    .put("type", f.kind().name())
                    .put("description", f.description()));
            if (spec.customType() != null) {
                ArrayNode cf = e.putArray("customProperties");
                for (CustomProperty p : activeProperties(spec.customType())) {
                    ObjectNode c = cf.addObject();
                    c.put("name", "custom." + p.getInternalName());
                    c.put("label", p.getLabel());
                    c.put("type", p.getDataType().name());
                    if (p.getEnumOptions() != null && !p.getEnumOptions().isEmpty()) {
                        c.set("options", mapper.valueToTree(p.getEnumOptions()));
                    }
                }
            }
        }
        out.put("dateBuckets", "DATE/DATETIME fields can be grouped by day, week, month, quarter or year.");
        return out;
    }
}

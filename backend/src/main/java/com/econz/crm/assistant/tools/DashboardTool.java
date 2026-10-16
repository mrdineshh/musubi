package com.econz.crm.assistant.tools;

import com.econz.crm.dashboard.DashboardService;
import com.econz.crm.dashboard.dto.DashboardResponse;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.time.LocalDate;

@Component
@RequiredArgsConstructor
public class DashboardTool implements AssistantTool {

    private final DashboardService dashboardService;
    private final ObjectMapper mapper;

    @Override
    public String name() {
        return "get_dashboard";
    }

    @Override
    public String description() {
        return "Get the same KPIs and chart data the user sees on the Dashboard page (deal pipeline by stage, "
                + "activities by type and over time, record creation trends, and so on), scoped to the user's role and "
                + "visibility. Good for broad 'how are we doing' questions. Optional date range.";
    }

    @Override
    public ObjectNode parameters() {
        return Schemas.object(null,
                "from", Schemas.str("Start date YYYY-MM-DD (optional)"),
                "to", Schemas.str("End date YYYY-MM-DD (optional)"));
    }

    @Override
    public JsonNode execute(JsonNode args, ToolContext ctx) {
        LocalDate from = parse(args, "from");
        LocalDate to = parse(args, "to");
        DashboardResponse res = dashboardService.getDashboardData(from, to, ctx.user());
        ctx.addSource("DASHBOARD", "Dashboard data");
        return mapper.valueToTree(res);
    }

    private static LocalDate parse(JsonNode args, String name) {
        String v = args.path(name).asText("").trim();
        if (v.isEmpty()) return null;
        try {
            return LocalDate.parse(v);
        } catch (RuntimeException e) {
            throw new ToolException(name + " must be YYYY-MM-DD, got '" + v + "'.");
        }
    }
}

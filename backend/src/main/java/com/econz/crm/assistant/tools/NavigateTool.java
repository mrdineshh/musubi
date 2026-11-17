package com.econz.crm.assistant.tools;

import com.econz.crm.assistant.dto.AssistantBlocks;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * Adds a "go to this page" button to the reply. Only routes that exist in the app and that the current user
 * could reach through the sidebar are accepted, so the model can neither invent pages nor point a user at a
 * screen they have no access to.
 */
@Component
@RequiredArgsConstructor
public class NavigateTool implements AssistantTool {

    private static final Pattern UUID_RE = Pattern.compile("[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}");

    /** route → any-of permissions (null = everyone, "ADMIN" = admin role). Mirrors the sidebar rules. */
    private static final Map<String, List<String>> STATIC_ROUTES = new LinkedHashMap<>();

    static {
        STATIC_ROUTES.put("/dashboard", List.of("dashboard.view"));
        STATIC_ROUTES.put("/contacts", List.of("contact.view"));
        STATIC_ROUTES.put("/companies", List.of("company.view"));
        STATIC_ROUTES.put("/deals", List.of("deal.view"));
        STATIC_ROUTES.put("/teams", List.of("team.view", "ADMIN"));
        STATIC_ROUTES.put("/campaigns", List.of("campaign.view"));
        STATIC_ROUTES.put("/contracts", List.of("contract.view"));
        STATIC_ROUTES.put("/contracts/orders", List.of("contract.view"));
        STATIC_ROUTES.put("/contracts/ndas", List.of("contract.view"));
        STATIC_ROUTES.put("/contracts/board", List.of("contract.view"));
        STATIC_ROUTES.put("/contracts/documents", List.of("contract.view"));
        STATIC_ROUTES.put("/contracts/new", List.of("contract.create"));
        STATIC_ROUTES.put("/contracts/settings", List.of("contract.manage", "ADMIN"));
        STATIC_ROUTES.put("/contracts/templates", List.of("contract.manage"));
        STATIC_ROUTES.put("/support/tickets", null);
        STATIC_ROUTES.put("/reports", List.of("report.view"));
        STATIC_ROUTES.put("/bugs", List.of("bug.manage"));
        STATIC_ROUTES.put("/profile", null);
        STATIC_ROUTES.put("/admin/users", List.of("user.view", "ADMIN"));
        STATIC_ROUTES.put("/admin/permissions", List.of("permission.manage", "role.manage", "role.view"));
        STATIC_ROUTES.put("/admin/visibility", List.of("visibility.configure", "ADMIN"));
        STATIC_ROUTES.put("/admin/ownership-reassignment", List.of("company.assign_owner", "ADMIN"));
        STATIC_ROUTES.put("/admin/audit-logs", List.of("audit.view"));
        STATIC_ROUTES.put("/admin/properties", List.of("property.view", "property.manage"));
    }

    private static final Map<String, String> DETAIL_PERMISSION = Map.of(
            "deals", "deal.view", "companies", "company.view", "contacts", "contact.view", "campaigns", "campaign.view",
            "contracts", "contract.view");

    private final RbacService rbac;
    private final ObjectMapper mapper;

    @Override
    public String name() {
        return "navigate";
    }

    @Override
    public String description() {
        return "Add a button that takes the user to a page in the CRM. Valid routes: "
                + String.join(", ", STATIC_ROUTES.keySet())
                + ", and record pages /deals/{id}, /companies/{id}, /contacts/{id}, /campaigns/{id} (id from query_records) and /contracts/{id} (id from query_contracts). "
                + "Use when the user asks to go somewhere or after explaining how to do something on a page. "
                + "Fails if the user may not open that page - then explain they lack access.";
    }

    @Override
    public ObjectNode parameters() {
        return Schemas.object(new String[]{"route", "label"},
                "route", Schemas.str("In-app route, e.g. /deals or /deals/3f2a..."),
                "label", Schemas.str("Button text, e.g. Open Deals"));
    }

    @Override
    public JsonNode execute(JsonNode args, ToolContext ctx) {
        String route = args.path("route").asText("").trim();
        if (route.length() > 1 && route.endsWith("/")) route = route.substring(0, route.length() - 1);
        String label = args.path("label").asText("").trim();
        if (label.isEmpty()) label = "Open page";

        if (STATIC_ROUTES.containsKey(route)) {
            requireAccess(ctx.user(), STATIC_ROUTES.get(route), route);
            // Same rules as the route guards: Support is not for Marketing or RevOps, Teams not for Marketing
            boolean marketing = rbac.isMarketing(ctx.user()), revops = rbac.isRevOps(ctx.user()) || rbac.isRevOpsAdmin(ctx.user());
            if ((route.startsWith("/support") && (marketing || revops)) || (route.equals("/teams") && marketing)) {
                throw new ToolException("The current user does not have access to " + route + ".");
            }
        } else {
            String[] seg = route.split("/");
            boolean detail = seg.length == 3 && seg[0].isEmpty() && DETAIL_PERMISSION.containsKey(seg[1]) && UUID_RE.matcher(seg[2]).matches();
            if (!detail) {
                throw new ToolException("'" + route + "' is not a valid route. Valid: " + STATIC_ROUTES.keySet()
                        + " or /deals|/companies|/contacts|/campaigns|/contracts + /{record-uuid}.");
            }
            requireAccess(ctx.user(), List.of(DETAIL_PERMISSION.get(seg[1])), route);
        }

        ctx.blocks().getActions().add(new AssistantBlocks.Action("NAVIGATE", label, route));
        ObjectNode out = mapper.createObjectNode();
        out.put("ok", true);
        out.put("route", route);
        return out;
    }

    private void requireAccess(User user, List<String> anyOf, String route) {
        if (anyOf == null) return;
        for (String p : anyOf) {
            if ("ADMIN".equals(p) ? rbac.isAdmin(user) : rbac.hasPermission(user, p)) return;
        }
        throw new ToolException("The current user does not have access to " + route + ".");
    }
}

package com.econz.crm.assistant.tools;

import com.econz.crm.rbac.RbacService;
import com.econz.crm.report.ReportService;
import com.econz.crm.report.dto.ReportFilterRequest;
import com.econz.crm.report.dto.ReportResponse;
import com.econz.crm.report.dto.ReportRow;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.time.LocalDate;
import java.util.*;

/** The predefined CRM reports, exposed to the model as two tools: a catalogue and an executor. */
public final class ReportTools {

    private ReportTools() {}

    /** key → what it shows. Mirrors the keys handled by ReportQueryService. */
    static final Map<String, String> REPORTS = new LinkedHashMap<>();

    static {
        REPORTS.put("companies-by-industry", "Company count per industry");
        REPORTS.put("companies-by-lifecycle-stage", "Company count per lifecycle stage");
        REPORTS.put("companies-by-company-type", "Company count per company type");
        REPORTS.put("companies-by-industry-lifecycle", "Companies by industry and lifecycle stage");
        REPORTS.put("companies-created-over-time", "Companies created over time");
        REPORTS.put("companies-by-owner", "Company count per owner");
        REPORTS.put("contacts-by-lifecycle-stage", "Contact count per lifecycle stage");
        REPORTS.put("contacts-by-lead-status", "Contact count per lead status");
        REPORTS.put("contacts-by-company", "Contact count per company");
        REPORTS.put("contacts-created-over-time", "Contacts created over time");
        REPORTS.put("contacts-by-owner", "Contact count per owner");
        REPORTS.put("deal-pipeline", "Deal-by-deal pipeline listing (stage, amount, owner, close date)");
        REPORTS.put("deals-by-stage", "Deal count and value per stage");
        REPORTS.put("deals-by-owner", "Deal count and value per owner");
        REPORTS.put("open-vs-closed-deals", "Open versus closed deals");
        REPORTS.put("deals-created-over-time", "Deal value created over time");
        REPORTS.put("activities-by-type", "Activity count per type (note, call, email, task, meeting)");
        REPORTS.put("activities-by-user", "Activity count per user");
        REPORTS.put("activities-over-time", "Activities over time");
        REPORTS.put("tasks-by-status", "Task count per status");
        REPORTS.put("calls-over-time", "Calls over time");
        REPORTS.put("emails-over-time", "Emails over time");
        REPORTS.put("sent-vs-received-emails", "Sent versus received emails");
        REPORTS.put("email-activity-over-time", "Email activity over time");
        REPORTS.put("email-activity-by-user", "Email activity per user");
        REPORTS.put("email-threads", "Email threads listing");
        REPORTS.put("email-activity-by-crm-record", "Email activity per CRM record");
    }

    @Component
    public static class ListReports implements AssistantTool {

        @Override
        public String name() {
            return "list_reports";
        }

        @Override
        public String description() {
            return "List the predefined CRM reports that run_report can execute, with a one-line description each. "
                    + "Prefer a predefined report when one matches the question exactly; otherwise use query_records.";
        }

        @Override
        public ObjectNode parameters() {
            return Schemas.object(null);
        }

        @Override
        public JsonNode execute(JsonNode args, ToolContext ctx) {
            ObjectNode out = new ObjectMapper().createObjectNode();
            ArrayNode arr = out.putArray("reports");
            REPORTS.forEach((k, v) -> arr.addObject().put("reportKey", k).put("description", v));
            return out;
        }
    }

    @Component
    @RequiredArgsConstructor
    public static class RunReport implements AssistantTool {

        private final ReportService reportService;
        private final RbacService rbac;
        private final ObjectMapper mapper;

        @Override
        public String name() {
            return "run_report";
        }

        @Override
        public String description() {
            return "Run one predefined CRM report (see list_reports) for the current user. Results respect the user's "
                    + "record visibility. Returns headers, up to 100 rows, and aggregate totals computed over the whole "
                    + "filtered set. Returns a resultId usable with render_chart.";
        }

        @Override
        public boolean isAvailableTo(com.econz.crm.user.User user) {
            return rbac.hasPermission(user, "report.view");
        }

        @Override
        public ObjectNode parameters() {
            return Schemas.object(new String[]{"reportKey"},
                    "reportKey", Schemas.enumStr("Which report to run", new ArrayList<>(REPORTS.keySet())),
                    "dateFrom", Schemas.str("Start date, YYYY-MM-DD (optional)"),
                    "dateTo", Schemas.str("End date, YYYY-MM-DD (optional)"),
                    "stage", Schemas.str("Deal stage filter (optional)"),
                    "industry", Schemas.str("Industry filter (optional)"),
                    "lifecycleStage", Schemas.str("Lifecycle stage filter (optional)"),
                    "leadStatus", Schemas.str("Lead status filter (optional)"),
                    "companyType", Schemas.str("Company type filter (optional)"),
                    "activityType", Schemas.str("Activity type filter, e.g. CALL (optional)"),
                    "status", Schemas.str("Status filter, e.g. for tasks (optional)"),
                    "direction", Schemas.str("Email direction filter (optional)"));
        }

        @Override
        public JsonNode execute(JsonNode args, ToolContext ctx) {
            rbac.requirePermission(ctx.user(), "report.view");
            String key = args.path("reportKey").asText("");
            if (!REPORTS.containsKey(key)) {
                throw new ToolException("Unknown reportKey '" + key + "'. Call list_reports for valid keys.");
            }

            ReportFilterRequest req = ReportFilterRequest.builder()
                    .reportKey(key)
                    .page(0)
                    .size(100)
                    .dateFrom(date(args, "dateFrom"))
                    .dateTo(date(args, "dateTo"))
                    .stage(text(args, "stage"))
                    .industry(text(args, "industry"))
                    .lifecycleStage(text(args, "lifecycleStage"))
                    .leadStatus(text(args, "leadStatus"))
                    .companyType(text(args, "companyType"))
                    .activityType(text(args, "activityType"))
                    .status(text(args, "status"))
                    .direction(text(args, "direction"))
                    .build();

            ReportResponse res;
            try {
                res = reportService.getPredefinedReport(req, ctx.user());
            } catch (IllegalArgumentException e) {
                throw new ToolException("The report could not run: " + e.getMessage());
            }

            List<Map<String, Object>> rows = new ArrayList<>();
            for (ReportRow r : res.getRows()) rows.add(new LinkedHashMap<>(r.getColumns()));
            ToolContext.StoredResult stored = ctx.store("REPORT", res.getHeaders(), rows);

            ObjectNode out = mapper.createObjectNode();
            out.put("resultId", stored.id());
            out.put("report", key);
            out.set("headers", mapper.valueToTree(res.getHeaders()));
            out.set("rows", mapper.valueToTree(rows));
            out.put("totalRows", res.getTotalElements());
            if (res.getTotalElements() > rows.size()) {
                out.put("note", "Only the first " + rows.size() + " of " + res.getTotalElements() + " rows are shown; aggregates cover all rows.");
            }
            out.set("aggregates", mapper.valueToTree(res.getAggregates()));

            ctx.addSource("REPORT", key.replace('-', ' '));
            return out;
        }

        private static String text(JsonNode args, String name) {
            String v = args.path(name).asText("").trim();
            return v.isEmpty() ? null : v;
        }

        private static LocalDate date(JsonNode args, String name) {
            String v = text(args, name);
            if (v == null) return null;
            try {
                return LocalDate.parse(v);
            } catch (RuntimeException e) {
                throw new ToolException(name + " must be YYYY-MM-DD, got '" + v + "'.");
            }
        }
    }
}

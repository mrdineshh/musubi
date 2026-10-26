package com.econz.crm.assistant.tools;

import com.econz.crm.assistant.tools.ToolContext.StoredResult;
import com.econz.crm.campaign.CampaignAccessGuard;
import com.econz.crm.campaign.CampaignDtos.CampaignAnalytics;
import com.econz.crm.campaign.CampaignDtos.CampaignView;
import com.econz.crm.campaign.CampaignDtos.EmailAnalysis;
import com.econz.crm.campaign.CampaignDtos.EmailRecipient;
import com.econz.crm.campaign.CampaignDtos.RecipientEngagement;
import com.econz.crm.campaign.CampaignService;
import com.econz.crm.common.exception.ResourceNotFoundException;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * How one email campaign performed, and who did what. It reads through the same services as the Campaigns pages, so a
 * user gets exactly what they could see there: a campaign outside their visibility is "not found", and contacts they
 * may not view are left out of people lists.
 */
@Component
@RequiredArgsConstructor
public class CampaignInsightsTool implements AssistantTool {

    private static final int PEOPLE_LIMIT = 25;
    private static final List<String> SEGMENTS = List.of("replied", "clicked", "opened", "notOpened", "unsubscribed", "failed");

    private final CampaignAccessGuard guard;
    private final CampaignService campaigns;
    private final RbacService rbac;
    private final ObjectMapper mapper;

    @Override
    public String name() {
        return "campaign_insights";
    }

    @Override
    public String description() {
        return "Results of ONE email campaign: audience size, emails sent, opened, clicked, replied and unsubscribed (counted per "
                + "recipient) with rates, journey progress, figures for each email and the most clicked links. Optionally lists the "
                + "people who did something: set segment to replied, clicked, opened, notOpened, unsubscribed or failed, and emailId "
                + "to look at a single email. Find the campaignId with query_records on CAMPAIGN (or use the id of the campaign page "
                + "the user is on). Opens are approximate (mail apps can load the tracking image themselves; a click counts as an "
                + "open) and bounces are not tracked. Returns a resultId (per-email figures) usable with render_chart "
                + "(label column: email, value columns: sent, opened, clicked, replied).";
    }

    @Override
    public ObjectNode parameters() {
        return Schemas.object(new String[]{"campaignId"},
                "campaignId", Schemas.str("The campaign's id (UUID)"),
                "emailId", Schemas.str("Optional: restrict the people list to one email of the campaign (id from the per-email list in an earlier result)"),
                "segment", Schemas.enumStr("Optional: also list up to 25 people in this group", SEGMENTS));
    }

    @Override
    public boolean isAvailableTo(User user) {
        return rbac.hasPermission(user, "campaign.view");
    }

    @Override
    public JsonNode execute(JsonNode args, ToolContext ctx) {
        User user = ctx.user();
        if (!rbac.hasPermission(user, "campaign.view")) {
            throw new ToolException("The current user does not have access to campaigns.");
        }
        UUID id = uuid(args.path("campaignId").asText(""), "campaignId");
        String segment = args.path("segment").asText("").trim();
        if (!segment.isEmpty() && !SEGMENTS.contains(segment)) {
            throw new ToolException("segment must be one of " + SEGMENTS + ".");
        }
        String emailRaw = args.path("emailId").asText("").trim();
        UUID emailId = emailRaw.isEmpty() ? null : uuid(emailRaw, "emailId");

        CampaignView view;
        CampaignAnalytics analytics;
        try {
            guard.requireView(user, id);
            view = campaigns.get(id, user);
            analytics = campaigns.analytics(id);
        } catch (ResourceNotFoundException e) {
            throw new ToolException("No campaign with that id is visible to this user.");
        }

        ObjectNode out = mapper.createObjectNode();
        ObjectNode c = out.putObject("campaign");
        c.put("id", view.id().toString());
        c.put("name", view.name());
        c.put("status", view.status().name());
        c.put("owner", view.ownerName());
        if (view.goal() != null) c.put("goal", view.goal());
        if (view.startDate() != null) c.put("startDate", view.startDate().toString());
        if (view.endDate() != null) c.put("endDate", view.endDate().toString());
        c.put("audience", view.contactCount());
        c.put("emails", view.emailCount());
        c.put("journeySteps", view.journeySteps());
        if (view.journeySteps() > 0 && view.contactCount() > 0) {
            c.put("journeyContactsFinished", view.journeyFinished());
            c.put("journeyProgressPercent", Math.round(100.0 * view.journeyFinished() / view.contactCount()));
        }

        ObjectNode t = out.putObject("totals");
        t.put("sent", analytics.sent());
        t.put("waitingToSend", analytics.queued());
        t.put("failed", analytics.failed());
        t.put("skipped", analytics.skipped());
        t.put("opened", analytics.opened());
        t.put("clicked", analytics.clicked());
        t.put("replied", analytics.replied());
        t.put("unsubscribed", analytics.unsubscribed());
        rate(t, "openRate", analytics.openRate());
        rate(t, "clickRate", analytics.clickRate());
        rate(t, "replyRate", analytics.replyRate());
        t.put("note", "Counted per recipient. Rates are of emails sent. Opened includes people who clicked.");

        if (analytics.journey() != null) {
            ObjectNode j = out.putObject("journey");
            j.put("inProgress", analytics.journey().active() + analytics.journey().pending());
            j.put("completed", analytics.journey().completed());
            j.put("leftEarly", analytics.journey().exited());
            ObjectNode reasons = j.putObject("leftEarlyReasons");
            analytics.journey().exitReasons().forEach(reasons::put);
        }

        ArrayNode perEmail = out.putArray("perEmail");
        List<Map<String, Object>> rows = new ArrayList<>();
        analytics.emails().forEach(e -> {
            ObjectNode n = perEmail.addObject();
            n.put("emailId", e.emailId().toString());
            n.put("email", e.name());
            n.put("sent", e.sent());
            n.put("opened", e.opened());
            n.put("clicked", e.clicked());
            n.put("replied", e.replied());
            n.put("failed", e.failed());
            rate(n, "openRate", e.openRate());
            rate(n, "clickRate", e.clickRate());
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("email", e.name());
            row.put("sent", e.sent());
            row.put("opened", e.opened());
            row.put("clicked", e.clicked());
            row.put("replied", e.replied());
            rows.add(row);
        });
        if (!rows.isEmpty()) {
            StoredResult stored = ctx.store("CAMPAIGN_EMAILS", List.of("email", "sent", "opened", "clicked", "replied"), rows);
            out.put("resultId", stored.id());
        }

        ArrayNode links = out.putArray("mostClickedLinks");
        analytics.topLinks().stream().limit(5).forEach(l -> {
            ObjectNode n = links.addObject();
            n.put("url", l.url());
            n.put("people", l.uniqueClicks());
            n.put("clicks", l.totalClicks());
        });

        if (!segment.isEmpty()) {
            addPeople(out, id, emailId, segment, user);
        }

        ctx.addSource("CAMPAIGN", view.name());
        return out;
    }

    private void addPeople(ObjectNode out, UUID campaignId, UUID emailId, String segment, User user) {
        List<ObjectNode> people = new ArrayList<>();
        if (emailId != null) {
            EmailAnalysis a;
            try {
                a = campaigns.emailAnalysis(campaignId, emailId, user);
            } catch (ResourceNotFoundException e) {
                throw new ToolException("That email does not belong to this campaign.");
            }
            out.put("peopleOfEmail", a.name());
            for (EmailRecipient r : a.recipients()) {
                if (r.restricted() || !inSegment(segment, r.opened(), r.clicked(), r.replied(), r.unsubscribed(),
                        "FAILED".equals(r.status()) || "SKIPPED".equals(r.status()), "SENT".equals(r.status()))) continue;
                ObjectNode n = mapper.createObjectNode();
                n.put("name", r.name());
                n.put("email", r.email());
                if (r.companyName() != null) n.put("company", r.companyName());
                n.put("status", r.status());
                n.put("opened", r.opened());
                n.put("clicked", r.clicked());
                n.put("replied", r.replied());
                n.put("unsubscribed", r.unsubscribed());
                people.add(n);
            }
        } else {
            for (RecipientEngagement r : campaigns.people(campaignId, user)) {
                if (r.restricted() || !inSegment(segment, r.opened() > 0, r.clicked() > 0, r.replied(), r.unsubscribed(),
                        r.failed(), r.emailsSent() > 0)) continue;
                ObjectNode n = mapper.createObjectNode();
                n.put("name", r.name());
                n.put("email", r.email());
                if (r.companyName() != null) n.put("company", r.companyName());
                n.put("emailsReceived", r.emailsSent());
                n.put("opened", r.opened() > 0);
                n.put("clicked", r.clicked() > 0);
                n.put("replied", r.replied());
                n.put("unsubscribed", r.unsubscribed());
                if (!r.clickedLinks().isEmpty()) n.put("clickedLink", r.clickedLinks().get(0));
                people.add(n);
            }
        }
        out.put("segment", segment);
        out.put("peopleInSegment", people.size());
        ArrayNode list = out.putArray("people");
        people.stream().limit(PEOPLE_LIMIT).forEach(list::add);
        if (people.size() > PEOPLE_LIMIT) out.put("peopleNote", "Showing the first " + PEOPLE_LIMIT + " of " + people.size() + ".");
        out.put("peopleHiddenNote", "Contacts this user may not view are not listed.");
    }

    private static boolean inSegment(String segment, boolean opened, boolean clicked, boolean replied, boolean unsubscribed,
                                     boolean failed, boolean sent) {
        return switch (segment) {
            case "replied" -> replied;
            case "clicked" -> clicked;
            case "opened" -> opened || replied;
            case "notOpened" -> sent && !opened && !replied;
            case "unsubscribed" -> unsubscribed;
            case "failed" -> failed;
            default -> true;
        };
    }

    private static void rate(ObjectNode n, String key, Double value) {
        if (value != null) n.put(key, Math.round(value * 1000) / 10.0);
    }

    private static UUID uuid(String raw, String field) {
        try {
            return UUID.fromString(raw.trim());
        } catch (RuntimeException e) {
            throw new ToolException(field + " must be a UUID, got '" + raw + "'. Find it with query_records on CAMPAIGN.");
        }
    }
}

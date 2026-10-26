package com.econz.crm.assistant.tools;

import com.econz.crm.activity.Activity;
import com.econz.crm.campaign.Campaign;
import com.econz.crm.company.Company;
import com.econz.crm.contact.Contact;
import com.econz.crm.deal.Deal;
import com.econz.crm.email.EmailThread;
import com.econz.crm.meeting.Meeting;
import com.econz.crm.property.EntityType;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * The whitelist of entities and fields the model may query. Anything not listed here cannot be read by
 * the assistant: free-text bodies, email content, meeting descriptions, tokens and similar are deliberately absent.
 * Adding a field here is all that is needed to make it queryable. Custom properties are resolved at query time
 * (see {@code QueryRecordsTool}) and addressed as {@code custom.<internalName>}.
 */
final class QuerySchema {

    enum Kind { STRING, NUMBER, DATE, DATETIME, ENUM, UUID, BOOLEAN }

    /**
     * @param path               one segment for a column on the entity, more for a column reached through to-one
     *                           associations (e.g. {@code activity, createdBy, name}); null for custom/related fields
     * @param customPropertyId   set for a custom-property field: the value is read from custom_property_values
     * @param customColumn       which value column holds it (valueText, valueNumber, ...)
     * @param related            filter-only pseudo field: "is associated with the record with this id"
     */
    record Field(String name, String[] path, Kind kind, String description,
                 UUID customPropertyId, String customColumn, boolean related) {

        boolean isCustom() {
            return customPropertyId != null;
        }
    }

    /** @param customType non-null when the entity supports custom properties */
    record EntitySpec(String key, Class<?> type, String permission, String description,
                      Map<String, Field> fields, List<String> defaultColumns, String defaultSort, EntityType customType) {}

    private static final Map<String, EntitySpec> ENTITIES = new LinkedHashMap<>();

    static EntitySpec entity(String key) {
        EntitySpec spec = key == null ? null : ENTITIES.get(key.trim().toUpperCase());
        if (spec == null) {
            throw new ToolException("Unknown entity '" + key + "'. Valid entities: " + ENTITIES.keySet());
        }
        return spec;
    }

    static Iterable<EntitySpec> all() {
        return ENTITIES.values();
    }

    /** A custom-property field, built on demand from a property definition. */
    static Field custom(String internalName, UUID propertyId, String column, Kind kind, String description) {
        return new Field("custom." + internalName, null, kind, description, propertyId, column, false);
    }

    /** Compact field list for the system prompt, so the model needs no extra call to learn the schema. */
    static String promptSummary() {
        StringBuilder sb = new StringBuilder();
        for (EntitySpec spec : ENTITIES.values()) {
            sb.append("- ").append(spec.key()).append(" (").append(spec.description()).append(")\n  fields: ");
            boolean first = true;
            for (Field f : spec.fields().values()) {
                if (!first) sb.append(", ");
                first = false;
                sb.append(f.name());
                if (f.related()) sb.append(":uuid(filter only)");
                else if (f.kind() != Kind.STRING) sb.append(':').append(f.kind().name().toLowerCase());
            }
            sb.append('\n');
        }
        return sb.toString();
    }

    // ─── Builders ────────────────────────────────────────────────────────────

    private static Field f(String name, Kind kind, String desc) {
        return new Field(name, new String[]{name}, kind, desc, null, null, false);
    }

    /** A column on an associated record, reached through one or more to-one associations. */
    private static Field j(String name, Kind kind, String desc, String... path) {
        return new Field(name, path, kind, desc, null, null, false);
    }

    private static Field related(String what) {
        return new Field("relatedRecordId", null, Kind.UUID,
                "Filter only (op eq): only " + what + " associated with the deal, company or contact having this id",
                null, null, true);
    }

    private static void register(String key, Class<?> type, String permission, String description, String defaultSort,
                                 EntityType customType, List<String> defaultColumns, Field... fields) {
        Map<String, Field> map = new LinkedHashMap<>();
        for (Field fld : fields) map.put(fld.name(), fld);
        ENTITIES.put(key, new EntitySpec(key, type, permission, description, map, new ArrayList<>(defaultColumns), defaultSort, customType));
    }

    static {
        register("DEAL", Deal.class, "deal.view",
                "Sales deals/opportunities.", "createdAt", EntityType.DEAL,
                List.of("id", "dealName", "companyName", "dealStage", "amount", "currency", "closeDate", "owner"),
                f("id", Kind.UUID, "Deal id"),
                f("dealName", Kind.STRING, "Deal name"),
                f("amount", Kind.NUMBER, "Deal amount in `currency`"),
                f("topLine", Kind.NUMBER, "Top line (gross value) of the deal"),
                f("bottomLine", Kind.NUMBER, "Bottom line (margin) of the deal"),
                f("currency", Kind.STRING, "Currency code of the amounts. Amounts in different currencies must not be summed together"),
                f("pipeline", Kind.STRING, "Pipeline name"),
                f("dealStage", Kind.STRING, "Current stage (free text; group by it to see the values in use)"),
                f("dealType", Kind.STRING, "Deal type"),
                f("closeDate", Kind.DATE, "Expected/actual close date"),
                f("createdAt", Kind.DATETIME, "When the deal was created"),
                f("updatedAt", Kind.DATETIME, "When the deal was last updated"),
                j("owner", Kind.STRING, "Deal owner's name", "dealOwner", "name"),
                j("ownerEmail", Kind.STRING, "Deal owner's email", "dealOwner", "email"),
                j("companyName", Kind.STRING, "Name of the associated company", "company", "companyName"),
                j("companyIndustry", Kind.STRING, "Industry of the associated company", "company", "industry"),
                j("createdBy", Kind.STRING, "Name of the user who created the deal", "createdBy", "name"),
                j("team", Kind.STRING, "Assigned team name", "assignedTeam", "name"));

        register("COMPANY", Company.class, "company.view",
                "Companies / accounts.", "createdAt", EntityType.COMPANY,
                List.of("id", "companyName", "industry", "lifecycleStage", "companyType", "city", "owner"),
                f("id", Kind.UUID, "Company id"),
                f("companyName", Kind.STRING, "Company name"),
                f("domain", Kind.STRING, "Web domain"),
                f("industry", Kind.STRING, "Industry"),
                f("numberOfEmployees", Kind.NUMBER, "Employee count"),
                f("annualRevenue", Kind.NUMBER, "Annual revenue"),
                f("city", Kind.STRING, "City"),
                f("stateRegion", Kind.STRING, "State / region"),
                f("countryRegion", Kind.STRING, "Country / region"),
                f("companyType", Kind.STRING, "Company type"),
                f("lifecycleStage", Kind.STRING, "Lifecycle stage"),
                f("lastContacted", Kind.DATETIME, "When the company was last contacted"),
                f("createdAt", Kind.DATETIME, "When the company was created"),
                j("owner", Kind.STRING, "Owner's name", "owner", "name"),
                j("createdBy", Kind.STRING, "Name of the user who created the company", "createdBy", "name"),
                j("team", Kind.STRING, "Assigned team name", "assignedTeam", "name"));

        register("CONTACT", Contact.class, "contact.view",
                "Contacts / people at companies.", "createdAt", EntityType.CONTACT,
                List.of("id", "firstName", "lastName", "email", "jobTitle", "companyName", "lifecycleStage", "leadStatus", "owner"),
                f("id", Kind.UUID, "Contact id"),
                f("firstName", Kind.STRING, "First name"),
                f("lastName", Kind.STRING, "Last name"),
                f("email", Kind.STRING, "Email"),
                f("phone", Kind.STRING, "Phone"),
                f("jobTitle", Kind.STRING, "Job title"),
                f("lifecycleStage", Kind.STRING, "Lifecycle stage"),
                f("leadStatus", Kind.STRING, "Lead status"),
                f("city", Kind.STRING, "City"),
                f("country", Kind.STRING, "Country"),
                f("createdAt", Kind.DATETIME, "When the contact was created"),
                j("companyName", Kind.STRING, "Name of the contact's company", "company", "companyName"),
                j("companyIndustry", Kind.STRING, "Industry of the contact's company", "company", "industry"),
                j("owner", Kind.STRING, "Owner's name", "owner", "name"),
                j("createdBy", Kind.STRING, "Name of the user who created the contact", "createdBy", "name"),
                j("team", Kind.STRING, "Assigned team name", "assignedTeam", "name"));

        register("CAMPAIGN", Campaign.class, "campaign.view",
                "Email campaigns. A user sees the campaigns their visibility settings allow (admins see all). Engagement figures "
                        + "(sent, opened, clicked, replied, unsubscribed) are not columns here: use campaign_insights for those.",
                "createdAt", null,
                List.of("id", "name", "status", "owner", "startDate", "endDate", "goal"),
                f("id", Kind.UUID, "Campaign id"),
                f("name", Kind.STRING, "Campaign name"),
                f("status", Kind.ENUM, "DRAFT, SCHEDULED, ACTIVE (running), PAUSED, COMPLETED or ARCHIVED"),
                f("goal", Kind.STRING, "The campaign's goal"),
                f("startDate", Kind.DATE, "Planned start date"),
                f("endDate", Kind.DATE, "Planned end date"),
                f("createdAt", Kind.DATETIME, "When the campaign was created"),
                f("updatedAt", Kind.DATETIME, "When the campaign was last changed"),
                j("owner", Kind.STRING, "Owner's name (also the sender of the campaign emails)", "owner", "name"),
                j("createdBy", Kind.STRING, "Name of the user who created the campaign", "createdBy", "name"));

        register("ACTIVITY", Activity.class, "activity.view",
                "Logged activities: notes, calls, emails, tasks, meetings. A user sees an activity only if it is linked to a deal, "
                        + "company or contact they may act on (admins see all). Note and email bodies are not available.",
                "activityDate", null,
                List.of("id", "activityType", "subject", "activityDate", "status", "outcome", "createdBy"),
                f("id", Kind.UUID, "Activity id"),
                f("activityType", Kind.ENUM, "NOTE, CALL, EMAIL, TASK or MEETING"),
                f("subject", Kind.STRING, "Subject / title"),
                f("activityDate", Kind.DATETIME, "When the activity happened or is due"),
                f("status", Kind.STRING, "Status (mainly for tasks)"),
                f("priority", Kind.STRING, "Priority (mainly for tasks)"),
                f("outcome", Kind.STRING, "Outcome (mainly for calls)"),
                f("direction", Kind.STRING, "Direction (calls/emails)"),
                f("durationSeconds", Kind.NUMBER, "Call duration in seconds"),
                f("createdAt", Kind.DATETIME, "When the activity was logged"),
                j("createdBy", Kind.STRING, "Name of the user who logged it", "createdBy", "name"),
                related("activities"));

        register("MEETING", Meeting.class, "activity.view",
                "Calendar meetings (CRM and Google Calendar). A user sees a meeting only if it is linked to a deal, company or "
                        + "contact they may act on (admins see all). Deleted meetings are excluded; cancelled ones are included, so "
                        + "filter status or outcome when only held meetings matter. Times are stored in UTC.",
                "startTime", null,
                List.of("id", "title", "startTime", "endTime", "status", "outcome", "locationType", "loggedBy"),
                f("id", Kind.UUID, "Meeting id"),
                f("title", Kind.STRING, "Meeting title"),
                f("startTime", Kind.DATETIME, "Start time (UTC)"),
                f("endTime", Kind.DATETIME, "End time (UTC)"),
                f("location", Kind.STRING, "Location text"),
                f("locationType", Kind.ENUM, "PHYSICAL, GOOGLE_MEET, PHONE ..."),
                f("status", Kind.ENUM, "Calendar status: CONFIRMED, TENTATIVE ..."),
                f("outcome", Kind.ENUM, "CRM outcome: SCHEDULED, COMPLETED, CANCELLED, NO_SHOW ..."),
                f("source", Kind.ENUM, "Where it was created: CRM or Google Calendar sync"),
                f("allDay", Kind.BOOLEAN, "All-day event"),
                f("organizerEmail", Kind.STRING, "Organiser's email"),
                f("createdAt", Kind.DATETIME, "When the meeting record was created"),
                j("loggedBy", Kind.STRING, "Name of the CRM user the meeting belongs to", "activity", "createdBy", "name"),
                related("meetings"));

        register("EMAIL_THREAD", EmailThread.class, "email.thread.view",
                "Email conversations logged in the CRM (subject, counts and timing only; message contents are not available). "
                        + "A user sees a conversation if it is in their own mailbox or linked to a deal, company or contact they may access "
                        + "(admins see all). Deleted conversations are excluded.",
                "lastMessageAt", null,
                List.of("id", "subject", "status", "messageCount", "lastMessageAt", "startedBy", "contactFirstName", "contactLastName"),
                f("id", Kind.UUID, "Conversation id"),
                f("subject", Kind.STRING, "Subject"),
                f("status", Kind.ENUM, "ACTIVE, ..."),
                f("messageCount", Kind.NUMBER, "Number of messages in the conversation"),
                f("lastMessageAt", Kind.DATETIME, "Time of the latest message"),
                f("createdAt", Kind.DATETIME, "When the conversation was first logged"),
                f("externalParticipantEmail", Kind.STRING, "Email of the external participant"),
                j("startedBy", Kind.STRING, "Name of the CRM user who started it", "initiatedBy", "name"),
                j("contactFirstName", Kind.STRING, "Primary contact's first name", "primaryContact", "firstName"),
                j("contactLastName", Kind.STRING, "Primary contact's last name", "primaryContact", "lastName"),
                j("contactCompany", Kind.STRING, "Primary contact's company", "primaryContact", "company", "companyName"),
                related("conversations"));
    }
}

package com.econz.crm.audit;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import java.util.*;
import java.util.function.Function;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Tells an audit entry in plain words: what kind of event it was, one sentence about what happened, and what it was
 * done to, with names where the entry only holds ids. The entry itself is never changed; this is only how it is shown.
 *
 * Entries come from two places. The services write a description for the things that matter ("Contact updated: Asha
 * Rao"), which is mostly readable already. The request trail writes the address of every change and every record
 * opened ("PUT /api/v1/campaigns/…/status"), which is not, so those are matched against a table of known addresses.
 */
public final class AuditNarrator {

    /** The "what" filter: every entry belongs to exactly one group. */
    public enum Group { CHANGES, OPENED, ACCESS, REQUESTS, SYSTEM }

    /** A record an id belongs to: its type ("CONTACT") and its name. */
    public record Named(String type, String name) {}

    /**
     * @param kind  the pill: Added, Changed, Removed, Opened, Refused, System or Assistant
     * @param tone  its colour: added, changed, removed, opened, system
     * @param route where the record is in the application, or null
     */
    public record Story(String kind, String tone, Group group, String summary,
                        String targetType, String targetName, UUID targetId, String route) {}

    private static final Pattern ID = Pattern.compile("[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}");
    private static final Pattern STATUS = Pattern.compile("\"status\"\\s*:\\s*(\\d{3})");
    private static final Pattern TYPE_WORD = Pattern.compile("\\b(COMPANY|CONTACT|DEAL|CONTRACT|CAMPAIGN|TEAM|USER|MEETING|NOTE|CALL|EMAIL)\\b");
    private static final Pattern STATE_WORD = Pattern.compile("\\b(ACTIVE|PAUSED|SCHEDULED|COMPLETED|ARCHIVED|DRAFT|CANCELLED|REJECTED|SIGNED|SENT)\\b");
    private static final ObjectMapper JSON = new ObjectMapper();

    // ─── Groups (the same split is used to filter in the database) ─────────────

    static final List<String> OPENED_ACTIONS = List.of("RECORD_VIEWED");
    static final List<String> SYSTEM_ACTIONS = List.of("AUDIT_LOG_PURGED", "ASSISTANT_RESPONSE");
    static final List<String> SYSTEM_PREFIXES = List.of("SYSTEM_");
    static final List<String> REQUEST_PREFIXES = List.of("REQUEST_");
    static final List<String> ACCESS_PREFIXES = List.of("USER_", "ROLE_", "RECORD_USER_SHARE_", "RECORD_TEAM_ACCESS_", "TEAM_",
            "OWNERSHIP_", "GOOGLE_", "CALENDAR_", "PROFILE_");

    private AuditNarrator() {}

    public static Group groupOf(String action) {
        String a = action == null ? "" : action.toUpperCase(Locale.ROOT);
        if (OPENED_ACTIONS.contains(a)) return Group.OPENED;
        if (SYSTEM_ACTIONS.contains(a) || startsWithAny(a, SYSTEM_PREFIXES)) return Group.SYSTEM;
        if (startsWithAny(a, REQUEST_PREFIXES)) return Group.REQUESTS;
        if (startsWithAny(a, ACCESS_PREFIXES)) return Group.ACCESS;
        return Group.CHANGES;
    }

    private static boolean startsWithAny(String s, List<String> prefixes) {
        for (String p : prefixes) if (s.startsWith(p)) return true;
        return false;
    }

    // ─── One entry ─────────────────────────────────────────────────────────────

    public static Story tell(String action, String objectType, UUID recordId, String description, String metadata,
                             Function<UUID, Named> names) {
        String a = action == null ? "" : action.toUpperCase(Locale.ROOT);
        Group group = groupOf(a);
        String desc = description == null ? "" : description;

        Named target = recordId == null ? null : names.apply(recordId);
        if (target == null) {
            for (UUID id : idsIn(desc + " " + path(metadata))) {
                target = names.apply(id);
                if (target != null) { recordId = id; break; }
            }
        }

        int status = status(metadata);
        String summary;
        String kind;
        String tone;
        if (group == Group.OPENED || group == Group.REQUESTS) {
            String path = path(metadata);
            if (path.isEmpty()) path = desc.replaceFirst("^[A-Z]+ ", "").replaceFirst(" was refused.*$", "");
            String method = a.equals("RECORD_VIEWED") ? "GET" : a.equals("REQUEST_CREATE") ? "POST" : a.equals("REQUEST_DELETE") ? "DELETE" : "PUT";
            summary = request(method, path, objectType, names);
            if (status >= 400) summary += status >= 500 ? " (it failed)" : " (it was refused)";
            if (group == Group.OPENED) { kind = "Opened"; tone = "opened"; }
            else if (status >= 400) { kind = status >= 500 ? "Failed" : "Refused"; tone = "removed"; }
            else if (method.equals("DELETE")) { kind = "Removed"; tone = "removed"; }
            else if (method.equals("POST")) { kind = "Action"; tone = "changed"; }
            else { kind = "Changed"; tone = "changed"; }
        } else if (group == Group.SYSTEM) {
            kind = a.equals("ASSISTANT_RESPONSE") ? "Assistant" : "System";
            tone = "system";
            summary = system(a, desc);
        } else {
            summary = entity(a, desc, target, names);
            String verb = verb(a);
            kind = verb;
            tone = verb.equals("Added") ? "added" : verb.equals("Removed") ? "removed" : "changed";
        }

        String type = target != null ? target.type() : null;
        String name = target != null ? target.name() : null;
        if (group == Group.SYSTEM && a.startsWith("SYSTEM_JOB")) { type = "JOB"; name = job(desc); }
        return new Story(kind, tone, group, summary, type == null ? null : typeLabel(type), name, type == null ? null : recordId,
                target == null ? null : route(target.type(), recordId));
    }

    // ─── Sentences for the entries the services write ──────────────────────────

    private static String entity(String action, String description, Named target, Function<UUID, Named> names) {
        String name = target != null ? target.name() : parsedName(description);
        switch (action) {
            case "CONTACT_CREATED": return "Added the contact" + quoted(name);
            case "CONTACT_UPDATED": return "Updated the contact" + quoted(name);
            case "CONTACT_DELETED": return "Deleted the contact" + quoted(name);
            case "COMPANY_CREATED": return "Added the company" + quoted(name);
            case "COMPANY_UPDATED": return "Updated the company" + quoted(name);
            case "COMPANY_DELETED": return "Deleted the company" + quoted(name);
            case "DEAL_CREATED": return description.startsWith("Deal created automatically") ? clean(description, names) : "Added the deal" + quoted(name);
            case "DEAL_UPDATED": return description.startsWith("Deal updated:") ? "Updated the deal" + quoted(name) : clean(description, names);
            case "DEAL_DELETED": return "Deleted the deal" + quoted(name);
            case "MEETING_CREATED": return "Scheduled the meeting" + quoted(name);
            case "CONTRACT_UPDATED": return "Updated the contract" + quoted(name);
            case "CONTRACT_DELETED": return "Deleted the contract" + quoted(name);
            case "ACTIVITY_CREATED": return activity("Logged", description);
            case "ACTIVITY_UPDATED": return activity("Edited", description);
            case "ACTIVITY_DELETED": return activity("Deleted", description);
            default: return clean(description, names);
        }
    }

    /** "Activity created: [CALL] Follow Up Call" becomes "Logged a call: Follow Up Call". */
    private static String activity(String verb, String description) {
        Matcher m = Pattern.compile("\\[([A-Z_]+)]\\s*(.*)$").matcher(description);
        if (!m.find()) return verb + " an activity";
        String type = m.group(1).toLowerCase(Locale.ROOT).replace('_', ' ');
        String article = "aeiou".indexOf(type.charAt(0)) >= 0 ? "an " : "a ";
        String subject = m.group(2).trim();
        return verb + " " + article + type + (subject.isEmpty() ? "" : ": " + subject);
    }

    private static String system(String action, String description) {
        if (action.equals("SYSTEM_JOB_RUN")) return "The background job “" + job(description) + "” ran";
        if (action.equals("SYSTEM_JOB_FAILED")) return "The background job “" + job(description) + "” failed";
        if (action.equals("ASSISTANT_RESPONSE")) return "The assistant answered a question (what was asked is not recorded)";
        return capitalise(description);
    }

    private static String job(String description) {
        Matcher m = Pattern.compile(":\\s*([A-Za-z0-9_-]+)").matcher(description);
        return m.find() ? m.group(1).replace('-', ' ').replace('_', ' ') : "a job";
    }

    // ─── Sentences for the request trail ───────────────────────────────────────

    private record Rule(String method, Pattern path, String sentence) {}

    private static Rule rule(String method, String path, String sentence) {
        return new Rule(method, Pattern.compile("^/api/v1" + path.replace("{id}", ID.pattern()) + "$"), sentence);
    }

    /** {1} is the first record in the address, as "the campaign “Name”"; {user} as a person's name. */
    private static final List<Rule> RULES = List.of(
            rule("PUT", "/campaigns/{id}/status", "Changed the status of {1}"),
            rule("POST", "/campaigns/{id}/journey/approve", "Approved sending for {1}"),
            rule("PUT", "/campaigns/{id}/journey", "Saved the journey of {1}"),
            rule("POST", "/campaigns/{id}/emails", "Added an email to {1}"),
            rule("POST", "/campaigns/{id}/emails/test", "Sent themselves a test of an email of {1}"),
            rule("POST", "/campaigns/{id}/contacts", "Added people to the audience of {1}"),
            rule("PUT", "/campaigns/{id}", "Edited {1}"),
            rule("DELETE", "/campaigns/{id}", "Deleted {1}"),
            rule("POST", "/campaigns", "Created a campaign"),
            rule("PUT", "/companies/{id}/properties", "Edited the custom properties of {1}"),
            rule("PUT", "/contacts/{id}/properties", "Edited the custom properties of {1}"),
            rule("PUT", "/deals/{id}/properties", "Edited the custom properties of {1}"),
            rule("PUT", "/companies/{id}", "Edited {1}"),
            rule("PUT", "/contacts/{id}", "Edited {1}"),
            rule("PUT", "/deals/{id}", "Edited {1}"),
            rule("POST", "/contracts/{id}/documents", "Made a document for {1}"),
            rule("POST", "/activities", "Logged an activity"),
            rule("PUT", "/activities/{id}", "Edited an activity"),
            rule("DELETE", "/activities/{id}", "Deleted an activity"),
            rule("POST", "/meetings", "Scheduled a meeting"),
            rule("DELETE", "/meetings/{id}", "Cancelled a meeting"),
            rule("PUT", "/admin/extension-access/{id}", "Changed browser extension access for {1}"),
            rule("PUT", "/admin/users/{id}/active", "Changed whether {1} can sign in"),
            rule("PUT", "/admin/users/{id}", "Edited the user {1}"),
            rule("DELETE", "/admin/users/{id}", "Deleted the user {1}"),
            rule("PUT", "/users/{id}/primary-team", "Changed the primary team of {1}"),
            rule("PUT", "/users/me/profile", "Edited their own profile"),
            rule("PUT", "/users/me/signatures/{id}/default", "Chose a default email signature"),
            rule("PUT", "/company/{id}/sharing/users/{id}", "Changed who {1} is shared with"),
            rule("POST", "/properties/values/batch", "Loaded custom property values for a list"),
            rule("POST", "/gmail/watch", "Switched on Gmail syncing"),
            rule("POST", "/ai/email-draft", "Asked Gemini to write an email"),
            rule("POST", "/email/extension/resolve", "Looked up an email from the browser extension"),
            rule("POST", "/integrations/google/calendar/sync", "Synced Google Calendar"),
            rule("POST", "/integrations/google/connect/start", "Started connecting Google"),
            rule("POST", "/notifications/{id}/read", "Marked a notification as read"),
            rule("DELETE", "/notifications", "Cleared their notifications"));

    private static final Pattern OPEN = Pattern.compile("^/api/v1/(companies|contacts|deals|contracts|campaigns|teams)/(" + ID.pattern() + ")$");

    private static String request(String method, String path, String objectType, Function<UUID, Named> names) {
        Matcher open = OPEN.matcher(path);
        if (method.equals("GET") && open.matches()) {
            return "Opened " + the(names.apply(UUID.fromString(open.group(2))), singular(open.group(1)));
        }
        for (Rule r : RULES) {
            if (!r.method().equals(method) || !r.path().matcher(path).matches()) continue;
            List<UUID> ids = idsIn(path);
            String first = ids.isEmpty() ? "it" : the(names.apply(ids.get(0)), null);
            return r.sentence().replace("{1}", first);
        }
        String area = objectType == null ? "the application" : objectType.toLowerCase(Locale.ROOT).replace('_', ' ');
        return switch (method) {
            case "POST" -> "Used " + area;
            case "DELETE" -> "Deleted something in " + area;
            default -> "Changed something in " + area;
        };
    }

    private static String singular(String plural) {
        return switch (plural) {
            case "companies" -> "company";
            case "contacts" -> "contact";
            case "deals" -> "deal";
            case "contracts" -> "contract";
            case "campaigns" -> "campaign";
            default -> "team";
        };
    }

    /** "the campaign “Name”", or "a campaign" when the record is gone. For a person: just the name. */
    private static String the(Named named, String fallbackNoun) {
        if (named == null) return fallbackNoun == null ? "a record that no longer exists" : "a " + fallbackNoun + " that no longer exists";
        if (named.type().equals("USER")) return named.name();
        return "the " + named.type().toLowerCase(Locale.ROOT) + " “" + named.name() + "”";
    }

    // ─── Cleaning a description the service wrote ──────────────────────────────

    /** Ids become names, and the technical spellings become words. */
    static String clean(String description, Function<UUID, Named> names) {
        String text = description == null ? "" : description;
        Matcher m = ID.matcher(text);
        StringBuilder out = new StringBuilder();
        while (m.find()) {
            Named n = names.apply(UUID.fromString(m.group()));
            m.appendReplacement(out, Matcher.quoteReplacement(n == null ? "someone or something that no longer exists"
                    : n.type().equals("USER") ? n.name() : "“" + n.name() + "”"));
        }
        m.appendTail(out);
        text = out.toString().replace(" -> ", " to ").replace("->", " to ");
        text = lowerWords(TYPE_WORD, text);
        text = lowerWords(STATE_WORD, text);
        return capitalise(text.replaceAll("\\s+", " ").trim());
    }

    private static String lowerWords(Pattern pattern, String text) {
        Matcher m = pattern.matcher(text);
        StringBuilder out = new StringBuilder();
        while (m.find()) m.appendReplacement(out, m.group().toLowerCase(Locale.ROOT));
        m.appendTail(out);
        return out.toString();
    }

    /** The name after the colon of "Contact updated: Asha Rao (asha@example.com)", without the address. */
    static String parsedName(String description) {
        if (description == null) return null;
        int colon = description.indexOf(": ");
        if (colon < 0) return null;
        String name = description.substring(colon + 2).replaceAll("\\s*\\([^)]*@[^)]*\\)\\s*$", "").trim();
        return name.isEmpty() ? null : name;
    }

    private static String quoted(String name) {
        return name == null ? "" : " “" + name + "”";
    }

    private static String capitalise(String s) {
        return s.isEmpty() ? s : Character.toUpperCase(s.charAt(0)) + s.substring(1);
    }

    // ─── The pill ──────────────────────────────────────────────────────────────

    private static final List<String> ADDED = List.of("_CREATED", "_ADDED", "_GRANTED", "_IMPORTED", "_LINKED", "_CONNECTED", "_SET",
            "_REPORTED", "_REGISTERED", "_ACTIVATED", "_APPROVED", "_SENT", "_CLONED", "_EXPORTED");
    private static final List<String> REMOVED = List.of("_DELETED", "_REMOVED", "_REVOKED", "_UNLINKED", "_DISCONNECTED", "_CLEARED",
            "_CANCELLED", "_DEACTIVATED", "_PURGED", "_STOPPED", "_UNSUBSCRIBED");

    static String verb(String action) {
        for (String s : ADDED) if (action.endsWith(s) || action.contains(s + "_")) return "Added";
        for (String s : REMOVED) if (action.endsWith(s) || action.contains(s + "_")) return "Removed";
        return "Changed";
    }

    // ─── Targets ───────────────────────────────────────────────────────────────

    static String typeLabel(String type) {
        return switch (type) {
            case "CONTACT" -> "Contact";
            case "COMPANY" -> "Company";
            case "DEAL" -> "Deal";
            case "CAMPAIGN" -> "Campaign";
            case "CONTRACT" -> "Contract";
            case "TEAM" -> "Team";
            case "USER" -> "Person";
            case "JOB" -> "Background job";
            default -> type;
        };
    }

    static String route(String type, UUID id) {
        if (id == null) return null;
        return switch (type) {
            case "CONTACT" -> "/contacts/" + id;
            case "COMPANY" -> "/companies/" + id;
            case "DEAL" -> "/deals/" + id;
            case "CAMPAIGN" -> "/campaigns/" + id;
            case "CONTRACT" -> "/contracts/" + id;
            case "TEAM" -> "/teams/" + id;
            default -> null;
        };
    }

    // ─── Pieces of an entry ────────────────────────────────────────────────────

    public static List<UUID> idsIn(String text) {
        List<UUID> ids = new ArrayList<>();
        if (text == null) return ids;
        Matcher m = ID.matcher(text);
        while (m.find()) {
            UUID id = UUID.fromString(m.group());
            if (!ids.contains(id)) ids.add(id);
        }
        return ids;
    }

    private static String path(String metadata) {
        if (metadata == null || metadata.isBlank()) return "";
        try {
            JsonNode node = JSON.readTree(metadata);
            return node.path("path").asText("");
        } catch (Exception e) {
            return "";
        }
    }

    private static int status(String metadata) {
        if (metadata == null) return 0;
        Matcher m = STATUS.matcher(metadata);
        return m.find() ? Integer.parseInt(m.group(1)) : 0;
    }
}

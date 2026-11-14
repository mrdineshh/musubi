package com.econz.crm.common.exception;

import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Turns a Postgres constraint error into a sentence a CRM user can act on (no table or constraint names leak out). */
final class DataIntegrityMessages {

    private DataIntegrityMessages() {}

    /** What a table's rows are called in the app. Tables not listed get a readable form of their name. */
    private static final Map<String, String> NAMES = Map.ofEntries(
            Map.entry("companies", "companies"), Map.entry("contacts", "contacts"), Map.entry("deals", "deals"),
            Map.entry("deal_contacts", "deals"), Map.entry("activities", "activities"), Map.entry("associations", "linked records"),
            Map.entry("contracts", "contracts"), Map.entry("contract_line_items", "contract products"),
            Map.entry("company_domains", "company domains"), Map.entry("campaigns", "campaigns"),
            Map.entry("campaign_contacts", "campaign audiences"), Map.entry("campaign_sends", "campaign emails"),
            Map.entry("teams", "teams"), Map.entry("team_members", "teams"), Map.entry("users", "users"),
            Map.entry("product_skus", "products"), Map.entry("product_families", "product families"),
            Map.entry("product_categories", "product categories"), Map.entry("agreement_templates", "agreement templates"),
            Map.entry("crm_views", "saved views"), Map.entry("saved_reports", "saved reports"),
            Map.entry("meetings", "meetings"), Map.entry("email_messages", "emails"));

    // update or delete on table "companies" violates foreign key constraint "..." on table "contracts"
    private static final Pattern FK_DELETE = Pattern.compile(
            "update or delete on table \\\"([a-z_]+)\\\" violates foreign key constraint \\\"[^\\\"]+\\\" on table \\\"([a-z_]+)\\\"");
    // insert or update on table "contracts" violates foreign key constraint "..."  (points at something that is gone)
    private static final Pattern FK_INSERT = Pattern.compile("insert or update on table \\\"([a-z_]+)\\\" violates foreign key constraint");

    static String explain(String detail) {
        String d = detail == null ? "" : detail;
        Matcher m = FK_DELETE.matcher(d);
        if (m.find()) {
            String thing = singular(name(m.group(1)));
            String users = name(m.group(2));
            return "This " + thing + " cannot be removed because " + users + " still use it. "
                    + "Delete or reassign those " + users + " first, then try again.";
        }
        if (FK_INSERT.matcher(d).find()) {
            return "Something this change refers to no longer exists (it may have just been deleted). Refresh the page and try again.";
        }
        if (d.contains("duplicate key") || d.contains("unique constraint")) {
            return "A record with these details already exists. Change the details or open the existing record.";
        }
        if (d.contains("not-null constraint") || d.contains("null value in column")) {
            return "A required value is missing. Fill in all required fields and try again.";
        }
        if (d.contains("check constraint")) {
            return "One of the values is not allowed. Check the entered values and try again.";
        }
        return "This change conflicts with other records, so it was not saved. Refresh the page and try again.";
    }

    private static String name(String table) {
        return NAMES.getOrDefault(table, table.replace('_', ' '));
    }

    private static String singular(String plural) {
        if (plural.endsWith("ies")) return plural.substring(0, plural.length() - 3) + "y";
        if (plural.endsWith("s")) return plural.substring(0, plural.length() - 1);
        return plural;
    }
}

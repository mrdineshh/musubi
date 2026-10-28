package com.econz.crm.report.builder;

import com.econz.crm.property.EntityType;

/** CRM objects a report can be built on. */
public enum ReportObject {
    COMPANIES("Companies", EntityType.COMPANY, "company"),
    CONTACTS("Contacts", EntityType.CONTACT, "contact"),
    DEALS("Deals", EntityType.DEAL, "deal"),
    ACTIVITIES("Activities", null, "activity"),
    CAMPAIGNS("Campaigns", null, "campaign");

    private final String label;
    private final EntityType customPropertyType;
    private final String entityKind;

    ReportObject(String label, EntityType customPropertyType, String entityKind) {
        this.label = label;
        this.customPropertyType = customPropertyType;
        this.entityKind = entityKind;
    }

    public String label() { return label; }

    /** Custom property entity type, or null when the object has no custom properties. */
    public EntityType customPropertyType() { return customPropertyType; }

    /** Entity kind used by the frontend for row navigation links. */
    public String entityKind() { return entityKind; }

    public static ReportObject parse(String raw) {
        if (raw == null || raw.isBlank()) {
            throw new IllegalArgumentException("Report object is required.");
        }
        try {
            return valueOf(raw.trim().toUpperCase());
        } catch (IllegalArgumentException e) {
            throw new IllegalArgumentException("Unsupported report object: " + raw);
        }
    }
}

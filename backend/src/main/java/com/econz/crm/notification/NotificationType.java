package com.econz.crm.notification;

/** Every notification the CRM can raise. The name is stored, so never rename a value. */
public enum NotificationType {
    RECORD_ASSIGNED("Record assigned to you", "GENERAL"),
    RECORD_REASSIGNED("Record reassigned", "GENERAL"),
    RECORD_SHARED("Record shared with you", "GENERAL"),
    NEW_DEAL("New deal", "DEAL"),
    DEAL_UPDATED("Deal stage changed", "DEAL"),
    DEAL_WON("Deal won", "DEAL"),
    EMAIL_RECEIVED("Email received", "EMAIL"),
    CAMPAIGN_LAUNCHED("Campaign launched", "CAMPAIGN"),
    CAMPAIGN_UPDATED("Campaign paused or ended", "CAMPAIGN"),
    MEETING_REMINDER("Meeting reminder", "MEETING"),
    MEETING_UPDATED("Meeting updated", "MEETING"),
    MEETING_CANCELLED("Meeting cancelled", "MEETING"),
    CONTRACT_SUBMITTED("Contract waiting for your approval", "CONTRACT"),
    CONTRACT_UPDATED("Contract status changed", "CONTRACT"),
    NEW_USER("New person waiting for a role (admins)", "GENERAL");

    private final String label;
    private final String defaultModule;

    NotificationType(String label, String defaultModule) {
        this.label = label;
        this.defaultModule = defaultModule;
    }

    public String label() { return label; }
    public String defaultModule() { return defaultModule; }
}

package com.econz.crm.report.builder;

import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

/** A loaded CRM record plus any custom-property values pre-fetched for it. */
public final class ReportRecord {
    private final Object entity;
    private final UUID id;
    private final Map<String, Object> custom = new HashMap<>();

    public ReportRecord(Object entity, UUID id) {
        this.entity = entity;
        this.id = id;
    }

    public <T> T entity(Class<T> type) { return type.cast(entity); }
    public UUID id() { return id; }
    public Map<String, Object> custom() { return custom; }
}

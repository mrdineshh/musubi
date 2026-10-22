package com.econz.crm.report.builder;

import java.util.List;

/** Describes everything the builder UI may offer: objects, their fields, and what each field supports. */
public record BuilderMetadata(List<ObjectInfo> objects, List<String> datePresets, List<String> granularities) {

    public record ObjectInfo(
            String key,
            String label,
            String entityKind,
            List<String> defaultColumns,
            String defaultDateField,
            List<FieldInfo> fields) {}

    public record FieldInfo(
            String key,
            String label,
            String group,
            String type,
            boolean custom,
            boolean groupable,
            List<String> operators,
            List<String> aggregations) {}
}

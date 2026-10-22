package com.econz.crm.report.builder;

import java.util.function.Function;

/**
 * One reportable field of a CRM object. The extractor reads the typed value from a loaded record:
 * String for text/enum/user, BigDecimal/Long for numeric, LocalDate / LocalDateTime for temporal,
 * Boolean for boolean. Null means "empty".
 */
public record FieldDef(
        String key,
        String label,
        String group,
        FieldType type,
        boolean groupable,
        Function<ReportRecord, Object> extractor) {

    public boolean aggregatable() { return type.isNumeric(); }

    public Object read(ReportRecord record) {
        return extractor.apply(record);
    }
}

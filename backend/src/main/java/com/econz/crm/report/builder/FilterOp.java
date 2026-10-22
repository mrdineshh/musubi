package com.econz.crm.report.builder;

import java.util.EnumSet;
import java.util.Set;

/** Filter operators. Which ones apply to a field depends on its {@link FieldType}. */
public enum FilterOp {
    EQUALS, NOT_EQUALS, CONTAINS, NOT_CONTAINS, STARTS_WITH,
    IN, NOT_IN,
    GT, GTE, LT, LTE, BETWEEN,
    BEFORE, AFTER, ON, IN_LAST_DAYS,
    IS_TRUE, IS_FALSE,
    IS_EMPTY, IS_NOT_EMPTY;

    private static final Set<FilterOp> EMPTINESS = EnumSet.of(IS_EMPTY, IS_NOT_EMPTY);

    public static Set<FilterOp> allowedFor(FieldType type) {
        Set<FilterOp> ops = EnumSet.copyOf(EMPTINESS);
        switch (type) {
            case TEXT -> ops.addAll(EnumSet.of(EQUALS, NOT_EQUALS, CONTAINS, NOT_CONTAINS, STARTS_WITH, IN, NOT_IN));
            case ENUM, USER -> ops.addAll(EnumSet.of(EQUALS, NOT_EQUALS, IN, NOT_IN, CONTAINS));
            case NUMBER, CURRENCY -> ops.addAll(EnumSet.of(EQUALS, NOT_EQUALS, GT, GTE, LT, LTE, BETWEEN));
            case DATE, DATETIME -> ops.addAll(EnumSet.of(ON, BEFORE, AFTER, BETWEEN, IN_LAST_DAYS));
            case BOOLEAN -> ops.addAll(EnumSet.of(IS_TRUE, IS_FALSE));
        }
        return ops;
    }

    public boolean needsNoValue() {
        return this == IS_TRUE || this == IS_FALSE || this == IS_EMPTY || this == IS_NOT_EMPTY;
    }
}

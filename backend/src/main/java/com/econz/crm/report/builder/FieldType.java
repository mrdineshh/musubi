package com.econz.crm.report.builder;

/** Data type of a report field; drives which operators, aggregations and formats apply. */
public enum FieldType {
    TEXT, ENUM, USER, NUMBER, CURRENCY, DATE, DATETIME, BOOLEAN;

    public boolean isNumeric() { return this == NUMBER || this == CURRENCY; }
    public boolean isTemporal() { return this == DATE || this == DATETIME; }
    public boolean isTextual() { return this == TEXT || this == ENUM || this == USER; }
}

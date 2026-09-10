package com.econz.crm.property;

/**
 * Supported data types for custom property values.
 * Determines which column in custom_property_values stores the data
 * and which form control the frontend renders.
 */
public enum DataType {
    TEXT,       // value_text   → <input type="text">
    NUMBER,     // value_number → <input type="number">
    BOOLEAN,    // value_boolean→ toggle / checkbox
    DATE,       // value_date   → <input type="date">
    DATETIME,   // value_datetime → <input type="datetime-local">
    URL,        // value_text   → <input type="url"> with link icon
    PHONE,      // value_text   → <input type="tel">
    ENUM        // value_text   → <select> from enumOptions list
}

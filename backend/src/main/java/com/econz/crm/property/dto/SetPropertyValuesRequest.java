package com.econz.crm.property.dto;

import java.util.Map;

/**
 * Batch upsert request: sets multiple custom property values for one entity record.
 *
 * Key   = internalName of the property (e.g. "account_region")
 * Value = the new value, typed appropriately for the property's data_type:
 *         TEXT/URL/PHONE/ENUM → String
 *         NUMBER              → Number (Integer or Double)
 *         BOOLEAN             → Boolean
 *         DATE                → String "YYYY-MM-DD"
 *         DATETIME            → String "YYYY-MM-DDTHH:mm:ss"
 *
 * Sending null as a value clears (deletes) that property value for the entity.
 */
public record SetPropertyValuesRequest(
        Map<String, Object> values
) {}

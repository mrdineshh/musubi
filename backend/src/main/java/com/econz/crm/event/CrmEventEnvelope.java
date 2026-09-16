package com.econz.crm.event;

import com.fasterxml.jackson.annotation.JsonInclude;
import lombok.*;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;

/**
 * Standard event envelope published to Google Pub/Sub via the transactional outbox.
 *
 * Every event must have:
 *   - a unique, stable eventId (unchanged across retries)
 *   - an eventType matching a CrmEventType constant
 *   - a version for schema evolution
 *   - the ISO-8601 timestamp at which the event occurred
 *   - aggregate identification (type + id)
 *   - the actor who triggered the operation (where available)
 *   - a payload map containing domain-specific fields
 *
 * SECURITY: This envelope must never contain passwords, OAuth tokens,
 * service-account credentials, or any other secrets.
 */
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
@JsonInclude(JsonInclude.Include.NON_NULL)
public class CrmEventEnvelope {

    /** Unique identifier for this event — stable across all publish retries. */
    private UUID eventId;

    /** Semantic event name, e.g. "COMPANY_CREATED". */
    private String eventType;

    /** Schema version — start at 1; increment when payload shape changes. */
    @Builder.Default
    private int version = 1;

    /** Wall-clock time (UTC) at which the domain event occurred. */
    private Instant occurredAt;

    /** CRM object class, e.g. "COMPANY", "ACTIVITY". */
    private String aggregateType;

    /** UUID of the domain record that was created/updated/deleted. */
    private UUID aggregateId;

    /**
     * UUID of the authenticated CRM user who triggered the operation.
     * Null for system-generated events.
     */
    private UUID actorUserId;

    /**
     * Domain-specific event payload.
     * Contains only the fields relevant to consumers — never raw entity objects
     * and never credentials.
     */
    private Map<String, Object> payload;
}

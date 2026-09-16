package com.econz.crm.worker;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.UUID;

/**
 * Repository for the processed_events idempotency table.
 */
public interface ProcessedEventRepository extends JpaRepository<ProcessedEvent, UUID> {

    /**
     * Check whether an event has already been processed by a specific consumer.
     *
     * @param eventId      the stable event identifier from the CrmEventEnvelope
     * @param consumerName the subscription name (e.g. "activity-processing-sub")
     * @return true if a row already exists for this (eventId, consumerName) pair
     */
    boolean existsByEventIdAndConsumerName(UUID eventId, String consumerName);
}

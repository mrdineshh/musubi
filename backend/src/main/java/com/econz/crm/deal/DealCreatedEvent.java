package com.econz.crm.deal;

import java.util.UUID;

/**
 * A deal has just been created. Published inside the deal's transaction; its draft contract is made after it commits.
 *
 * @param actorId who created the deal
 */
public record DealCreatedEvent(UUID dealId, UUID actorId) {}

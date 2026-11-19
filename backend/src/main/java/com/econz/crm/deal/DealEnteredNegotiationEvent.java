package com.econz.crm.deal;

import java.util.UUID;

/**
 * A deal has just been saved in the Negotiation stage (created there, or moved there). Published inside the deal's
 * transaction; the draft order is made after it commits.
 *
 * @param actorId who saved the deal
 */
public record DealEnteredNegotiationEvent(UUID dealId, UUID actorId) {}

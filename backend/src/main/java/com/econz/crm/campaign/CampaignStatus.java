package com.econz.crm.campaign;

import java.util.EnumSet;
import java.util.Set;

public enum CampaignStatus {
    DRAFT, SCHEDULED, ACTIVE, PAUSED, COMPLETED, ARCHIVED;

    /** Statuses a campaign can move to from this one. */
    public Set<CampaignStatus> allowedNext() {
        return switch (this) {
            case DRAFT -> EnumSet.of(SCHEDULED, ACTIVE, ARCHIVED);
            case SCHEDULED -> EnumSet.of(DRAFT, ACTIVE, PAUSED, ARCHIVED);
            case ACTIVE -> EnumSet.of(PAUSED, COMPLETED);
            case PAUSED -> EnumSet.of(ACTIVE, COMPLETED, ARCHIVED);
            case COMPLETED -> EnumSet.of(ARCHIVED);
            case ARCHIVED -> EnumSet.of(DRAFT);
        };
    }

    /** Audience and email assets can be changed until the campaign is finished. */
    public boolean isEditable() {
        return this != COMPLETED && this != ARCHIVED;
    }

    /** Statuses that mean contacts are (or will be) emailed; they need the sending engine. */
    public boolean isLive() {
        return this == SCHEDULED || this == ACTIVE;
    }
}

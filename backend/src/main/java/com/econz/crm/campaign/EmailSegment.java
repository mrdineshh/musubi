package com.econz.crm.campaign;

import java.util.Locale;

/**
 * The groups of people the analysis of one email can be narrowed to. The rule is the same one the page applies, so
 * "who is in Opened" means the same thing on screen and when a campaign is made from that group.
 */
public enum EmailSegment {
    EVERYONE, OPENED, CLICKED, REPLIED, NOT_OPENED, UNSUBSCRIBED, NOT_SENT;

    /**
     * @param status the send status name (SENT, QUEUED, SENDING, FAILED, SKIPPED)
     * @param opened a pixel or link hit was recorded (a click counts as an open)
     */
    public boolean matches(String status, boolean opened, boolean clicked, boolean replied, boolean unsubscribed) {
        boolean sent = "SENT".equals(status);
        return switch (this) {
            case EVERYONE -> true;
            // A reply counts as an open: the person read it even if the tracking image was blocked.
            case OPENED -> sent && (opened || replied);
            case CLICKED -> sent && clicked;
            case REPLIED -> sent && replied;
            case NOT_OPENED -> sent && !opened && !replied;
            case UNSUBSCRIBED -> unsubscribed;
            case NOT_SENT -> !sent;
        };
    }

    /** Plain words for names and messages. */
    public String label() {
        return switch (this) {
            case EVERYONE -> "everyone";
            case OPENED -> "opened";
            case CLICKED -> "clicked";
            case REPLIED -> "replied";
            case NOT_OPENED -> "not opened";
            case UNSUBSCRIBED -> "unsubscribed";
            case NOT_SENT -> "not sent";
        };
    }

    /** Reads a group name sent by the browser; an empty one means everyone. */
    public static EmailSegment parse(String name) {
        if (name == null || name.isBlank()) return EVERYONE;
        try {
            return valueOf(name.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            throw new IllegalArgumentException("Unknown group of people: " + name);
        }
    }
}

package com.econz.crm.issues;

import org.junit.jupiter.api.Test;

import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

/** A screen asking for the same thing again and again is noticed once per minute, and ordinary use is not. */
class RequestLoopDetectorTest {

    private final RequestLoopDetector detector = new RequestLoopDetector();
    private final UUID person = UUID.randomUUID();

    private int crossings(UUID who, String method, String route, int times, long start, long gap) {
        int n = 0;
        for (int i = 0; i < times; i++) if (detector.crossesLimit(who, method, route, start + i * gap)) n++;
        return n;
    }

    @Test
    void aLoopIsReportedOnceForTheMinute() {
        assertEquals(1, crossings(person, "GET", "/api/v1/deals/{id}", 400, 1_000, 50));
    }

    @Test
    void ordinaryUseIsNotALoop() {
        assertEquals(0, crossings(person, "GET", "/api/v1/deals/{id}", 40, 1_000, 500));
    }

    @Test
    void theCountStartsAgainEachMinute() {
        assertEquals(1, crossings(person, "GET", "/api/v1/deals/{id}", 100, 0, 100));
        assertEquals(1, crossings(person, "GET", "/api/v1/deals/{id}", 100, 120_000, 100));
    }

    @Test
    void peopleAndAddressesAreCountedApart() {
        assertEquals(0, crossings(person, "GET", "/api/v1/a", 60, 0, 10));
        assertEquals(0, crossings(person, "GET", "/api/v1/b", 60, 0, 10));
        assertEquals(0, crossings(UUID.randomUUID(), "GET", "/api/v1/a", 60, 0, 10));
    }

    @Test
    void onlyReadsByAKnownPersonAreCounted() {
        assertEquals(0, crossings(person, "POST", "/api/v1/deals", 300, 0, 10));
        assertEquals(0, crossings(null, "GET", "/api/v1/deals", 300, 0, 10));
    }

    @Test
    void thingsTheApplicationAsksForOnATimerAreLeftOut() {
        assertEquals(0, crossings(person, "GET", "/api/v1/changes", 300, 0, 10));
        assertEquals(0, crossings(person, "GET", "/api/v1/notifications/unread-count", 300, 0, 10));
    }
}

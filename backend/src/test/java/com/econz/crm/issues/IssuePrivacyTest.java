package com.econz.crm.issues;

import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Names, addresses, file names, message content and AI answers written as plain text must never be kept. */
class IssuePrivacyTest {

    private static void nothingPrivate(IssueEvent e) {
        String all = e.title() + "\n" + e.detail() + "\n" + e.location();
        for (String secret : List.of("Priya", "Raman", "Acme", "Quarterly", "salary", "revenue is", "hunter2", "jane")) {
            assertFalse(all.contains(secret), "'" + secret + "' kept in:\n" + all);
        }
    }

    private static IssueEvent log(String template, Throwable thrown, Object... args) {
        return LogIssueRules.classify("com.econz.crm.communication.GmailService", false, template, args,
                "x failed " + java.util.Arrays.toString(args), thrown, null, null);
    }

    @Test
    void logArgumentsThatCouldHoldAnythingAreDropped() {
        IssueEvent file = log("Failed to attach file {}: {}", new java.io.IOException("Acme salary Priya.xlsx is locked"),
                "Acme salary Priya.xlsx", "could not open Acme salary Priya.xlsx");
        nothingPrivate(file);
        assertEquals("Failed to attach file {}: {} (IOException)", file.title());
        nothingPrivate(log("[X] failed for {}: {}", null, "Priya Raman", "Deal Acme Quarterly revenue is 40 lakh"));
        nothingPrivate(log("Gemini failed {}: {}", null, 500, "{\"error\": \"the answer: Acme revenue is high\"}"));
        nothingPrivate(log("Upload failed: {}", new IllegalStateException("Priya Raman already belongs to Acme")));
    }

    @Test
    void whatExplainsTheFailureIsStillKept() {
        IssueEvent e = log("Push failed (status {}, attempt {}) for {}: {}", null, "FAILED", 2, UUID.randomUUID(),
                "403 Forbidden\nPOST https://x\n{\"reason\": \"insufficientPermissions\", \"note\": \"Acme\"}");
        assertTrue(e.detail().contains("status FAILED, attempt 2) for <id>: 403 Forbidden"), e.detail());
        IssueEvent timeout = log("Sync failed: {}", new java.net.SocketTimeoutException("Read timed out"), "Read timed out");
        assertTrue(timeout.detail().contains("Read timed out"), timeout.detail());
        assertEquals("<insufficientPermissions, insufficient permission>", IssueSanitizer.knownPartsOnly(
                "Insufficient Permission for Priya {\"reason\": \"insufficientPermissions\"}"));
    }

    @Test
    void anotherLibrarysBracketedValuesAreDropped() {
        IssueEvent e = LogIssueRules.classify("org.apache.catalina.core.ContainerBase", true,
                "Servlet threw exception [Acme salary of Priya] with root cause", null, "same", null, null, null);
        nothingPrivate(e);
    }

    @Test
    void browserReportsKeepOnlyKnownShapes() {
        IssueEvent crash = ClientIssueController.toEvent(new ClientIssueController.ClientIssue("CRASH",
                "Error: could not save Priya Raman of Acme", "Error: could not save Priya Raman of Acme\n    at save (https://x/main.js:1:2)",
                "/contacts", List.of()), null);
        nothingPrivate(crash);
        assertTrue(crash.detail().contains("main.js:1:2"), crash.detail());
        nothingPrivate(ClientIssueController.toEvent(new ClientIssueController.ClientIssue("CRASH",
                "RuntimeError: NG0100: value changed. Previous value: Priya Raman", null, "/x", null), null));
        IssueEvent type = ClientIssueController.toEvent(new ClientIssueController.ClientIssue("CRASH",
                "TypeError: Cannot read properties of undefined (reading 'name')", null, "/x", null), null);
        assertTrue(type.title().contains("reading 'name'"), type.title());
        assertEquals("Slow in the browser: GET /companies/{id}", ClientIssueController.safeMessage(IssueEvent.Kind.SLOW_REQUEST,
                "Slow in the browser: GET /companies/" + UUID.randomUUID() + "?search=Priya"));
        assertNull(ClientIssueController.safeMessage(IssueEvent.Kind.REQUEST_FAILED, "Priya Raman said something"));
    }
}

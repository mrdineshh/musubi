package com.econz.crm.issues;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Nothing private may reach the issue tables. */
class IssueSanitizerTest {

    private static String clean(String text) {
        return IssueSanitizer.clean(text, 2000);
    }

    private static void gone(String text, String... secrets) {
        String out = clean(text);
        for (String secret : secrets) assertFalse(out.contains(secret), "'" + secret + "' left in: " + out);
    }

    @Test
    void removesTokensKeysAndPasswords() {
        gone("Authorization: Bearer abc.def-ghi123 failed", "abc.def-ghi123");
        gone("token eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiIxIn0.c2ln rejected", "eyJzdWIiOiIxIn0");
        gone("access ya29.a0AfH6SMBx-short expired", "a0AfH6SMBx");
        gone("login password=hunter2 refresh_token: 1//0gabcdefghijklmnopqrstuvwx", "hunter2", "0gabcdefghij");
        gone("channel 9f8a7b6c5d4e3f2a1b0c9d8e7f6a5b4c3d2e1f00 unknown", "9f8a7b6c5d4e3f2a");
    }

    @Test
    void removesPeopleAndTheirData() {
        gone("Could not email jane.doe@customer.co.in about it", "jane.doe", "customer.co.in");
        gone("call +91 98765 43210 failed", "98765");
        gone("ERROR: duplicate key\n  Detail: Key (email)=(a@b.com) already exists.", "a@b.com", "(email)=");
        gone("Failing row contains (12, Acme Industries, secret deal).", "Acme Industries", "secret deal");
        gone("Value \"Acme Industries Private Limited\" is too long and 'Jane Doe' too", "Acme", "Jane Doe");
        gone("GET /api/v1/contacts?search=jane+doe returned 500", "jane+doe");
        gone("link /sign/AbC123tokenValue expired", "AbC123tokenValue");
        gone("Company 3fa85f64-5717-4562-b3fc-2c963f66afa6 missing", "3fa85f64");
    }

    @Test
    void keepsWhatSaysWhatBroke() {
        assertEquals("ERROR: column u1_0.is_active does not exist", clean("ERROR: column u1_0.is_active does not exist"));
        String sql = clean("relation \"system_issues\" does not exist");
        assertTrue(sql.contains("system_issues"), sql);
        String frame = "at com.econz.crm.meeting.CalendarWatchLifecycleService.renewWatch(CalendarWatchLifecycleService.java:123)";
        assertEquals(frame, clean(frame));
        assertEquals("can't reach the server", clean("can't reach the server"));
    }

    @Test
    void onlyTheFirstLineOfALibraryMessageIsKept() {
        assertEquals("403 Forbidden", IssueSanitizer.firstLine("403 Forbidden\n{\"body\": \"private\"}", 100));
        assertEquals("", IssueSanitizer.firstLine(null, 100));
    }
}

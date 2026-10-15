package com.econz.crm.communication;

import com.econz.crm.email.EmailSyncService;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.annotation.Transactional;

import java.lang.reflect.Method;
import java.util.Arrays;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

/**
 * Architectural guard against a production outage (database connection pool exhaustion).
 *
 * Refreshing a Google token needs a SECOND database connection. If a method that talks to Google is itself
 * @Transactional it already holds one connection, and a burst of such calls (e.g. many Gmail push notifications)
 * makes every request wait for a second connection nobody can get - all connections are stuck "idle in transaction"
 * and the whole CRM stops responding.
 *
 * Methods that call Google (or the token service) must therefore run WITHOUT a surrounding transaction; each
 * database step they perform opens its own short transaction.
 */
class TransactionBoundaryTest {

    private static boolean isTransactional(Class<?> type, String method) {
        return Arrays.stream(type.getDeclaredMethods())
                .filter(m -> m.getName().equals(method))
                .map(Method::getAnnotations)
                .anyMatch(a -> Arrays.stream(a).anyMatch(Transactional.class::isInstance));
    }

    @Test
    @DisplayName("Gmail methods that call Google must not hold a database transaction")
    void gmailServiceMethods() {
        for (String m : List.of("processHistoryUpdate", "catchUpHistory", "performFullResync", "reconcileThread",
                "setupWatch", "stopWatch", "sendEmail", "importThread", "downloadAttachment")) {
            assertFalse(isTransactional(GmailService.class, m),
                    "GmailService." + m + " talks to Google and must not be @Transactional (connection-pool deadlock)");
        }
    }

    @Test
    @DisplayName("Email sync methods that call Google must not hold a database transaction")
    void emailSyncServiceMethods() {
        for (String m : List.of("syncThread", "syncThreadByIdOrGmailId", "syncMessage", "reconcileThreadWithGmail")) {
            assertFalse(isTransactional(EmailSyncService.class, m),
                    "EmailSyncService." + m + " talks to Google and must not be @Transactional (connection-pool deadlock)");
        }
    }

    @Test
    @DisplayName("Meeting create / update / cancel push to Google Calendar and must not hold a database transaction")
    void meetingServiceMethods() {
        for (String m : List.of("create", "update", "cancel")) {
            assertFalse(isTransactional(com.econz.crm.meeting.MeetingService.class, m),
                    "MeetingService." + m + " talks to Google and must not be @Transactional (connection-pool deadlock)");
        }
    }

    @Test
    @DisplayName("short database-only steps keep their own transactions")
    void dbStepsStayTransactional() {
        assertTrue(isTransactional(EmailSyncService.class, "syncMessageDeletion"));
        assertTrue(isTransactional(EmailSyncService.class, "recordSyncSuccess"));
        assertTrue(isTransactional(EmailSyncService.class, "recordSyncFailure"));
        assertTrue(isTransactional(EmailIngestionService.class, "ingest"));
    }
}

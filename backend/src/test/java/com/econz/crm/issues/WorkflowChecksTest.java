package com.econz.crm.issues;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/** The workflow checks: what is reported, how often, and that nothing private is kept. */
class WorkflowChecksTest {

    private JdbcTemplate jdbc;
    private IssueRecorder recorder;
    private WorkflowChecks checks;

    @BeforeEach
    void setUp() {
        jdbc = mock(JdbcTemplate.class);
        recorder = mock(IssueRecorder.class);
        checks = new WorkflowChecks(jdbc, recorder);
        when(jdbc.queryForObject(anyString(), eq(Long.class))).thenReturn(0L);
        when(jdbc.queryForList(anyString(), eq(UUID.class))).thenReturn(List.of());
    }

    private void found(String sqlPart, long count) {
        when(jdbc.queryForObject(contains(sqlPart), eq(Long.class))).thenReturn(count);
    }

    @Test
    void nothingWrongReportsNothing() {
        assertEquals(0, checks.run());
        verify(recorder, never()).record(any());
        verify(recorder).flush();
    }

    @Test
    void aProblemIsReportedOncePerAffectedPersonWithCountsOnly() {
        UUID a = UUID.randomUUID(), b = UUID.randomUUID();
        found("FROM email_sync_retries WHERE status = 'PENDING'", 3);
        when(jdbc.queryForList(contains("email_sync_retries WHERE status = 'PENDING'"), eq(UUID.class))).thenReturn(List.of(a, b, a));

        assertEquals(1, checks.run());

        ArgumentCaptor<IssueEvent> seen = ArgumentCaptor.forClass(IssueEvent.class);
        verify(recorder, times(2)).record(seen.capture());
        assertEquals(List.of(a, b), seen.getAllValues().stream().map(IssueEvent::userId).toList());
        IssueEvent e = seen.getAllValues().get(0);
        assertEquals("Emails are waiting to be retried for too long", e.title());
        assertTrue(e.detail().startsWith("Found: 3 items affecting 2 people"));
        // one issue for everyone, not one per person
        assertEquals(seen.getAllValues().get(0).fingerprint(), seen.getAllValues().get(1).fingerprint());
    }

    @Test
    void aProblemWithNoOwnerIsReportedOnceWithNoPerson() {
        found("FROM outbox_events WHERE status IN", 1);
        checks.run();
        ArgumentCaptor<IssueEvent> seen = ArgumentCaptor.forClass(IssueEvent.class);
        verify(recorder).record(seen.capture());
        assertNull(seen.getValue().userId());
        assertTrue(seen.getValue().detail().startsWith("Found: 1 item\n"));
    }

    @Test
    void aLastingProblemIsNotReportedAgainStraightAway_butIsOnceItHasCleared() {
        found("FROM outbox_events WHERE status IN", 1);
        checks.run();
        checks.run();
        verify(recorder, times(1)).record(any());

        when(jdbc.queryForObject(contains("FROM outbox_events WHERE status IN"), eq(Long.class))).thenReturn(0L);
        checks.run();
        found("FROM outbox_events WHERE status IN", 2);
        checks.run();
        verify(recorder, times(2)).record(any());
    }

    @Test
    void aCheckThatCannotRunDoesNotStopTheOthers() {
        when(jdbc.queryForObject(contains("gmail_integration_state s LEFT JOIN"), eq(Long.class))).thenThrow(new RuntimeException("no such table"));
        found("FROM outbox_events WHERE status = 'DEAD'", 4);
        assertEquals(1, checks.run());
        verify(recorder).record(argThat(e -> e.title().startsWith("Events failed for good")));
    }

    @Test
    void everyCheckHasPlainWordsAndNoPlaceholdersForPrivateData() {
        for (WorkflowChecks.Check c : WorkflowChecks.CHECKS) {
            assertFalse(c.title().isBlank());
            assertFalse(c.meaning().isBlank());
            assertTrue(c.countSql().toLowerCase().stripLeading().startsWith("select "), c.key());
            assertFalse(c.countSql().toLowerCase().contains("email_address") || c.countSql().toLowerCase().contains("subject"), c.key());
        }
        assertEquals(WorkflowChecks.CHECKS.size(), WorkflowChecks.CHECKS.stream().map(WorkflowChecks.Check::key).distinct().count());
    }
}

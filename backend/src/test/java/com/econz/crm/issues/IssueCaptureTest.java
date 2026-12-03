package com.econz.crm.issues;

import com.econz.crm.audit.AuditTrailInterceptor;
import com.econz.crm.common.exception.ForbiddenException;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.slf4j.LoggerFactory;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;

class IssueCaptureTest {

    private static IssueEvent log(String logger, boolean error, String template, String message, Throwable thrown) {
        return LogIssueRules.classify(logger, error, template, null, message, thrown, null, null);
    }

    @Test
    void errorsAndQuietIntegrationFailuresAreKept() {
        IssueEvent crash = log("com.econz.crm.common.exception.GlobalExceptionHandler", true, "Unhandled exception",
                "Unhandled exception", new IllegalStateException("boom for jane@x.com"));
        assertEquals(IssueEvent.Source.SERVER, crash.source());
        assertEquals("Unhandled exception (IllegalStateException)", crash.title());
        assertFalse(crash.detail().contains("jane@x.com"));

        IssueEvent calendar = log("com.econz.crm.meeting.MeetingService", false,
                "[MeetingService] Could not push update to Google Calendar ({}): {}",
                "[MeetingService] Could not push update to Google Calendar (FAILED): 503 Service Unavailable", null);
        assertEquals(IssueEvent.Source.GOOGLE, calendar.source());
        assertEquals(0, calendar.baseSeverity());

        assertEquals(IssueEvent.Source.AI, log("com.econz.crm.assistant.AssistantController", false,
                "[Assistant] model call failed: {}", "[Assistant] model call failed: timeout", null).source());
    }

    @Test
    void whatIsExpectedIsLeftOut() {
        // only the person can fix these
        assertNull(log("com.econz.crm.campaign.CampaignSendWorker", false, "[CampaignSend] Sender {} must reconnect Google; holding the queue: {}",
                "[CampaignSend] Sender 1 must reconnect Google; holding the queue: x", null));
        // refusals working as intended, and ordinary warnings
        assertNull(log("com.econz.crm.communication.GmailWebhookController", false, "[GmailWebhook] Rejected push request with missing/invalid Pub/Sub token",
                "[GmailWebhook] Rejected push request with missing/invalid Pub/Sub token", null));
        assertNull(log("com.econz.crm.user.UserService", false, "Login rejected: could not {}", "Login rejected: could not x", null));
        assertNull(log("com.econz.crm.meeting.MeetingService", false, "Skipping attendee", "Skipping attendee", null));
        // the browser went away
        assertNull(log("org.apache.catalina.core.Container", true, "Servlet failed", "Servlet failed", new java.io.IOException("Broken pipe")));
        // the recorder's own trouble must never feed itself
        assertNull(log("com.econz.crm.issues.IssueRecorder", true, "Could not save", "Could not save", null));
    }

    @Test
    void repeatsShareAFingerprintAndDifferentPlacesDoNot() {
        String logger = "com.econz.crm.campaign.CampaignSendWorker";
        IssueEvent first = log(logger, false, "[CampaignSend] Send {} failed: {}", "[CampaignSend] Send 1 failed: a", null);
        IssueEvent second = log(logger, false, "[CampaignSend] Send {} failed: {}", "[CampaignSend] Send 2 failed: b", null);
        assertEquals(first.fingerprint(), second.fingerprint());
        assertFalse(first.fingerprint().equals(log(logger, false, "[CampaignSend] Queue failed", "[CampaignSend] Queue failed", null).fingerprint()));
    }

    @Test
    void aFailedJobIsNamed() {
        IssueEvent job = LogIssueRules.jobFailure("campaign-send", new IllegalStateException("x"));
        assertEquals(IssueEvent.Kind.JOB_FAILED, job.kind());
        assertTrue(job.title().contains("campaign-send"));
        assertNotNull(LogIssueRules.jobFailure("outbox-publish", new IllegalStateException("must reconnect")));
    }

    @Test
    void theAppenderTurnsALogLineIntoAnIssue() {
        IssueStore store = mock(IssueStore.class);
        IssueRecorder recorder = new IssueRecorder(store);
        IssueLogAppender appender = new IssueLogAppender(recorder);
        appender.attach();
        try {
            LoggerFactory.getLogger("com.econz.crm.meeting.Probe").warn("Calendar push failed: {}", "503");
            recorder.flush();
        } finally {
            appender.detach();
        }
        ArgumentCaptor<IssueEvent> saved = ArgumentCaptor.forClass(IssueEvent.class);
        verify(store).save(saved.capture(), anyLong(), any(), any(), any());
        assertEquals("Calendar push failed: {}", saved.getValue().title());
    }

    @Test
    void repeatsAreCountedOnceAndKeptWhenTheDatabaseIsDown() {
        IssueStore store = mock(IssueStore.class);
        doThrow(new IllegalStateException("down")).doNothing().when(store).save(any(), anyLong(), any(), any(), any());
        IssueRecorder recorder = new IssueRecorder(store);
        IssueEvent event = new IssueEvent(IssueEvent.Source.SERVER, IssueEvent.Kind.ERROR, "t", "l", "d", "", 1, UUID.randomUUID());
        recorder.record(event);
        recorder.record(event);
        recorder.flush();                                       // fails, kept
        recorder.flush();                                       // still waiting before the next try
        verify(store, times(1)).save(any(), anyLong(), any(), any(), any());
        ReflectionTestUtils.setField(recorder, "retryAt", 0L);
        recorder.record(event);
        recorder.flush();
        ArgumentCaptor<Long> hits = ArgumentCaptor.forClass(Long.class);
        verify(store, times(2)).save(any(), hits.capture(), any(), any(), any());
        assertEquals(List.of(2L, 3L), hits.getAllValues());
    }

    @Test
    void browserReportsAreCleanedAndUnknownKindsIgnored() {
        IssueEvent crash = ClientIssueController.toEvent(new ClientIssueController.ClientIssue("CRASH",
                "TypeError: cannot read name of jane@x.com", "at a (main.js:1)", "/contacts/3fa85f64-5717-4562-b3fc-2c963f66afa6?x=Jane",
                List.of("button#btn-save.primary", "a.link Jane Doe", "div")), null);
        assertEquals("/contacts/{id}", crash.location());
        assertFalse(crash.detail().contains("jane@x.com"));
        assertFalse(crash.detail().contains("Jane"));
        assertTrue(crash.detail().contains("button#btn-save.primary"));
        assertNull(ClientIssueController.toEvent(new ClientIssueController.ClientIssue("ANYTHING", "m", null, null, null), null));
        assertEquals("/sign/{value}", ClientIssueController.toEvent(
                new ClientIssueController.ClientIssue("CRASH", "m", null, "/sign/abcdef", null), null).location());
    }

    @Test
    void onlyASuperAdminSeesTheIssues() {
        IssueStore store = mock(IssueStore.class);
        SystemIssueController controller = new SystemIssueController(store, mock(RbacService.class), mock(IssueExplainer.class));
        User admin = User.builder().id(UUID.randomUUID()).build();
        assertThrows(ForbiddenException.class, () -> controller.list(admin, 0, 20, null, null, null));
        assertThrows(ForbiddenException.class, () -> controller.summary(admin));
        assertThrows(ForbiddenException.class, () -> controller.setStatus(admin, UUID.randomUUID(), new SystemIssueController.StatusChange("RESOLVED")));
        assertThrows(ForbiddenException.class, () -> controller.delete(admin, UUID.randomUUID()));
        assertThrows(ForbiddenException.class, () -> controller.explain(admin, UUID.randomUUID()));
        verifyNoInteractions(store);
    }

    @Test
    void theAuditTrailNeverRecordsTheAssistantRequestItself() {
        assertTrue(AuditTrailInterceptorAccess.assistant("/api/v1/assistant/chat/stream"));
        assertFalse(AuditTrailInterceptorAccess.assistant("/api/v1/assistant/conversations"));
    }

    /** The two package-level checks, reached from here. */
    private static final class AuditTrailInterceptorAccess {
        static boolean assistant(String path) {
            return (boolean) ReflectionTestUtils.invokeMethod(AuditTrailInterceptor.class, "isAssistantQuestion", path);
        }
    }
}

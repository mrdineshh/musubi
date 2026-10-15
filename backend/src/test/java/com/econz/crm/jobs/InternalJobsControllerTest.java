package com.econz.crm.jobs;

import com.econz.crm.communication.PubSubPushVerifier;
import com.econz.crm.meeting.CalendarEventWorker;
import com.econz.crm.worker.CrmEventWorker;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.http.HttpStatus;

import java.nio.charset.StandardCharsets;
import java.util.Base64;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/** Pub/Sub push deliveries and Cloud Scheduler triggers: must be authenticated, ack on success, retry on failure. */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class InternalJobsControllerTest {

    @Mock PubSubPushVerifier verifier;
    @Mock JobRegistry jobs;
    @Mock ObjectProvider<CrmEventWorker> crmEventWorker;
    @Mock CalendarEventWorker calendarEventWorker;
    @Mock CrmEventWorker crmWorker;

    private InternalJobsController controller;

    @BeforeEach
    void setUp() {
        controller = new InternalJobsController(verifier, jobs, new ObjectMapper(), crmEventWorker, calendarEventWorker);
        when(verifier.isAuthentic("Bearer ok")).thenReturn(true);
        when(crmEventWorker.getIfAvailable()).thenReturn(crmWorker);
    }

    private static String push(String payload) {
        String data = Base64.getEncoder().encodeToString(payload.getBytes(StandardCharsets.UTF_8));
        return "{\"message\":{\"data\":\"" + data + "\",\"messageId\":\"1\"},\"subscription\":\"projects/p/subscriptions/s\"}";
    }

    @Test
    @DisplayName("a request without a valid Google token is rejected and nothing runs")
    void rejectsUnauthenticated() throws Exception {
        assertEquals(HttpStatus.UNAUTHORIZED, controller.calendarEvents(push("{}"), "Bearer fake").getStatusCode());
        assertEquals(HttpStatus.UNAUTHORIZED, controller.crmEvents(push("{}"), null).getStatusCode());
        assertEquals(HttpStatus.UNAUTHORIZED, controller.runJob("outbox-publish", null).getStatusCode());
        verifyNoInteractions(calendarEventWorker, crmWorker, jobs);
    }

    @Test
    @DisplayName("a calendar notification is decoded from the push envelope, processed, and acknowledged")
    void calendarEventAcknowledged() throws Exception {
        var res = controller.calendarEvents(push("{\"userId\":\"abc\"}"), "Bearer ok");

        assertEquals(HttpStatus.NO_CONTENT, res.getStatusCode());
        verify(calendarEventWorker).processMessageData("{\"userId\":\"abc\"}");
    }

    @Test
    @DisplayName("a processing failure returns 500 so Pub/Sub redelivers the message")
    void failureIsRetried() throws Exception {
        doThrow(new RuntimeException("sync failed")).when(calendarEventWorker).processMessageData(any());

        assertEquals(HttpStatus.INTERNAL_SERVER_ERROR, controller.calendarEvents(push("{}"), "Bearer ok").getStatusCode());
    }

    @Test
    @DisplayName("a body that is not a push envelope is acknowledged (it could never succeed)")
    void malformedIsDropped() throws Exception {
        assertEquals(HttpStatus.NO_CONTENT, controller.calendarEvents("not json", "Bearer ok").getStatusCode());
        verifyNoInteractions(calendarEventWorker);
    }

    @Test
    @DisplayName("a CRM event is handed to the event worker")
    void crmEventProcessed() throws Exception {
        assertEquals(HttpStatus.NO_CONTENT, controller.crmEvents(push("{\"eventId\":\"e\"}"), "Bearer ok").getStatusCode());
        verify(crmWorker).processMessage("{\"eventId\":\"e\"}");
    }

    @Test
    @DisplayName("Cloud Scheduler can run a known job; unknown jobs are 404 and a failing job is 500")
    void jobs() {
        when(jobs.run("outbox-publish")).thenReturn(JobRegistry.Result.RAN);
        when(jobs.run("nope")).thenReturn(JobRegistry.Result.UNKNOWN);
        when(jobs.run("calendar-reconciliation")).thenThrow(new RuntimeException("boom"));

        assertEquals(HttpStatus.OK, controller.runJob("outbox-publish", "Bearer ok").getStatusCode());
        assertEquals(HttpStatus.NOT_FOUND, controller.runJob("nope", "Bearer ok").getStatusCode());
        assertEquals(HttpStatus.INTERNAL_SERVER_ERROR, controller.runJob("calendar-reconciliation", "Bearer ok").getStatusCode());
    }
}

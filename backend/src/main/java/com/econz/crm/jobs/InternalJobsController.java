package com.econz.crm.jobs;

import com.econz.crm.communication.PubSubPushVerifier;
import com.econz.crm.meeting.CalendarEventWorker;
import com.econz.crm.worker.CrmEventWorker;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.Map;

/**
 * Entry points for Google Cloud, not for users: Pub/Sub push deliveries and Cloud Scheduler job triggers.
 *
 * They replace the always-running pull subscribers and timers, so the backend can run with a throttled CPU
 * (request-based billing). The Firebase filter lets /api/v1/internal/** through; authenticity comes from the OIDC
 * token Google attaches (same service account and audience as the Gmail push subscription), checked here and failing
 * closed. A 2xx response acknowledges a Pub/Sub message; anything else makes Pub/Sub redeliver it (and eventually
 * dead-letter it).
 */
@RestController
@RequestMapping("/api/v1/internal")
@RequiredArgsConstructor
@Slf4j
public class InternalJobsController {

    private final PubSubPushVerifier verifier;
    private final JobRegistry jobs;
    private final ObjectMapper objectMapper;
    private final ObjectProvider<CrmEventWorker> crmEventWorker;
    private final CalendarEventWorker calendarEventWorker;

    @PostMapping("/jobs/{name}")
    public ResponseEntity<Map<String, String>> runJob(@PathVariable String name,
                                                        @RequestHeader(value = "Authorization", required = false) String auth) {
        if (!verifier.isAuthentic(auth)) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        try {
            JobRegistry.Result r = jobs.run(name);
            if (r == JobRegistry.Result.UNKNOWN) return ResponseEntity.status(HttpStatus.NOT_FOUND).build();
            return ResponseEntity.ok(Map.of("job", name, "result", r.name()));
        } catch (Exception e) {
            log.error("[InternalJobs] Job '{}' failed: {}", name, e.getMessage(), e);
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(Map.of("job", name, "result", "FAILED"));
        }
    }

    @PostMapping("/pubsub/crm-events")
    public ResponseEntity<Void> crmEvents(@RequestBody String body,
                                          @RequestHeader(value = "Authorization", required = false) String auth) {
        return deliver(body, auth, "crm-events", data -> {
            CrmEventWorker worker = crmEventWorker.getIfAvailable();
            if (worker == null) throw new IllegalStateException("CrmEventWorker is not enabled");
            worker.processMessage(data);
        });
    }

    @PostMapping("/pubsub/calendar-events")
    public ResponseEntity<Void> calendarEvents(@RequestBody String body,
                                               @RequestHeader(value = "Authorization", required = false) String auth) {
        return deliver(body, auth, "calendar-events", calendarEventWorker::processMessageData);
    }

    private interface MessageHandler { void handle(String data) throws Exception; }

    private ResponseEntity<Void> deliver(String body, String auth, String what, MessageHandler handler) {
        if (!verifier.isAuthentic(auth)) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        String data;
        try {
            JsonNode message = objectMapper.readTree(body).path("message");
            String encoded = message.path("data").asText("");
            data = new String(Base64.getDecoder().decode(encoded), StandardCharsets.UTF_8);
        } catch (Exception e) {
            // A body that is not a Pub/Sub push envelope can never succeed: acknowledge it so it is not redelivered.
            log.warn("[InternalJobs] Dropping malformed {} push body: {}", what, e.getMessage());
            return ResponseEntity.noContent().build();
        }
        try {
            handler.handle(data);
            return ResponseEntity.noContent().build();
        } catch (Exception e) {
            log.error("[InternalJobs] Processing {} message failed (will be redelivered): {}", what, e.getMessage(), e);
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).build();
        }
    }
}

package com.econz.crm.jobs;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Runs the background jobs on an in-process timer: local development, or a deployment with an always-on CPU.
 * Production sets {@code app.scheduling.in-process=false} and lets Cloud Scheduler trigger the same jobs over HTTP.
 */
@Component
@ConditionalOnProperty(name = "app.scheduling.in-process", havingValue = "true", matchIfMissing = true)
@RequiredArgsConstructor
@Slf4j
public class InProcessScheduler {

    private final JobRegistry jobs;

    @Scheduled(fixedDelayString = "${app.pubsub.publisher.poll-delay-ms:5000}")
    void outbox() { run("outbox-publish"); }

    @Scheduled(fixedDelay = 600_000, initialDelay = 120_000)
    void googleConnectionCheck() { run("google-connection-check"); }

    @Scheduled(fixedDelay = 30_000, initialDelay = 75_000)
    void campaignJourney() { run("campaign-journey-tick"); }

    @Scheduled(fixedDelay = 900_000, initialDelay = 420_000)
    void workflowCheck() { run("workflow-check"); }

    @Scheduled(fixedDelay = 3_600_000, initialDelay = 300_000)
    void contractReminders() { run("contract-reminders"); }

    @Scheduled(fixedDelay = 60_000, initialDelay = 90_000)
    void meetingReminders() { run("meeting-reminders"); }

    @Scheduled(fixedDelay = 30_000, initialDelay = 60_000)
    void campaignSend() { run("campaign-send"); }

    @Scheduled(fixedDelay = 120_000, initialDelay = 90_000)
    void emailRetry() { run("email-sync-retry"); }

    @Scheduled(fixedDelay = 600_000, initialDelay = 60_000)
    void staleReaper() { run("calendar-stale-reaper"); }

    @Scheduled(fixedDelayString = "${app.gmail.watch.renewal-interval-ms:86400000}", initialDelayString = "300000")
    void gmailRenewal() { run("gmail-watch-renewal"); }

    @Scheduled(fixedDelayString = "${app.gmail.reconciliation.interval-ms:86400000}", initialDelayString = "1800000")
    void gmailReconcile() { run("gmail-reconciliation"); }

    @Scheduled(fixedDelayString = "${app.calendar.watch.renewal-interval-ms:21600000}")
    void calendarRenewal() { run("calendar-watch-renewal"); }

    @Scheduled(fixedDelayString = "${app.calendar.reconciliation.interval-ms:86400000}")
    void calendarReconcile() { run("calendar-reconciliation"); }

    private void run(String name) {
        try {
            jobs.run(name);
        } catch (Exception e) {
            log.error("[InProcessScheduler] Job '{}' failed: {}", name, e.getMessage(), e);
        }
    }
}

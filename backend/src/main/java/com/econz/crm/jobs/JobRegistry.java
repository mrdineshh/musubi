package com.econz.crm.jobs;

import com.econz.crm.campaign.CampaignJourneyEngine;
import com.econz.crm.campaign.CampaignSendWorker;
import com.econz.crm.email.EmailSyncRetryScheduler;
import com.econz.crm.googleauth.GoogleConnectionChecker;
import com.econz.crm.email.GmailReconciliationScheduler;
import com.econz.crm.email.GmailWatchRenewalScheduler;
import com.econz.crm.meeting.CalendarReconciliationScheduler;
import com.econz.crm.meeting.CalendarStaleJobReaper;
import com.econz.crm.meeting.CalendarWatchRenewalScheduler;
import com.econz.crm.outbox.OutboxPublisher;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Component;

import java.util.Set;

/**
 * Every periodic background job, runnable by name.
 *
 * In production the jobs are triggered by Cloud Scheduler calling {@code POST /api/v1/internal/jobs/{name}} (see
 * {@link InternalJobsController}), so the backend does not need an always-running CPU. Locally (and whenever
 * {@code app.scheduling.in-process=true}) {@link InProcessScheduler} calls the same entries on a timer.
 *
 * Jobs are idempotent and safe to run on several instances at once (per-user leases / advisory locks).
 */
@Component
@RequiredArgsConstructor
@Slf4j
public class JobRegistry {

    public static final Set<String> NAMES = Set.of(
            "outbox-publish", "email-sync-retry", "calendar-stale-reaper",
            "gmail-watch-renewal", "gmail-reconciliation",
            "calendar-watch-renewal", "calendar-reconciliation", "campaign-send", "campaign-journey-tick", "google-connection-check",
            "meeting-reminders", "contract-reminders", "workflow-check");

    public enum Result { RAN, DISABLED, UNKNOWN }

    private final OutboxPublisher outboxPublisher;
    private final CalendarStaleJobReaper staleJobReaper;
    private final CalendarWatchRenewalScheduler calendarWatchRenewal;
    private final CampaignSendWorker campaignSendWorker;
    private final CampaignJourneyEngine campaignJourneyEngine;
    private final com.econz.crm.campaign.CampaignScheduleService campaignSchedule;
    private final GoogleConnectionChecker googleConnectionChecker;
    private final com.econz.crm.meeting.MeetingNotifier meetingNotifier;
    private final com.econz.crm.contract.ContractSigningService contractSigning;
    private final com.econz.crm.contract.ContractManagerFollowUp contractManagerFollowUp;
    private final com.econz.crm.contract.ContractFxService contractFx;
    private final com.econz.crm.contract.ContractRenewalService contractRenewals;
    // These exist only when their feature flag is on
    private final ObjectProvider<EmailSyncRetryScheduler> emailSyncRetry;
    private final ObjectProvider<GmailWatchRenewalScheduler> gmailWatchRenewal;
    private final ObjectProvider<GmailReconciliationScheduler> gmailReconciliation;
    private final ObjectProvider<CalendarReconciliationScheduler> calendarReconciliation;

    /** The jobs that run rarely enough to record every run; the others would bury everything else in the audit log. */
    private static final Set<String> AUDITED_RUNS = Set.of("contract-reminders", "gmail-watch-renewal", "gmail-reconciliation",
            "calendar-watch-renewal", "calendar-reconciliation");

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.econz.crm.audit.AuditLogService auditLogs;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.econz.crm.issues.IssueRecorder issues;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.econz.crm.issues.WorkflowChecks workflowChecks;

    /** Runs the job and records it: every failure, and each run of the infrequent jobs. */
    public Result run(String name) {
        if (name == null || !NAMES.contains(name)) return Result.UNKNOWN;
        try {
            Result result = execute(name);
            if (result == Result.RAN && AUDITED_RUNS.contains(name)) record("SYSTEM_JOB_RUN", "System job ran: " + name);
            return result;
        } catch (RuntimeException e) {
            record("SYSTEM_JOB_FAILED", "System job failed: " + name + " (" + e.getClass().getSimpleName() + ")");
            if (issues != null) {
                issues.record(com.econz.crm.issues.LogIssueRules.jobFailure(name, e));
                issues.flush();
            }
            throw e;
        }
    }

    private void purgeAuditLogs() {
        if (auditLogs != null) auditLogs.purgeExpired();
    }

    private void purgeIssues() {
        if (issues != null) issues.purgeExpired();
    }

    private void record(String action, String description) {
        if (auditLogs != null) auditLogs.log(null, action, "SYSTEM", null, description, null, null, null);
    }

    private Result execute(String name) {
        long start = System.currentTimeMillis();
        Result result = switch (name) {
            case "workflow-check" -> {
                if (workflowChecks == null) yield Result.DISABLED;
                workflowChecks.run();
                yield Result.RAN;
            }
            case "outbox-publish" -> { outboxPublisher.publishPendingEvents(); yield Result.RAN; }
            case "calendar-stale-reaper" -> { staleJobReaper.reapStaleJobs(); yield Result.RAN; }
            case "google-connection-check" -> { googleConnectionChecker.checkAll(); yield Result.RAN; }
            case "campaign-journey-tick" -> { campaignJourneyEngine.tick(); campaignSchedule.runDue(); yield Result.RAN; }
            case "meeting-reminders" -> { meetingNotifier.sendReminders(); yield Result.RAN; }
            // The hourly job also carries other housekeeping, so no extra scheduler entry is needed
            case "contract-reminders" -> { contractSigning.sendDueReminders(); contractManagerFollowUp.run(); contractFx.refreshIfStale(); contractRenewals.createDueRenewalDeals(); purgeAuditLogs(); purgeIssues(); yield Result.RAN; }
            case "campaign-send" -> { campaignSendWorker.processQueue(); yield Result.RAN; }
            case "calendar-watch-renewal" -> { calendarWatchRenewal.renewExpiringChannels(); yield Result.RAN; }
            case "email-sync-retry" -> {
                EmailSyncRetryScheduler s = emailSyncRetry.getIfAvailable();
                if (s == null) yield Result.DISABLED;
                s.retryDueItems();
                yield Result.RAN;
            }
            case "gmail-watch-renewal" -> {
                GmailWatchRenewalScheduler s = gmailWatchRenewal.getIfAvailable();
                if (s == null) yield Result.DISABLED;
                s.renewExpiringWatches();
                yield Result.RAN;
            }
            case "gmail-reconciliation" -> {
                GmailReconciliationScheduler s = gmailReconciliation.getIfAvailable();
                if (s == null) yield Result.DISABLED;
                s.reconcileAllTrackedThreads();
                yield Result.RAN;
            }
            case "calendar-reconciliation" -> {
                CalendarReconciliationScheduler s = calendarReconciliation.getIfAvailable();
                if (s == null) yield Result.DISABLED;
                s.reconcileAllConnectedUsers();
                yield Result.RAN;
            }
            default -> Result.UNKNOWN;
        };
        if (result == Result.RAN) {
            log.info("[JobRegistry] Job '{}' finished in {} ms", name, System.currentTimeMillis() - start);
        }
        return result;
    }
}

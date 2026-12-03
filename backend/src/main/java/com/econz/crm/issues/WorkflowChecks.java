package com.econz.crm.issues;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Looks for work that has quietly stopped: nothing throws, so no log line would ever report it. Each check counts rows
 * that should not exist (an expired mailbox watch, an email that gave up retrying, an event that was never published)
 * and, when there are any, records one issue on the Bugs page. Only counts and ids are kept, never names or text.
 *
 * <p>Read-only. Runs from the {@code workflow-check} job about every 15 minutes. While a problem lasts it is reported
 * again only every few hours, so its hit count means "times noticed", not "times checked".</p>
 */
@Component
@Slf4j
public class WorkflowChecks {

    private static final long REPORT_AGAIN_MS = 6L * 3_600_000L;
    private static final int MAX_PEOPLE = 50;

    /** One thing to look for. {@code countSql} counts the rows at fault; {@code peopleSql} (optional) lists who they belong to. */
    record Check(String key, IssueEvent.Source source, String title, String location, int severity,
                 String countSql, String peopleSql, String meaning) {}

    static final List<Check> CHECKS = List.of(
            // ── Gmail ───────────────────────────────────────────────────────────────────────────────────────
            new Check("gmail-watch", IssueEvent.Source.GOOGLE, "Gmail is not being watched for new mail", "mail sync", 2,
                    """
                    SELECT count(*) FROM gmail_integration_state s LEFT JOIN gmail_watch_state w ON w.user_id = s.user_id
                    WHERE s.integration_status = 'CONNECTED' AND (w.id IS NULL OR w.watch_active = false OR w.watch_expiry < now())
                    """,
                    """
                    SELECT s.user_id FROM gmail_integration_state s LEFT JOIN gmail_watch_state w ON w.user_id = s.user_id
                    WHERE s.integration_status = 'CONNECTED' AND (w.id IS NULL OR w.watch_active = false OR w.watch_expiry < now())
                    """,
                    "People whose Gmail is connected but has no live watch, so new mail is not noticed until the next full check."),
            new Check("gmail-error", IssueEvent.Source.GOOGLE, "Gmail connection is in an error state", "mail sync", 1,
                    "SELECT count(*) FROM gmail_integration_state WHERE integration_status = 'ERROR'",
                    "SELECT user_id FROM gmail_integration_state WHERE integration_status = 'ERROR'",
                    "People whose Gmail connection failed with an error that is not simply a need to sign in again."),
            new Check("mail-retry-stuck", IssueEvent.Source.GOOGLE, "Emails are waiting to be retried for too long", "mail sync", 1,
                    "SELECT count(*) FROM email_sync_retries WHERE status = 'PENDING' AND created_at < now() - interval '2 hours'",
                    "SELECT DISTINCT user_id FROM email_sync_retries WHERE status = 'PENDING' AND created_at < now() - interval '2 hours'",
                    "Emails that failed to save more than two hours ago and are still waiting for another try."),
            new Check("mail-retry-gave-up", IssueEvent.Source.GOOGLE, "Emails gave up retrying and were not saved", "mail sync", 2,
                    "SELECT count(*) FROM email_sync_retries WHERE status = 'GAVE_UP' AND last_attempt_at > now() - interval '24 hours'",
                    "SELECT DISTINCT user_id FROM email_sync_retries WHERE status = 'GAVE_UP' AND last_attempt_at > now() - interval '24 hours'",
                    "Emails that could not be saved after every retry in the last day."),

            // ── Calendar ────────────────────────────────────────────────────────────────────────────────────
            new Check("calendar-watch", IssueEvent.Source.GOOGLE, "Calendar is not being watched for changes", "calendar sync", 2,
                    """
                    SELECT count(*) FROM google_calendar_integration_state s LEFT JOIN google_calendar_watch_state w ON w.user_id = s.user_id
                    WHERE s.integration_status = 'CONNECTED' AND (w.id IS NULL OR w.watch_active = false OR w.watch_expiry < now())
                    """,
                    """
                    SELECT s.user_id FROM google_calendar_integration_state s LEFT JOIN google_calendar_watch_state w ON w.user_id = s.user_id
                    WHERE s.integration_status = 'CONNECTED' AND (w.id IS NULL OR w.watch_active = false OR w.watch_expiry < now())
                    """,
                    "People whose calendar is connected but has no live watch, so changes are only picked up by the periodic check."),
            new Check("calendar-sync-failing", IssueEvent.Source.GOOGLE, "Calendar sync keeps failing", "calendar sync", 1,
                    """
                    SELECT count(*) FROM google_calendar_integration_state
                    WHERE integration_status = 'CONNECTED' AND last_sync_error_at IS NOT NULL
                      AND last_sync_error_at > now() - interval '3 hours'
                      AND (last_successful_sync IS NULL OR last_successful_sync < last_sync_error_at - interval '3 hours')
                    """,
                    """
                    SELECT user_id FROM google_calendar_integration_state
                    WHERE integration_status = 'CONNECTED' AND last_sync_error_at IS NOT NULL
                      AND last_sync_error_at > now() - interval '3 hours'
                      AND (last_successful_sync IS NULL OR last_successful_sync < last_sync_error_at - interval '3 hours')
                    """,
                    "Connected calendars that failed to sync recently and have not synced successfully for hours."),
            new Check("calendar-sync-stuck", IssueEvent.Source.GOOGLE, "A calendar sync has been running for too long", "calendar sync", 1,
                    "SELECT count(*) FROM calendar_sync_jobs WHERE status = 'RUNNING' AND started_at < now() - interval '30 minutes'",
                    "SELECT DISTINCT user_id FROM calendar_sync_jobs WHERE status = 'RUNNING' AND started_at < now() - interval '30 minutes'",
                    "Calendar syncs that started more than half an hour ago and have not finished."),

            // ── Campaigns ───────────────────────────────────────────────────────────────────────────────────
            new Check("campaign-queue-old", IssueEvent.Source.SERVER, "Campaign emails are waiting to be sent for too long", "campaigns", 1,
                    """
                    SELECT count(*) FROM campaign_sends s JOIN campaigns c ON c.id = s.campaign_id
                    WHERE s.status = 'QUEUED' AND c.status = 'ACTIVE' AND s.queued_at < now() - interval '6 hours'
                    """,
                    """
                    SELECT DISTINCT s.sender_user_id FROM campaign_sends s JOIN campaigns c ON c.id = s.campaign_id
                    WHERE s.status = 'QUEUED' AND c.status = 'ACTIVE' AND s.queued_at < now() - interval '6 hours'
                    """,
                    "Emails of running campaigns that were queued more than six hours ago and have not gone out (the sender's daily limit can cause this)."),
            new Check("campaign-send-stuck", IssueEvent.Source.SERVER, "A campaign email is stuck while sending", "campaigns", 2,
                    "SELECT count(*) FROM campaign_sends WHERE status = 'SENDING' AND claimed_at < now() - interval '30 minutes'",
                    "SELECT DISTINCT sender_user_id FROM campaign_sends WHERE status = 'SENDING' AND claimed_at < now() - interval '30 minutes'",
                    "Emails that were picked up for sending more than half an hour ago and neither went out nor failed."),
            new Check("campaign-send-failures", IssueEvent.Source.SERVER, "Many campaign emails failed to send", "campaigns", 1,
                    "SELECT CASE WHEN count(*) >= 5 THEN count(*) ELSE 0 END FROM campaign_sends WHERE status = 'FAILED' AND queued_at > now() - interval '24 hours'",
                    "SELECT DISTINCT sender_user_id FROM campaign_sends WHERE status = 'FAILED' AND queued_at > now() - interval '24 hours'",
                    "Five or more campaign emails failed in the last day (a few failures are normal, for example a wrong address)."),
            new Check("journey-overdue", IssueEvent.Source.SERVER, "People in a campaign journey are overdue for their next step", "campaigns", 1,
                    """
                    SELECT count(*) FROM campaign_contacts m JOIN campaigns c ON c.id = m.campaign_id
                    WHERE m.journey_status = 'ACTIVE' AND c.status = 'ACTIVE' AND m.next_run_at < now() - interval '2 hours'
                    """,
                    null,
                    "People in a running journey whose next step was due more than two hours ago and has not happened."),
            new Check("campaign-sender-offline", IssueEvent.Source.GOOGLE, "A running campaign's sender is not connected to Gmail", "campaigns", 1,
                    """
                    SELECT count(*) FROM campaigns c LEFT JOIN gmail_integration_state g ON g.user_id = c.owner_id
                    WHERE c.status = 'ACTIVE' AND (g.id IS NULL OR g.integration_status <> 'CONNECTED')
                    """,
                    """
                    SELECT c.owner_id FROM campaigns c LEFT JOIN gmail_integration_state g ON g.user_id = c.owner_id
                    WHERE c.status = 'ACTIVE' AND (g.id IS NULL OR g.integration_status <> 'CONNECTED')
                    """,
                    "Running campaigns whose owner, the only sender, has no working Gmail connection, so nothing can go out."),

            // ── Contracts and deals ─────────────────────────────────────────────────────────────────────────
            new Check("contract-deal-not-won", IssueEvent.Source.SERVER, "A contract was signed but its deal was not moved to Closed Won", "contracts", 2,
                    """
                    SELECT count(*) FROM contracts k JOIN deals d ON d.id = k.deal_id
                    WHERE k.status IN ('CUSTOMER_SIGNED', 'COMPLETED') AND k.updated_at < now() - interval '15 minutes'
                      AND d.deal_stage IS DISTINCT FROM 'Closed Won'
                    """,
                    null,
                    "Orders the customer has signed whose deal is still in another stage."),

            // ── Events between parts of the system ──────────────────────────────────────────────────────────
            new Check("events-waiting", IssueEvent.Source.JOB, "Events are waiting to be published", "event queue", 1,
                    "SELECT count(*) FROM outbox_events WHERE status IN ('PENDING', 'FAILED') AND created_at < now() - interval '30 minutes' AND created_at > now() - interval '7 days'",
                    null,
                    "Events that should have been published within minutes and have been waiting for more than half an hour."),
            new Check("events-dead", IssueEvent.Source.JOB, "Events failed for good and need a look", "event queue", 2,
                    "SELECT count(*) FROM outbox_events WHERE status = 'DEAD' AND updated_at > now() - interval '24 hours'",
                    null,
                    "Events that used up every attempt in the last day and will not be tried again."));

    private final JdbcTemplate jdbc;
    private final IssueRecorder recorder;
    private final Map<String, Long> reportedAt = new ConcurrentHashMap<>();

    @Value("${app.issues.checks.enabled:true}")
    private boolean enabled = true;

    public WorkflowChecks(JdbcTemplate jdbc, IssueRecorder recorder) {
        this.jdbc = jdbc;
        this.recorder = recorder;
    }

    /** Runs every check once. A check that cannot run (for example a missing table) is skipped and never stops the others. */
    public int run() {
        if (!enabled) return 0;
        int found = 0;
        for (Check check : CHECKS) {
            try {
                Long count = jdbc.queryForObject(check.countSql(), Long.class);
                if (count == null || count == 0) {
                    reportedAt.remove(check.key());   // it cleared: if it comes back it is reported at once
                    continue;
                }
                found++;
                long now = System.currentTimeMillis();
                Long last = reportedAt.get(check.key());
                if (last != null && now - last < REPORT_AGAIN_MS) continue;
                reportedAt.put(check.key(), now);
                report(check, count);
            } catch (RuntimeException e) {
                log.warn("[WorkflowChecks] Check '{}' could not run: {}", check.key(), e.getClass().getSimpleName());
            }
        }
        recorder.flush();
        return found;
    }

    private void report(Check check, long count) {
        List<UUID> people = check.peopleSql() == null ? List.of()
                : jdbc.queryForList(check.peopleSql(), UUID.class).stream().filter(java.util.Objects::nonNull).distinct().limit(MAX_PEOPLE).toList();
        String detail = "Found: " + count + (count == 1 ? " item" : " items")
                + (people.isEmpty() ? "" : " affecting " + people.size() + (people.size() == 1 ? " person" : " people"))
                + "\nMeaning: " + check.meaning();
        IssueEvent base = new IssueEvent(check.source(), IssueEvent.Kind.WARNING, check.title(), check.location(), detail,
                "check:" + check.key(), check.severity(), null);
        if (people.isEmpty()) {
            recorder.record(base);
        } else {
            for (UUID p : people) {
                recorder.record(new IssueEvent(base.source(), base.kind(), base.title(), base.location(), base.detail(),
                        base.groupKey(), base.baseSeverity(), p));
            }
        }
    }
}

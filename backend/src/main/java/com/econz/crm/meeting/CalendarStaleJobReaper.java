package com.econz.crm.meeting;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;
import java.util.List;

/**
 * Marks calendar sync jobs that have been "RUNNING" for too long as FAILED.
 *
 * A job stays RUNNING forever if its instance is stopped or crashes mid-sync (Cloud Run scales instances
 * down at any time). Without this, the job list and the sync health shown to users is misleading.
 * A real sync finishes in seconds, so 15 minutes is a safe threshold even with several instances running.
 */
@Component
@RequiredArgsConstructor
@Slf4j
public class CalendarStaleJobReaper {

    static final Duration STALE_AFTER = Duration.ofMinutes(15);

    private final CalendarSyncJobRepository syncJobRepository;

    @Scheduled(fixedDelay = 600_000, initialDelay = 60_000)
    public void reapStaleJobs() {
        Instant cutoff = Instant.now().minus(STALE_AFTER);
        List<CalendarSyncJob> stale = syncJobRepository.findByStatus(CalendarSyncJobStatus.RUNNING).stream()
                .filter(j -> j.getStartedAt() != null && j.getStartedAt().isBefore(cutoff))
                .toList();
        if (stale.isEmpty()) return;

        Instant now = Instant.now();
        for (CalendarSyncJob job : stale) {
            job.setStatus(CalendarSyncJobStatus.FAILED);
            job.setCompletedAt(now);
            job.setErrorMessage("Interrupted: the sync did not finish (instance stopped or timed out).");
            syncJobRepository.save(job);
        }
        log.warn("[CalendarStaleJobReaper] Marked {} stale RUNNING sync job(s) as FAILED", stale.size());
    }
}

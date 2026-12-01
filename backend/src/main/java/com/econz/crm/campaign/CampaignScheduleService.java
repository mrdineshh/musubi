package com.econz.crm.campaign;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.EnumSet;
import java.util.List;
import java.util.UUID;

/**
 * Starts scheduled campaigns on their start date, completes running ones after their end date, and reminds owners the
 * day before about campaigns still in draft. Runs from the "campaign-journey-tick" job, every minute.
 *
 * Dates are dates, not moments, so they are read in India time like the rest of the CRM: a campaign starts at
 * {@code app.campaigns.schedule-start-hour} (09:00 by default) on its start date, and ends when its end date is over
 * (from midnight, the day after). Each campaign is handled in its own transaction, so one failing does not hold up the
 * others, and the campaign is locked while it is handled, so several instances running the job do no harm.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class CampaignScheduleService {

    static final ZoneId ZONE = ZoneId.of("Asia/Kolkata");
    /**
     * Reminders go out in the first minutes after the start hour. A short window (several job runs, in case one is
     * missed) means a reminder the owner has deleted does not keep coming back all day.
     */
    private static final int REMINDER_MINUTES = 15;

    private final CampaignRepository campaigns;
    private final CampaignService campaignService;
    private final CampaignProperties props;
    private final PlatformTransactionManager txManager;

    public void runDue() {
        runDue(ZonedDateTime.now(ZONE));
    }

    void runDue(ZonedDateTime now) {
        if (!props.isSendingEnabled()) return;
        TransactionTemplate tx = new TransactionTemplate(txManager);
        LocalDate today = now.toLocalDate();

        List<UUID> toStart = tx.execute(s -> campaigns.findScheduledStartingBy(today).stream()
                .filter(c -> !now.isBefore(c.getStartDate().atTime(props.getScheduleStartHour(), 0).atZone(ZONE)))
                .map(Campaign::getId).toList());
        if (toStart != null) {
            for (UUID id : toStart) {
                try {
                    campaignService.startScheduled(id);
                } catch (Exception e) {
                    log.warn("[CampaignSchedule] Could not start campaign {}: {}", id, e.getMessage());
                }
            }
        }

        List<UUID> toEnd = tx.execute(s -> campaigns.findEndedBefore(today, EnumSet.of(CampaignStatus.ACTIVE, CampaignStatus.PAUSED))
                .stream().map(Campaign::getId).toList());
        if (toEnd != null) {
            for (UUID id : toEnd) {
                try {
                    campaignService.endIfDue(id, today);
                } catch (Exception e) {
                    log.warn("[CampaignSchedule] Could not end campaign {}: {}", id, e.getMessage());
                }
            }
        }
        if (now.getHour() == props.getScheduleStartHour() && now.getMinute() < REMINDER_MINUTES) {
            LocalDate tomorrow = today.plusDays(1);
            List<UUID> unscheduled = tx.execute(s -> campaigns.findByStatusAndStartDate(CampaignStatus.DRAFT, tomorrow)
                    .stream().map(Campaign::getId).toList());
            if (unscheduled != null) {
                for (UUID id : unscheduled) {
                    try {
                        campaignService.remindIfUnscheduled(id, tomorrow);
                    } catch (Exception e) {
                        log.warn("[CampaignSchedule] Could not remind about campaign {}: {}", id, e.getMessage());
                    }
                }
            }
        }
        if ((toStart != null && !toStart.isEmpty()) || (toEnd != null && !toEnd.isEmpty())) {
            log.info("[CampaignSchedule] Run finished: due to start={}, due to end={}",
                    toStart == null ? 0 : toStart.size(), toEnd == null ? 0 : toEnd.size());
        }
    }
}

package com.econz.crm.meeting;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

import java.util.List;

/**
 * Meetings are linked to a Contact when an attendee's address matches one. Attendees that were unknown when the
 * meeting was logged and have become Contacts since (created in the CRM, or imported from Gmail) are linked here, once
 * at start-up, so existing meetings catch up. New cases are linked whenever the event is next synced or opened.
 * Idempotent and cheap: only meetings that still have unknown attendees are looked at.
 */
@Component
@RequiredArgsConstructor
@Slf4j
public class MeetingRelinkOnStartup {

    private final MeetingRepository meetingRepository;
    private final MeetingService meetingService;

    @EventListener(ApplicationReadyEvent.class)
    public void onReady() {
        Thread t = new Thread(this::relinkAll, "meeting-relink");
        t.setDaemon(true);
        t.start();
    }

    void relinkAll() {
        try {
            List<Meeting> candidates = meetingRepository.findMeetingsWithUnknownAttendees();
            int linked = 0;
            for (Meeting m : candidates) {
                try {
                    if (meetingService.relinkUnknownAttendees(m.getId())) linked++;
                } catch (Exception e) {
                    log.warn("[MeetingRelink] Could not relink meeting {}: {}", m.getId(), e.getMessage());
                }
            }
            log.info("[MeetingRelink] Checked {} meeting(s) with unknown attendees, {} gained a Contact link", candidates.size(), linked);
        } catch (Exception e) {
            log.warn("[MeetingRelink] Start-up relink skipped: {}", e.getMessage());
        }
    }
}

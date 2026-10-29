package com.econz.crm.meeting;

import com.econz.crm.notification.NotificationService;
import com.econz.crm.notification.NotificationService.Draft;
import com.econz.crm.notification.NotificationType;
import com.econz.crm.user.User;
import com.econz.crm.user.UserRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** Tells the CRM users on a meeting (attendees and the organizer) when it changes, and shortly before it starts. */
@Component
@RequiredArgsConstructor
@Slf4j
public class MeetingNotifier {

    /** How far ahead a reminder goes out. */
    static final Duration REMINDER_LEAD = Duration.ofMinutes(15);

    private final MeetingRepository meetingRepository;
    private final UserRepository userRepository;
    private final NotificationService notificationService;

    /** A meeting someone changed or cancelled in the CRM. */
    @Transactional(readOnly = true)
    public void changed(UUID meetingId, User actor, boolean cancelled) {
        Meeting m = meetingRepository.findById(meetingId).orElse(null);
        if (m == null) return;
        String title = m.getTitle() != null ? m.getTitle() : "(No title)";
        String by = actor != null ? actor.getDisplayName() : "Someone";
        Draft draft = Draft.of(
                cancelled ? NotificationType.MEETING_CANCELLED : NotificationType.MEETING_UPDATED, "MEETING",
                cancelled ? "Meeting cancelled" : "Meeting updated",
                by + (cancelled ? " cancelled \"" : " updated \"") + title + "\".",
                m.getId(), title, null);
        recipients(m).values().forEach(u -> notificationService.notify(u, actor, draft));
    }

    /** Called by the scheduler: reminders for meetings starting within the lead time. Safe to run repeatedly. */
    @Transactional(readOnly = true)
    public void sendReminders() {
        Instant now = Instant.now();
        List<Meeting> due = meetingRepository.findStartingBetween(now, now.plus(REMINDER_LEAD));
        for (Meeting m : due) {
            String title = m.getTitle() != null ? m.getTitle() : "(No title)";
            long minutes = Math.max(1, Duration.between(now, m.getStartTime()).toMinutes());
            Draft draft = Draft.of(NotificationType.MEETING_REMINDER, "MEETING",
                    "Meeting starting soon",
                    "\"" + title + "\" starts in about " + minutes + " min.",
                    m.getId(), title, null)
                    .withPriority("HIGH")
                    .withDedupe("meeting-reminder:" + m.getId() + ":" + m.getStartTime().getEpochSecond());
            recipients(m).values().forEach(u -> notificationService.notify(u, null, draft));
        }
    }

    private Map<UUID, User> recipients(Meeting m) {
        Map<UUID, User> out = new LinkedHashMap<>();
        if (m.getOrganizerEmail() != null) {
            userRepository.findByEmailIgnoreCase(m.getOrganizerEmail()).ifPresent(u -> out.put(u.getId(), u));
        }
        for (MeetingAttendee a : m.getAttendees()) {
            if (a.getCrmUser() != null) out.put(a.getCrmUser().getId(), a.getCrmUser());
        }
        return out;
    }
}

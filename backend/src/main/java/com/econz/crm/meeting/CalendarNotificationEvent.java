package com.econz.crm.meeting;

import lombok.*;

import java.time.Instant;
import java.util.UUID;

/**
 * Lightweight message published to Pub/Sub when a Google Calendar push notification is received.
 *
 * Contains only the metadata required by the CalendarEventWorker to identify the target
 * user/calendar and trigger incremental synchronization.
 *
 * Security & Design:
 *   - Contains NO Calendar event payloads or descriptions.
 *   - Contains NO OAuth tokens or user credentials.
 */
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
@ToString
public class CalendarNotificationEvent {

    /** Unique correlation identifier for this notification message. */
    private UUID notificationId;

    /** The CRM user who owns the watched calendar integration. */
    private UUID userId;

    /** Google Calendar ID (e.g. "primary"). */
    private String calendarId;

    /** The events.watch() channel ID header (X-Goog-Channel-ID). */
    private String channelId;

    /** The Google resource ID header (X-Goog-Resource-ID). */
    private String resourceId;

    /** The resource state header (X-Goog-Resource-State), e.g. "exists". */
    private String resourceState;

    /** Notification sequence counter header (X-Goog-Message-Number). */
    private String messageNumber;

    /** Timestamp when the webhook received the notification. */
    private Instant receivedAt;
}

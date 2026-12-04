package com.econz.crm.meeting;

import com.google.api.client.auth.oauth2.BearerToken;
import com.google.api.client.auth.oauth2.Credential;
import com.google.api.client.googleapis.javanet.GoogleNetHttpTransport;
import com.google.api.client.json.gson.GsonFactory;
import com.google.api.services.calendar.Calendar;
import com.google.api.services.calendar.model.*;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.security.GeneralSecurityException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/**
 * Wrapper around the Google Calendar Java API client.
 *
 * Responsibilities:
 *   - Build authenticated Calendar clients from user OAuth tokens.
 *   - Insert Calendar events (with optional Google Meet conference creation).
 *   - Update and cancel Calendar events.
 *   - List events using incremental sync (syncToken) and full sync.
 *   - Manage events.watch() push notification channels.
 *
 * All calendar-facing operations stay on the backend.
 * Tokens NEVER flow to the Angular frontend or Chrome extension in response bodies.
 */
@Service
@Slf4j
public class GoogleCalendarService {

    private static final String APPLICATION_NAME = "Musubi";
    private static final GsonFactory JSON_FACTORY = GsonFactory.getDefaultInstance();

    @Value("${app.calendar.webhook.url:}")
    private String webhookUrl;

    // ─── Client construction ──────────────────────────────────────────────────

    public Calendar buildClient(String accessToken) {
        try {
            Credential credential = new Credential(BearerToken.authorizationHeaderAccessMethod())
                    .setAccessToken(accessToken);
            return new Calendar.Builder(
                    GoogleNetHttpTransport.newTrustedTransport(),
                    JSON_FACTORY,
                    credential)
                    .setApplicationName(APPLICATION_NAME)
                    .build();
        } catch (GeneralSecurityException | IOException e) {
            throw new RuntimeException("Failed to initialize Google Calendar client", e);
        }
    }

    // ─── Event creation ───────────────────────────────────────────────────────

    /**
     * Inserts a new event into Google Calendar.
     * When addGoogleMeet=true, creates a Google Meet conference.
     * sendUpdates="all" causes Google to send invitation emails to all attendees.
     *
     * @return CalendarEventResult with the assigned eventId, calendarId, and Meet URL.
     */
    public CalendarEventResult insertEvent(
            String accessToken,
            String title,
            String description,
            Instant startTime,
            Instant endTime,
            String timeZone,
            String location,
            boolean addGoogleMeet,
            List<String> attendeeEmails) throws IOException {
        return insertEvent(accessToken, title, description, startTime, endTime, timeZone, location, addGoogleMeet, attendeeEmails, null, null);
    }

    public CalendarEventResult insertEvent(
            String accessToken,
            String title,
            String description,
            Instant startTime,
            Instant endTime,
            String timeZone,
            String location,
            boolean addGoogleMeet,
            List<String> attendeeEmails,
            String organizerEmail,
            String organizerDisplayName) throws IOException {

        Calendar service = buildClient(accessToken);
        String calendarId = "primary";

        Event event = new Event()
                .setSummary(title)
                .setDescription(description)
                .setLocation(location);

        // Organizer & Creator
        if (organizerEmail != null && !organizerEmail.isBlank()) {
            event.setOrganizer(new Event.Organizer()
                    .setEmail(organizerEmail.trim())
                    .setDisplayName(organizerDisplayName)
                    .setSelf(true));
            event.setCreator(new Event.Creator()
                    .setEmail(organizerEmail.trim())
                    .setDisplayName(organizerDisplayName)
                    .setSelf(true));
        }

        // Set start/end with timezone
        String tz = (timeZone != null && !timeZone.isBlank()) ? timeZone : "UTC";
        event.setStart(new EventDateTime()
                .setDateTime(new com.google.api.client.util.DateTime(startTime.toEpochMilli()))
                .setTimeZone(tz));
        event.setEnd(new EventDateTime()
                .setDateTime(new com.google.api.client.util.DateTime(endTime.toEpochMilli()))
                .setTimeZone(tz));

        // Attendees: include organizer as accepted attendee so Google Calendar marks host and user can view in extension
        List<EventAttendee> attendees = new ArrayList<>();
        Set<String> seenEmails = new HashSet<>();

        if (organizerEmail != null && !organizerEmail.isBlank()) {
            attendees.add(new EventAttendee()
                    .setEmail(organizerEmail.trim())
                    .setDisplayName(organizerDisplayName)
                    .setOrganizer(true)
                    .setResponseStatus("accepted"));
            seenEmails.add(organizerEmail.trim().toLowerCase());
        }

        if (attendeeEmails != null && !attendeeEmails.isEmpty()) {
            for (String email : attendeeEmails) {
                if (email == null || email.isBlank()) continue;
                String norm = email.trim().toLowerCase();
                if (seenEmails.add(norm)) {
                    attendees.add(new EventAttendee().setEmail(norm));
                }
            }
        }

        if (!attendees.isEmpty()) {
            event.setAttendees(attendees);
        }

        // Google Meet conference
        if (addGoogleMeet) {
            ConferenceData conferenceData = new ConferenceData();
            CreateConferenceRequest createRequest = new CreateConferenceRequest()
                    .setRequestId(UUID.randomUUID().toString())
                    .setConferenceSolutionKey(new ConferenceSolutionKey().setType("hangoutsMeet"));
            conferenceData.setCreateRequest(createRequest);
            event.setConferenceData(conferenceData);
        }

        Calendar.Events.Insert insertRequest = service.events()
                .insert(calendarId, event)
                .setSendUpdates("all");

        if (addGoogleMeet) {
            insertRequest.setConferenceDataVersion(1);
        }

        Event created = insertRequest.execute();
        log.info("[GoogleCalendarService] Created Calendar event: id={}", created.getId());

        String meetUrl = extractMeetUrl(created);
        return new CalendarEventResult(created.getId(), calendarId, meetUrl, created.getICalUID());
    }

    /**
     * Updates an existing Calendar event. Sends update notifications to attendees.
     */
    public void updateEvent(String accessToken, String calendarId, String eventId,
                             String title, String description, Instant startTime, Instant endTime,
                             String timeZone, String location, List<String> attendeeEmails) throws IOException {
        Calendar service = buildClient(accessToken);
        Event event = service.events().get(calendarId, eventId).execute();

        if (title != null) event.setSummary(title);
        if (description != null) event.setDescription(description);
        if (location != null) event.setLocation(location);
        String tz = (timeZone != null && !timeZone.isBlank()) ? timeZone : "UTC";
        if (startTime != null) {
            event.setStart(new EventDateTime()
                    .setDateTime(new com.google.api.client.util.DateTime(startTime.toEpochMilli()))
                    .setTimeZone(tz));
        }
        if (endTime != null) {
            event.setEnd(new EventDateTime()
                    .setDateTime(new com.google.api.client.util.DateTime(endTime.toEpochMilli()))
                    .setTimeZone(tz));
        }
        if (attendeeEmails != null) {
            java.util.Map<String, EventAttendee> existing = new java.util.HashMap<>();
            if (event.getAttendees() != null) {
                for (EventAttendee ea : event.getAttendees()) {
                    if (ea.getEmail() != null) existing.put(ea.getEmail().toLowerCase(), ea);
                }
            }
            List<EventAttendee> attendees = new ArrayList<>();
            for (String email : attendeeEmails) {
                if (email == null) continue;
                EventAttendee ea = existing.get(email.toLowerCase());
                attendees.add(ea != null ? ea : new EventAttendee().setEmail(email));
            }
            event.setAttendees(attendees);
        }

        service.events().update(calendarId, eventId, event)
                .setSendUpdates("all")
                .execute();
        log.info("[GoogleCalendarService] Updated Calendar event: id={}", eventId);
    }

    /**
     * Cancels a Calendar event by updating its status to "cancelled".
     */
    public void cancelEvent(String accessToken, String calendarId, String eventId) throws IOException {
        Calendar service = buildClient(accessToken);
        Event event = service.events().get(calendarId, eventId).execute();
        event.setStatus("cancelled");
        service.events().update(calendarId, eventId, event)
                .setSendUpdates("all")
                .execute();
        log.info("[GoogleCalendarService] Cancelled Calendar event: id={}", eventId);
    }

    // ─── Incremental sync ─────────────────────────────────────────────────────

    /**
     * Performs an incremental sync using an existing syncToken.
     * Paginates through all result pages, returning changed/deleted events and the new syncToken.
     *
     * If Google returns 410 GONE (sync token expired/invalid), returns SyncResult.needsFullSync().
     */
    public SyncResult listIncrementalEvents(String accessToken, String calendarId, String syncToken) {
        try {
            Calendar service = buildClient(accessToken);
            List<Event> all = new ArrayList<>();
            String pageToken = null;
            String nextSyncToken = null;

            do {
                Calendar.Events.List request = service.events()
                        .list(calendarId)
                        .setSyncToken(syncToken)
                        .setShowDeleted(true)
                        .setMaxResults(250)
                        .setPageToken(pageToken);

                Events events = request.execute();
                if (events.getItems() != null) {
                    all.addAll(events.getItems());
                }
                pageToken = events.getNextPageToken();
                if (events.getNextSyncToken() != null) {
                    nextSyncToken = events.getNextSyncToken();
                }
            } while (pageToken != null);

            return new SyncResult(false, all, nextSyncToken);
        } catch (com.google.api.client.googleapis.json.GoogleJsonResponseException e) {
            if (e.getStatusCode() == 410) {
                log.warn("[GoogleCalendarService] Sync token expired (410 GONE) for calendar={}. Full sync needed.", calendarId);
                return SyncResult.needsFullSync();
            }
            throw new RuntimeException("Calendar incremental sync failed", e);
        } catch (IOException e) {
            throw new RuntimeException("Calendar incremental sync failed", e);
        }
    }

    /**
     * Performs a full sync starting from timeMin (or 3 months back if null).
     * Paginates through all events from timeMin onwards, captures expanded recurring instances
     * and deleted events, and returns the nextSyncToken.
     * Used on initial connect or when incremental sync token is invalidated.
     */
    public SyncResult listFullSync(String accessToken, String calendarId, Instant timeMin) {
        try {
            Calendar service = buildClient(accessToken);
            if (timeMin == null) {
                timeMin = Instant.now().minus(java.time.Duration.ofDays(30L * 3));
            }
            List<Event> all = new ArrayList<>();
            String pageToken = null;
            String nextSyncToken = null;

            do {
                Calendar.Events.List request = service.events()
                        .list(calendarId)
                        .setTimeMin(new com.google.api.client.util.DateTime(timeMin.toEpochMilli()))
                        // Recurring events are expanded into occurrences; without an upper bound an endless series
                        // would expand for years. Occurrences further out arrive when the series is next changed.
                        .setTimeMax(new com.google.api.client.util.DateTime(
                                Instant.now().plus(java.time.Duration.ofDays(365)).toEpochMilli()))
                        .setShowDeleted(true)
                        .setSingleEvents(true)
                        .setMaxResults(250)
                        .setPageToken(pageToken);

                Events events = request.execute();
                if (events.getItems() != null) {
                    all.addAll(events.getItems());
                }
                pageToken = events.getNextPageToken();
                if (events.getNextSyncToken() != null) {
                    nextSyncToken = events.getNextSyncToken();
                }
            } while (pageToken != null);

            return new SyncResult(false, all, nextSyncToken);
        } catch (IOException e) {
            throw new RuntimeException("Calendar full sync failed", e);
        }
    }

    /** Fetches one event from the user's own calendar; null if it does not exist there. */
    public Event getEvent(String accessToken, String calendarId, String eventId) {
        try {
            return buildClient(accessToken).events().get(calendarId, eventId).execute();
        } catch (com.google.api.client.googleapis.json.GoogleJsonResponseException e) {
            if (e.getStatusCode() == 404) return null;
            throw new RuntimeException("Calendar event lookup failed", e);
        } catch (IOException e) {
            throw new RuntimeException("Calendar event lookup failed", e);
        }
    }

    /**
     * Backward-compatible overload for maxMonthsBack.
     */
    public SyncResult listFullSync(String accessToken, String calendarId, int maxMonthsBack) {
        Instant minTime = Instant.now().minus(java.time.Duration.ofDays(30L * maxMonthsBack));
        return listFullSync(accessToken, calendarId, minTime);
    }

    /**
     * Lists every event in a time window around "now" (paginated), including cancelled
     * events so deletions in Google Calendar are propagated to the CRM.
     * Recurring events are expanded to single instances (unique event ids).
     * Does not rely on sync tokens, so it is safe to call on every manual/auto sync.
     *
     * @throws RuntimeException wrapping the underlying IOException; a Google 401/403
     *         is preserved as the cause so callers can detect an expired token.
     */
    public List<Event> listWindowEvents(String accessToken, String calendarId,
                                        int monthsBack, int monthsForward) {
        try {
            Calendar service = buildClient(accessToken);
            Instant now = Instant.now();
            Instant minTime = now.minus(java.time.Duration.ofDays(30L * monthsBack));
            Instant maxTime = now.plus(java.time.Duration.ofDays(30L * monthsForward));

            List<Event> all = new ArrayList<>();
            String pageToken = null;
            do {
                Calendar.Events.List request = service.events()
                        .list(calendarId)
                        .setTimeMin(new com.google.api.client.util.DateTime(minTime.toEpochMilli()))
                        .setTimeMax(new com.google.api.client.util.DateTime(maxTime.toEpochMilli()))
                        .setSingleEvents(true)
                        .setShowDeleted(true)
                        .setMaxResults(250)
                        .setPageToken(pageToken);
                Events page = request.execute();
                if (page.getItems() != null) all.addAll(page.getItems());
                pageToken = page.getNextPageToken();
            } while (pageToken != null);
            return all;
        } catch (IOException e) {
            throw new RuntimeException("Calendar window sync failed", e);
        }
    }


    // ─── Push watch ───────────────────────────────────────────────────────────

    /**
     * Registers a push notification watch channel for the user's calendar.
     * Returns the channel ID, resource ID, and expiration time from Google.
     */
    public WatchResult watchCalendar(String accessToken, String calendarId) throws IOException {
        if (webhookUrl == null || webhookUrl.isBlank()) {
            // No default on purpose: a guessed URL would send this calendar's notifications to the wrong environment.
            throw new IllegalStateException("CALENDAR_WEBHOOK_URL is not configured; cannot register a Calendar push channel.");
        }
        Calendar service = buildClient(accessToken);
        String channelId = UUID.randomUUID().toString();
        String token = UUID.randomUUID().toString();

        Channel channel = new Channel()
                .setId(channelId)
                .setType("web_hook")
                .setAddress(webhookUrl)
                .setToken(token);

        Channel result = service.events().watch(calendarId, channel).execute();
        Instant expiry = Instant.ofEpochMilli(result.getExpiration());
        log.info("[GoogleCalendarService] Watch created: channelId={}, expiry={}", channelId, expiry);
        return new WatchResult(channelId, result.getResourceId(), token, expiry);
    }

    /**
     * Stops a push notification channel (called on disconnect or renewal).
     */
    public void stopWatch(String accessToken, String channelId, String resourceId) {
        try {
            Calendar service = buildClient(accessToken);
            Channel channel = new Channel().setId(channelId).setResourceId(resourceId);
            service.channels().stop(channel).execute();
            log.info("[GoogleCalendarService] Watch stopped: channelId={}", channelId);
        } catch (com.google.api.client.http.HttpResponseException e) {
            // 404: Google no longer knows the channel (already stopped on disconnect, or expired). That is the outcome we want.
            if (e.getStatusCode() == 404) {
                log.info("[GoogleCalendarService] Watch channel already gone: channelId={}", channelId);
            } else {
                log.warn("[GoogleCalendarService] Failed to stop watch channel {}: {}", channelId, e.getStatusCode());
            }
        } catch (IOException e) {
            log.warn("[GoogleCalendarService] Failed to stop watch channel {}: {}", channelId, e.getClass().getSimpleName());
        }
    }

    // ─── Helpers ──────────────────────────────────────────────────────────────

    private String extractMeetUrl(Event event) {
        if (event.getConferenceData() == null) return null;
        List<EntryPoint> entryPoints = event.getConferenceData().getEntryPoints();
        if (entryPoints == null) return null;
        return entryPoints.stream()
                .filter(e -> "video".equals(e.getEntryPointType()))
                .map(EntryPoint::getUri)
                .findFirst()
                .orElse(null);
    }

    // ─── Result records ───────────────────────────────────────────────────────

    public record CalendarEventResult(String eventId, String calendarId, String meetUrl, String icalUid) {
        public CalendarEventResult(String eventId, String calendarId, String meetUrl) {
            this(eventId, calendarId, meetUrl, null);
        }
    }

    public record WatchResult(String channelId, String resourceId, String token, Instant expiry) {}

    public record SyncResult(boolean fullSyncNeeded, List<Event> events, String nextSyncToken) {
        public static SyncResult needsFullSync() {
            return new SyncResult(true, List.of(), null);
        }
    }
}

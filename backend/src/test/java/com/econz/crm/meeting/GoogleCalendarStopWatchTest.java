package com.econz.crm.meeting;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import com.google.api.client.json.gson.GsonFactory;
import com.google.api.client.testing.http.MockHttpTransport;
import com.google.api.client.testing.http.MockLowLevelHttpResponse;
import com.google.api.services.calendar.Calendar;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;

import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.spy;

/**
 * Stopping a calendar watch that Google no longer knows (404: already stopped on disconnect, or expired) is the outcome
 * we want, so it must not be logged as a warning (warnings become issues on the Bugs page). Other failures still warn.
 */
class GoogleCalendarStopWatchTest {

    private final ListAppender<ILoggingEvent> logs = new ListAppender<>();
    private final Logger logger = (Logger) LoggerFactory.getLogger(GoogleCalendarService.class);

    @BeforeEach
    void listen() {
        logs.start();
        logger.addAppender(logs);
    }

    @AfterEach
    void stopListening() {
        logger.detachAppender(logs);
    }

    private GoogleCalendarService answering(int status) {
        MockHttpTransport transport = new MockHttpTransport.Builder()
                .setLowLevelHttpResponse(new MockLowLevelHttpResponse().setStatusCode(status)
                        .setContentType("application/json").setContent("{\"error\":{\"code\":" + status + ",\"message\":\"x\"}}"))
                .build();
        Calendar client = new Calendar.Builder(transport, GsonFactory.getDefaultInstance(), null).setApplicationName("test").build();
        GoogleCalendarService service = spy(new GoogleCalendarService());
        doReturn(client).when(service).buildClient(anyString());
        return service;
    }

    private boolean warned() {
        return logs.list.stream().anyMatch(e -> e.getLevel() == Level.WARN);
    }

    @Test
    void aChannelGoogleNoLongerKnowsIsNotAWarning() {
        answering(404).stopWatch("token", "channel-1", "resource-1");
        assertTrue(!warned(), "a 404 must not warn");
        assertTrue(logs.list.stream().anyMatch(e -> e.getFormattedMessage().contains("already gone")));
    }

    @Test
    void aRealFailureStillWarns() {
        answering(403).stopWatch("token", "channel-1", "resource-1");
        assertTrue(warned(), "a refused stop must still warn");
    }

    @Test
    void aStoppedChannelIsLoggedAsStopped() {
        answering(204).stopWatch("token", "channel-1", "resource-1");
        assertTrue(!warned());
        assertTrue(logs.list.stream().anyMatch(e -> e.getFormattedMessage().contains("Watch stopped")));
    }
}

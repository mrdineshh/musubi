package com.econz.crm.meeting;

import com.econz.crm.email.UserOAuthToken;
import com.econz.crm.googleauth.GoogleReauthRequiredException;
import com.econz.crm.googleauth.GoogleTokenService;
import com.econz.crm.user.User;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.io.IOException;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
public class CalendarWatchLifecycleServiceTest {

    @Mock
    private GoogleCalendarWatchStateRepository watchStateRepository;

    @Mock
    private GoogleCalendarIntegrationStateRepository integrationStateRepository;

    @Mock
    private GoogleCalendarService calendarService;

    @Mock
    private GoogleTokenService tokenService;

    @InjectMocks
    private CalendarWatchLifecycleService watchLifecycleService;

    private User testUser;
    private UserOAuthToken testToken;
    private GoogleCalendarWatchState activeWatch;
    private GoogleCalendarIntegrationState integrationState;

    @BeforeEach
    void setUp() {
        testUser = User.builder()
                .id(UUID.randomUUID())
                .name("Phase6 Test User")
                .email("p6user@econz.test")
                .isActive(true)
                .build();

        testToken = UserOAuthToken.builder()
                .id(UUID.randomUUID())
                .user(testUser)
                .provider("GOOGLE")
                .accessToken("mock-access-token")
                .build();

        activeWatch = GoogleCalendarWatchState.builder()
                .id(UUID.randomUUID())
                .user(testUser)
                .calendarId("primary")
                .channelId("channel-healthy-001")
                .resourceId("resource-001")
                .token("tok-abc")
                .watchExpiry(Instant.now().plus(72, ChronoUnit.HOURS)) // healthy: 72h away
                .watchActive(true)
                .watchStatus(WatchStatus.ACTIVE)
                .build();

        integrationState = GoogleCalendarIntegrationState.builder()
                .id(UUID.randomUUID())
                .user(testUser)
                .calendarId("primary")
                .integrationStatus(CalendarIntegrationStatus.CONNECTED)
                .build();
    }

    // ─── isHealthy ────────────────────────────────────────────────────────────

    @Test
    @DisplayName("isHealthy: returns true for an active watch expiring more than 48h away")
    void testIsHealthy_ActiveAndFarExpiry_ReturnsTrue() {
        assertTrue(watchLifecycleService.isHealthy(activeWatch));
    }

    @Test
    @DisplayName("isHealthy: returns false for null watchState")
    void testIsHealthy_Null_ReturnsFalse() {
        assertFalse(watchLifecycleService.isHealthy(null));
    }

    @Test
    @DisplayName("isHealthy: returns false when watchActive is false")
    void testIsHealthy_InactiveWatch_ReturnsFalse() {
        activeWatch.setWatchActive(false);
        assertFalse(watchLifecycleService.isHealthy(activeWatch));
    }

    @Test
    @DisplayName("isHealthy: returns false when expiry is within 48h renewal window")
    void testIsHealthy_ExpiringWithin48h_ReturnsFalse() {
        activeWatch.setWatchExpiry(Instant.now().plus(24, ChronoUnit.HOURS));
        assertFalse(watchLifecycleService.isHealthy(activeWatch));
    }

    @Test
    @DisplayName("isHealthy: returns false when status is FAILED")
    void testIsHealthy_FailedStatus_ReturnsFalse() {
        activeWatch.setWatchStatus(WatchStatus.FAILED);
        assertFalse(watchLifecycleService.isHealthy(activeWatch));
    }

    @Test
    @DisplayName("isHealthy: returns false when status is STOPPED")
    void testIsHealthy_StoppedStatus_ReturnsFalse() {
        activeWatch.setWatchStatus(WatchStatus.STOPPED);
        assertFalse(watchLifecycleService.isHealthy(activeWatch));
    }

    // ─── needsWatch ───────────────────────────────────────────────────────────

    @Test
    @DisplayName("needsWatch: returns true when no watch state exists for user")
    void testNeedsWatch_NoWatchState_ReturnsTrue() {
        when(watchStateRepository.findByUserId(testUser.getId())).thenReturn(Optional.empty());
        assertTrue(watchLifecycleService.needsWatch(testUser));
    }

    @Test
    @DisplayName("needsWatch: returns false when watch is healthy")
    void testNeedsWatch_HealthyWatch_ReturnsFalse() {
        when(watchStateRepository.findByUserId(testUser.getId())).thenReturn(Optional.of(activeWatch));
        assertFalse(watchLifecycleService.needsWatch(testUser));
    }

    @Test
    @DisplayName("needsWatch: returns true when watch is expiring soon")
    void testNeedsWatch_ExpiringSoon_ReturnsTrue() {
        activeWatch.setWatchExpiry(Instant.now().plus(20, ChronoUnit.HOURS));
        when(watchStateRepository.findByUserId(testUser.getId())).thenReturn(Optional.of(activeWatch));
        assertTrue(watchLifecycleService.needsWatch(testUser));
    }

    // ─── startWatch ───────────────────────────────────────────────────────────

    @Test
    @DisplayName("startWatch: returns ACTIVE immediately when watch is already healthy")
    void testStartWatch_AlreadyHealthy_SkipsRegistration() {
        when(watchStateRepository.findByUserId(testUser.getId())).thenReturn(Optional.of(activeWatch));
        when(tokenService.findAccessToken(testUser)).thenReturn(Optional.of(testToken.getAccessToken()));

        WatchStatus result = watchLifecycleService.startWatch(testUser, "primary");

        assertEquals(WatchStatus.ACTIVE, result);
        verifyNoInteractions(calendarService);
    }

    @Test
    @DisplayName("startWatch: registers new watch and saves ACTIVE state when none exists")
    void testStartWatch_NoExistingWatch_RegistersNew() throws Exception {
        when(watchStateRepository.findByUserId(testUser.getId())).thenReturn(Optional.empty());
        when(tokenService.findAccessToken(testUser)).thenReturn(Optional.of(testToken.getAccessToken()));
        when(calendarService.watchCalendar("mock-access-token", "primary"))
                .thenReturn(new GoogleCalendarService.WatchResult(
                        "new-channel-001", "new-resource-001", "new-token-001",
                        Instant.now().plus(30, java.time.temporal.ChronoUnit.DAYS)));

        WatchStatus result = watchLifecycleService.startWatch(testUser, "primary");

        assertEquals(WatchStatus.ACTIVE, result);
        ArgumentCaptor<GoogleCalendarWatchState> captor = ArgumentCaptor.forClass(GoogleCalendarWatchState.class);
        verify(watchStateRepository).save(captor.capture());
        assertEquals("new-channel-001", captor.getValue().getChannelId());
        assertTrue(captor.getValue().isWatchActive());
        assertEquals(WatchStatus.ACTIVE, captor.getValue().getWatchStatus());
    }

    @Test
    @DisplayName("startWatch: stops old channel before registering new one when watch is expiring")
    void testStartWatch_ExpiringWatch_StopsOldAndRegistersNew() throws Exception {
        activeWatch.setWatchExpiry(Instant.now().plus(20, ChronoUnit.HOURS)); // expiring soon
        when(watchStateRepository.findByUserId(testUser.getId())).thenReturn(Optional.of(activeWatch));
        when(tokenService.findAccessToken(testUser)).thenReturn(Optional.of(testToken.getAccessToken()));
        when(calendarService.watchCalendar("mock-access-token", "primary"))
                .thenReturn(new GoogleCalendarService.WatchResult(
                        "renewed-channel", "renewed-resource", "renewed-token",
                        Instant.now().plus(30, java.time.temporal.ChronoUnit.DAYS)));

        WatchStatus result = watchLifecycleService.startWatch(testUser, "primary");

        assertEquals(WatchStatus.ACTIVE, result);
        // Old channel should have been stopped
        verify(calendarService).stopWatch("mock-access-token", "channel-healthy-001", "resource-001");
        // New watch registered
        verify(calendarService).watchCalendar("mock-access-token", "primary");
    }

    @Test
    @DisplayName("startWatch: returns FAILED and marks REAUTH_REQUIRED when no OAuth token")
    void testStartWatch_NoOAuthToken_MarksReauthRequired() {
        when(tokenService.findAccessToken(testUser)).thenReturn(Optional.empty());
        when(integrationStateRepository.findByUserId(testUser.getId())).thenReturn(Optional.of(integrationState));

        WatchStatus result = watchLifecycleService.startWatch(testUser, "primary");

        assertEquals(WatchStatus.FAILED, result);
        verify(integrationStateRepository).save(integrationState);
        assertEquals(CalendarIntegrationStatus.REAUTH_REQUIRED, integrationState.getIntegrationStatus());
        verifyNoInteractions(calendarService);
        verify(watchStateRepository, never()).save(any());
    }

    @Test
    @DisplayName("startWatch: returns FAILED and saves FAILED state when Google API call throws")
    void testStartWatch_GoogleApiThrows_ReturnsFailed() throws Exception {
        when(watchStateRepository.findByUserId(testUser.getId())).thenReturn(Optional.empty());
        when(tokenService.findAccessToken(testUser)).thenReturn(Optional.of(testToken.getAccessToken()));
        when(calendarService.watchCalendar(any(), any()))
                .thenThrow(new IOException("Google API connection refused"));

        WatchStatus result = watchLifecycleService.startWatch(testUser, "primary");

        assertEquals(WatchStatus.FAILED, result);
        // registerNewWatch now always creates the entity before the API call,
        // so a FAILED state is always persisted for observability
        ArgumentCaptor<GoogleCalendarWatchState> captor = ArgumentCaptor.forClass(GoogleCalendarWatchState.class);
        verify(watchStateRepository).save(captor.capture());
        assertEquals(WatchStatus.FAILED, captor.getValue().getWatchStatus());
        assertFalse(captor.getValue().isWatchActive());
    }

    // ─── stopWatch ────────────────────────────────────────────────────────────

    @Test
    @DisplayName("stopWatch: sets watchActive=false and status=STOPPED when watch exists")
    void testStopWatch_ExistingWatch_MarkedStopped() {
        when(watchStateRepository.findByUserId(testUser.getId())).thenReturn(Optional.of(activeWatch));
        when(tokenService.findAccessToken(testUser)).thenReturn(Optional.of(testToken.getAccessToken()));

        watchLifecycleService.stopWatch(testUser);

        verify(calendarService).stopWatch("mock-access-token", "channel-healthy-001", "resource-001");
        ArgumentCaptor<GoogleCalendarWatchState> captor = ArgumentCaptor.forClass(GoogleCalendarWatchState.class);
        verify(watchStateRepository).save(captor.capture());
        assertFalse(captor.getValue().isWatchActive());
        assertEquals(WatchStatus.STOPPED, captor.getValue().getWatchStatus());
    }

    @Test
    @DisplayName("stopWatch: no-op when no watch state exists for user")
    void testStopWatch_NoWatch_NoOp() {
        when(watchStateRepository.findByUserId(testUser.getId())).thenReturn(Optional.empty());

        watchLifecycleService.stopWatch(testUser);

        verifyNoInteractions(calendarService);
        verify(watchStateRepository, never()).save(any());
    }

    // ─── renewWatch ───────────────────────────────────────────────────────────

    @Test
    @DisplayName("renewWatch: stops old channel, registers new, returns ACTIVE on success")
    void testRenewWatch_Success_ReturnsActive() throws Exception {
        GoogleCalendarWatchState expiringWatch = GoogleCalendarWatchState.builder()
                .id(UUID.randomUUID())
                .user(testUser)
                .calendarId("primary")
                .channelId("old-channel-999")
                .resourceId("old-resource-999")
                .token("old-token-999")
                .watchExpiry(Instant.now().plus(20, ChronoUnit.HOURS))
                .watchActive(true)
                .watchStatus(WatchStatus.EXPIRING)
                .build();

        when(tokenService.findAccessToken(testUser)).thenReturn(Optional.of(testToken.getAccessToken()));
        when(calendarService.watchCalendar("mock-access-token", "primary"))
                .thenReturn(new GoogleCalendarService.WatchResult(
                        "renewed-ch", "renewed-res", "renewed-tok",
                        Instant.now().plus(30, java.time.temporal.ChronoUnit.DAYS)));

        WatchStatus result = watchLifecycleService.renewWatch(expiringWatch);

        assertEquals(WatchStatus.ACTIVE, result);
        verify(calendarService).stopWatch("mock-access-token", "old-channel-999", "old-resource-999");
        ArgumentCaptor<GoogleCalendarWatchState> captor = ArgumentCaptor.forClass(GoogleCalendarWatchState.class);
        verify(watchStateRepository).save(captor.capture());
        assertEquals("renewed-ch", captor.getValue().getChannelId());
        assertEquals(WatchStatus.ACTIVE, captor.getValue().getWatchStatus());
    }

    @Test
    @DisplayName("renewWatch: returns FAILED and marks REAUTH_REQUIRED when no token")
    void testRenewWatch_NoToken_ReturnsFailed() {
        when(tokenService.findAccessToken(testUser)).thenReturn(Optional.empty());
        when(integrationStateRepository.findByUserId(testUser.getId())).thenReturn(Optional.of(integrationState));

        WatchStatus result = watchLifecycleService.renewWatch(activeWatch);

        assertEquals(WatchStatus.FAILED, result);
        verify(watchStateRepository).save(activeWatch);
        assertEquals(WatchStatus.FAILED, activeWatch.getWatchStatus());
        assertFalse(activeWatch.isWatchActive());
        verify(integrationStateRepository).save(integrationState);
        assertEquals(CalendarIntegrationStatus.REAUTH_REQUIRED, integrationState.getIntegrationStatus());
    }

    @Test
    @DisplayName("renewWatch: returns FAILED when Google API throws, preserves state update")
    void testRenewWatch_GoogleApiThrows_ReturnsFailed() throws Exception {
        when(tokenService.findAccessToken(testUser)).thenReturn(Optional.of(testToken.getAccessToken()));
        when(calendarService.watchCalendar(any(), any())).thenThrow(new IOException("503 Service Unavailable"));

        WatchStatus result = watchLifecycleService.renewWatch(activeWatch);

        assertEquals(WatchStatus.FAILED, result);
        verify(watchStateRepository).save(activeWatch);
        assertEquals(WatchStatus.FAILED, activeWatch.getWatchStatus());
        assertFalse(activeWatch.isWatchActive());
    }

    @Test
    @DisplayName("renewWatch: returns FAILED gracefully when watchState or user is null")
    void testRenewWatch_NullWatchState_ReturnsFailed() {
        WatchStatus result = watchLifecycleService.renewWatch(null);
        assertEquals(WatchStatus.FAILED, result);
        verifyNoInteractions(calendarService, watchStateRepository, integrationStateRepository);
    }
}

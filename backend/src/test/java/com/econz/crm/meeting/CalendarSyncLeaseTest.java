package com.econz.crm.meeting;

import com.econz.crm.googleauth.GoogleTokenService;
import com.econz.crm.user.User;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/** A user's calendar syncs never overlap - the lock is a database lease, so it also holds across backend instances. */
@ExtendWith(MockitoExtension.class)
class CalendarSyncLeaseTest {

    @Mock GoogleCalendarService calendarService;
    @Mock MeetingService meetingService;
    @Mock MeetingRepository meetingRepository;
    @Mock GoogleCalendarIntegrationStateRepository integrationStateRepository;
    @Mock CalendarSyncJobRepository syncJobRepository;
    @Mock GoogleTokenService tokenService;
    @InjectMocks CalendarSyncService service;

    private final User user = User.builder().id(UUID.randomUUID()).email("a@econz.net").build();

    @Test
    @DisplayName("a sync that finds another sync's lease does not run")
    void secondSyncIsRejected() {
        when(integrationStateRepository.findByUserId(user.getId())).thenReturn(Optional.of(
                GoogleCalendarIntegrationState.builder().user(user).calendarEmail("a@econz.net")
                        .integrationStatus(CalendarIntegrationStatus.CONNECTED).build()));
        when(integrationStateRepository.tryAcquireSyncLease(any(), any(), any())).thenReturn(0);

        CalendarSyncService.SyncOutcome out = service.syncForUser(user, CalendarSyncTriggerType.MANUAL);

        assertFalse(out.ok());
        assertTrue(out.error().contains("already in progress"));
        verify(integrationStateRepository, never()).releaseSyncLease(any());
        verifyNoInteractions(tokenService, calendarService);
    }

    @Test
    @DisplayName("the lease is always released, even when the sync fails")
    void leaseReleasedOnFailure() {
        GoogleCalendarIntegrationState state = GoogleCalendarIntegrationState.builder().user(user)
                .calendarEmail("a@econz.net").integrationStatus(CalendarIntegrationStatus.CONNECTED).build();
        when(integrationStateRepository.findByUserId(user.getId())).thenReturn(Optional.of(state));
        when(integrationStateRepository.tryAcquireSyncLease(any(), any(), any())).thenReturn(1);
        when(syncJobRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));
        when(tokenService.getAccessToken(user)).thenThrow(new RuntimeException("boom"));

        assertThrows(RuntimeException.class, () -> service.syncForUser(user, CalendarSyncTriggerType.MANUAL));

        verify(integrationStateRepository).releaseSyncLease(user.getId());
    }

    @Test
    @DisplayName("the id Calendar's page shows may be base64(\"<eventId> <email>\"): both forms are tried")
    void domEventIdCandidates() {
        String encoded = java.util.Base64.getEncoder().encodeToString("abc123def a@econz.net".getBytes());
        List<String> c = CalendarSyncService.candidateEventIds(encoded);
        assertEquals(encoded, c.get(0));
        assertTrue(c.contains("abc123def"));
        assertEquals(List.of("plainEventId"), CalendarSyncService.candidateEventIds("plainEventId"));
    }
}

package com.econz.crm.googleauth;

import com.econz.crm.audit.AuditLogService;
import com.econz.crm.communication.GmailService;
import com.econz.crm.email.EmailSyncService;
import com.econz.crm.email.GmailIntegrationStateRepository;
import com.econz.crm.meeting.CalendarAutoSetupService;
import com.econz.crm.meeting.CalendarWatchLifecycleService;
import com.econz.crm.meeting.GoogleCalendarIntegrationStateRepository;
import com.econz.crm.user.User;
import com.econz.crm.user.UserRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.*;

/** Cutting Google access before a user is deleted. */
class GoogleConnectionRemovalTest {

    private final GmailService gmail = mock(GmailService.class);
    private final CalendarWatchLifecycleService calendar = mock(CalendarWatchLifecycleService.class);
    private final GoogleTokenService tokens = mock(GoogleTokenService.class);
    private final AuditLogService audit = mock(AuditLogService.class);
    private final GoogleConnectionService service = new GoogleConnectionService(gmail, mock(EmailSyncService.class),
            mock(CalendarAutoSetupService.class), calendar, mock(GmailIntegrationStateRepository.class),
            mock(GoogleCalendarIntegrationStateRepository.class), tokens, mock(UserRepository.class), audit);

    private final User user = User.builder().id(UUID.randomUUID()).email("someone@econz.net").build();

    @Test
    @DisplayName("someone who never connected Google has nothing to stop: no Google call, no audit entry")
    void nothingToDoWithoutAConnection() throws Exception {
        when(tokens.hasServerConnection(user)).thenReturn(false);

        service.disconnectBeforeRemoval(user);

        verifyNoInteractions(gmail, calendar, audit);
        verify(tokens, never()).disconnect(any());
    }

    @Test
    @DisplayName("a connected user is disconnected: watches stopped and the grant revoked")
    void disconnectsAConnectedUser() throws Exception {
        when(tokens.hasServerConnection(user)).thenReturn(true);

        service.disconnectBeforeRemoval(user);

        verify(gmail).stopWatch(user);
        verify(calendar).stopWatch(user);
        verify(tokens).disconnect(user);
    }

    @Test
    @DisplayName("it runs in its own transaction, committed before the user is deleted (its audit entry points at the user)")
    void runsInItsOwnTransaction() throws Exception {
        Transactional t = GoogleConnectionService.class.getMethod("disconnectBeforeRemoval", User.class).getAnnotation(Transactional.class);
        assertEquals(Propagation.REQUIRES_NEW, t.propagation());
    }
}

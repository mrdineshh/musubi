package com.econz.crm.communication;

import com.econz.crm.email.EmailSyncService;
import com.econz.crm.email.GmailWatchState;
import com.econz.crm.email.GmailWatchStateRepository;
import com.econz.crm.googleauth.GoogleReauthRequiredException;
import com.econz.crm.googleauth.GoogleTokenService;
import com.econz.crm.googleauth.GoogleTokenUnavailableException;
import com.econz.crm.user.User;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.LocalDateTime;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;

/**
 * Guards the "no skipped mail" rule: the Gmail history cursor must never move forward when the
 * user's Google connection cannot be used, so everything is picked up after a reconnect.
 */
@ExtendWith(MockitoExtension.class)
class GmailHistoryCursorTest {

    @Mock private GmailWatchStateRepository gmailWatchStateRepository;
    @Mock private EmailSyncService emailSyncService;
    @Mock private GoogleTokenService tokenService;
    @Mock private com.econz.crm.user.UserRepository userRepository;

    @InjectMocks private GmailService gmailService;

    private User user;
    private GmailWatchState state;

    @BeforeEach
    void setUp() {
        user = User.builder().id(UUID.randomUUID()).email("alice@econz.net").isActive(true).build();
        state = GmailWatchState.builder()
                .user(user)
                .gmailEmail("alice@econz.net")
                .historyId("1000")
                .watchExpiry(LocalDateTime.now().plusDays(3))
                .watchActive(true)
                .build();
        state.setId(java.util.UUID.randomUUID());
        org.mockito.Mockito.lenient().when(gmailWatchStateRepository.findById(state.getId())).thenReturn(Optional.of(state));
        org.mockito.Mockito.lenient().when(userRepository.findById(user.getId())).thenReturn(Optional.of(user));
    }

    @Test
    @DisplayName("push while the Google connection needs renewing: cursor untouched, failure recorded, message acknowledged")
    void reauthKeepsCursor() {
        when(gmailWatchStateRepository.findByGmailEmail("alice@econz.net")).thenReturn(Optional.of(state));
        when(tokenService.getAccessToken(user)).thenThrow(new GoogleReauthRequiredException("reconnect"));

        assertDoesNotThrow(() -> gmailService.processHistoryUpdate("alice@econz.net", "5000"));

        assertEquals("1000", state.getHistoryId(), "cursor must stay at the last fully processed point");
        verify(gmailWatchStateRepository, never()).save(any());
        verify(emailSyncService).recordReauthRequired(eq(user), anyString());
        verify(emailSyncService, never()).recordSyncSuccess(any(), any());
    }

    @Test
    @DisplayName("Google temporarily unavailable: error propagates so Pub/Sub retries, cursor untouched")
    void transientErrorPropagates() {
        when(gmailWatchStateRepository.findByGmailEmail("alice@econz.net")).thenReturn(Optional.of(state));
        when(tokenService.getAccessToken(user)).thenThrow(new GoogleTokenUnavailableException("down", null));

        assertThrows(GoogleTokenUnavailableException.class,
                () -> gmailService.processHistoryUpdate("alice@econz.net", "5000"));

        assertEquals("1000", state.getHistoryId());
        verify(gmailWatchStateRepository, never()).save(any());
        verify(emailSyncService, never()).recordReauthRequired(any(), any());
    }

    @Test
    @DisplayName("push for an unknown mailbox is ignored")
    void unknownMailbox() {
        when(gmailWatchStateRepository.findByGmailEmail("nobody@econz.net")).thenReturn(Optional.empty());

        assertDoesNotThrow(() -> gmailService.processHistoryUpdate("nobody@econz.net", "1"));

        verifyNoInteractions(tokenService, emailSyncService);
    }

    @Test
    @DisplayName("catch-up after reconnect resumes from the stored cursor (and stays safe if the connection is still down)")
    void catchUpUsesStoredCursor() {
        when(gmailWatchStateRepository.findByUserId(user.getId())).thenReturn(Optional.of(state));
        when(tokenService.getAccessToken(user)).thenThrow(new GoogleReauthRequiredException("reconnect"));

        assertDoesNotThrow(() -> gmailService.catchUpHistory(user));

        assertEquals("1000", state.getHistoryId());
        verify(emailSyncService).recordReauthRequired(eq(user), anyString());
    }
}

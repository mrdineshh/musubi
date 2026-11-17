package com.econz.crm.googleauth;

import com.econz.crm.email.GmailIntegrationState;
import com.econz.crm.email.GmailIntegrationStateRepository;
import com.econz.crm.email.GmailIntegrationStatus;
import com.econz.crm.email.UserOAuthToken;
import com.econz.crm.email.UserOAuthTokenRepository;
import com.econz.crm.googleauth.GoogleOAuthApi.TokenGrant;
import com.econz.crm.meeting.CalendarIntegrationStatus;
import com.econz.crm.meeting.GoogleCalendarIntegrationState;
import com.econz.crm.meeting.GoogleCalendarIntegrationStateRepository;
import com.econz.crm.user.User;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.SimpleTransactionStatus;

import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.Base64;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class GoogleTokenServiceTest {

    @Mock UserOAuthTokenRepository tokenRepository;
    @Mock GmailIntegrationStateRepository gmailStateRepository;
    @Mock GoogleCalendarIntegrationStateRepository calendarStateRepository;
    @Mock GoogleOAuthApi oauthApi;
    @Mock PlatformTransactionManager txManager;

    private GoogleOAuthProperties props;
    private TokenCrypto crypto;
    private GoogleTokenService service;
    private User user;

    @BeforeEach
    void setUp() {
        props = new GoogleOAuthProperties();
        byte[] k = new byte[32];
        for (int i = 0; i < 32; i++) k[i] = (byte) (i + 7);
        props.setTokenEncryptionKey(Base64.getEncoder().encodeToString(k));
        crypto = new TokenCrypto(props);
        when(txManager.getTransaction(any())).thenReturn(new SimpleTransactionStatus());
        service = new GoogleTokenService(tokenRepository, gmailStateRepository, calendarStateRepository,
                oauthApi, crypto, props, txManager);
        user = User.builder().id(UUID.randomUUID()).email("a@econz.net").name("A").build();
    }

    private UserOAuthToken row(String access, String refresh, LocalDateTime expiry) {
        return UserOAuthToken.builder()
                .user(user)
                .accessToken(crypto.encrypt(access))
                .refreshToken(refresh == null ? null : crypto.encrypt(refresh))
                .tokenExpiry(expiry)
                .build();
    }

    private static LocalDateTime in(long seconds) {
        return LocalDateTime.now(ZoneOffset.UTC).plusSeconds(seconds);
    }

    @Test
    @DisplayName("valid access token is returned without calling Google")
    void validTokenNoRefresh() {
        when(tokenRepository.findByUserId(user.getId())).thenReturn(Optional.of(row("acc", "ref", in(1800))));
        assertEquals("acc", service.getAccessToken(user));
        verifyNoInteractions(oauthApi);
    }

    @Test
    @DisplayName("expired access token is refreshed with the stored refresh token and saved encrypted")
    void expiredTokenIsRefreshed() {
        UserOAuthToken t = row("old", "ref", in(-60));
        when(tokenRepository.findByUserId(user.getId())).thenReturn(Optional.of(t));
        when(tokenRepository.findByUserIdForUpdate(user.getId())).thenReturn(Optional.of(t));
        when(oauthApi.refresh("ref")).thenReturn(new TokenGrant("fresh", null, 3600, null, null));

        assertEquals("fresh", service.getAccessToken(user));

        verify(tokenRepository).save(t);
        assertEquals("fresh", crypto.decrypt(t.getAccessToken()));
        assertTrue(t.getAccessToken().startsWith("enc1:"));
        assertEquals("ref", crypto.decrypt(t.getRefreshToken()), "refresh token must be kept when Google does not re-issue it");
        assertTrue(t.getTokenExpiry().isAfter(in(3000)));
    }

    @Test
    @DisplayName("a token that another instance already refreshed is reused (no second refresh)")
    void refreshedByOtherInstance() {
        UserOAuthToken stale = row("old", "ref", in(-60));
        UserOAuthToken locked = row("newer", "ref", in(3000));
        when(tokenRepository.findByUserId(user.getId())).thenReturn(Optional.of(stale));
        when(tokenRepository.findByUserIdForUpdate(user.getId())).thenReturn(Optional.of(locked));

        assertEquals("newer", service.getAccessToken(user));
        verifyNoInteractions(oauthApi);
    }

    @Test
    @DisplayName("invalid_grant flags the user for reconnect on the token row and on both integrations")
    void invalidGrantFlagsReauth() {
        UserOAuthToken t = row("old", "ref", in(-60));
        when(tokenRepository.findByUserId(user.getId())).thenReturn(Optional.of(t));
        when(tokenRepository.findByUserIdForUpdate(user.getId())).thenReturn(Optional.of(t));
        when(oauthApi.refresh("ref")).thenThrow(new GoogleReauthRequiredException("invalid_grant"));
        GmailIntegrationState gmail = GmailIntegrationState.builder().user(user).gmailAddress("a@econz.net").build();
        GoogleCalendarIntegrationState cal = GoogleCalendarIntegrationState.builder().user(user).calendarEmail("a@econz.net").build();
        when(gmailStateRepository.findByUserId(user.getId())).thenReturn(Optional.of(gmail));
        when(calendarStateRepository.findByUserId(user.getId())).thenReturn(Optional.of(cal));

        assertThrows(GoogleReauthRequiredException.class, () -> service.getAccessToken(user));

        assertTrue(t.isReauthRequired());
        assertEquals(GmailIntegrationStatus.REAUTH_REQUIRED, gmail.getIntegrationStatus());
        assertEquals(CalendarIntegrationStatus.REAUTH_REQUIRED, cal.getIntegrationStatus());

        // Subsequent calls fail fast without hitting Google again.
        clearInvocations(oauthApi);
        assertThrows(GoogleReauthRequiredException.class, () -> service.getAccessToken(user));
        verifyNoInteractions(oauthApi);
    }

    @Test
    @DisplayName("a temporary Google failure is NOT treated as 'reconnect needed'")
    void transientFailureDoesNotFlagReauth() {
        UserOAuthToken t = row("old", "ref", in(-60));
        when(tokenRepository.findByUserId(user.getId())).thenReturn(Optional.of(t));
        when(tokenRepository.findByUserIdForUpdate(user.getId())).thenReturn(Optional.of(t));
        when(oauthApi.refresh("ref")).thenThrow(new GoogleTokenUnavailableException("503", null));

        assertThrows(GoogleTokenUnavailableException.class, () -> service.getAccessToken(user));

        assertFalse(t.isReauthRequired());
        verifyNoInteractions(gmailStateRepository, calendarStateRepository);
    }

    @Test
    @DisplayName("never connected -> reauth required")
    void notConnected() {
        when(tokenRepository.findByUserId(user.getId())).thenReturn(Optional.empty());
        assertThrows(GoogleReauthRequiredException.class, () -> service.getAccessToken(user));
        assertTrue(service.findAccessToken(user).isEmpty());
    }

    @Test
    @DisplayName("legacy browser token (no refresh token) works only until it expires")
    void legacyBrowserToken() {
        when(tokenRepository.findByUserId(user.getId())).thenReturn(Optional.of(row("browser", null, in(600))));
        assertEquals("browser", service.getAccessToken(user));

        when(tokenRepository.findByUserId(user.getId())).thenReturn(Optional.of(row("browser", null, in(-5))));
        assertThrows(GoogleReauthRequiredException.class, () -> service.getAccessToken(user));
    }

    @Test
    @DisplayName("tokens inside the 2-minute skew window are refreshed early")
    void skewWindow() {
        UserOAuthToken t = row("almost-expired", "ref", in(60));
        when(tokenRepository.findByUserId(user.getId())).thenReturn(Optional.of(t));
        when(tokenRepository.findByUserIdForUpdate(user.getId())).thenReturn(Optional.of(t));
        when(oauthApi.refresh("ref")).thenReturn(new TokenGrant("fresh", null, 3600, null, null));
        assertEquals("fresh", service.getAccessToken(user));
    }

    @Test
    @DisplayName("server-side connection always wins over a token supplied by the browser")
    void serverConnectionWins() {
        when(tokenRepository.findByUserId(user.getId())).thenReturn(Optional.of(row("server", "ref", in(1800))));
        assertEquals("server", service.resolveForRequest(user, "browser-token"));
        verify(tokenRepository, never()).save(any());
    }

    @Test
    @DisplayName("browser token is remembered only for users without a server-side connection")
    void browserTokenFallback() {
        when(tokenRepository.findByUserId(user.getId())).thenReturn(Optional.empty());
        when(tokenRepository.findByUserIdForUpdate(user.getId())).thenReturn(Optional.empty());
        when(oauthApi.tokenOwnerEmail("browser-token")).thenReturn("A@econz.net");

        assertEquals("browser-token", service.resolveForRequest(user, "browser-token"));
        verify(tokenRepository).save(any(UserOAuthToken.class));
    }

    @Test
    @DisplayName("a browser token that belongs to another Google account is refused and never stored")
    void browserTokenOfSomeoneElseIsRefused() {
        when(tokenRepository.findByUserId(user.getId())).thenReturn(Optional.empty());
        when(oauthApi.tokenOwnerEmail("stolen")).thenReturn("victim@econz.net");

        assertThrows(GoogleReauthRequiredException.class, () -> service.resolveForRequest(user, "stolen"));
        service.rememberClientToken(user, "stolen");
        verify(tokenRepository, never()).save(any());
    }

    @Test
    @DisplayName("a browser token is refused when Google cannot confirm whose it is")
    void browserTokenRefusedWhenGoogleUnreachable() {
        when(tokenRepository.findByUserId(user.getId())).thenReturn(Optional.empty());
        when(oauthApi.tokenOwnerEmail("unknown")).thenThrow(new GoogleTokenUnavailableException("down", null));

        assertThrows(GoogleReauthRequiredException.class, () -> service.resolveForRequest(user, "unknown"));
        verify(tokenRepository, never()).save(any());
    }

    @Test
    @DisplayName("a browser token never overwrites a server-managed connection")
    void rememberClientTokenDoesNotClobber() {
        UserOAuthToken t = row("server", "ref", in(1800));
        when(tokenRepository.findByUserIdForUpdate(user.getId())).thenReturn(Optional.of(t));
        when(oauthApi.tokenOwnerEmail("browser-token")).thenReturn("a@econz.net");

        service.rememberClientToken(user, "browser-token");

        assertEquals("server", crypto.decrypt(t.getAccessToken()));
        verify(tokenRepository, never()).save(any());
    }

    @Test
    @DisplayName("saveGrant stores tokens encrypted, clears reauth flag and keeps an earlier refresh token when Google sends none")
    void saveGrant() {
        UserOAuthToken existing = row("old", "old-refresh", in(-1));
        existing.setReauthRequired(true);
        when(tokenRepository.findByUserIdForUpdate(user.getId())).thenReturn(Optional.of(existing));

        service.saveGrant(user, new TokenGrant("new-access", null, 3600, "scopeA scopeB", "a@econz.net"));

        assertFalse(existing.isReauthRequired());
        assertEquals("new-access", crypto.decrypt(existing.getAccessToken()));
        assertEquals("old-refresh", crypto.decrypt(existing.getRefreshToken()));
        assertEquals("a@econz.net", existing.getGoogleEmail());
        verify(tokenRepository).save(existing);
    }

    @Test
    @DisplayName("saveGrant without any refresh token is rejected (it could not run in the background)")
    void saveGrantNeedsRefreshToken() {
        when(tokenRepository.findByUserIdForUpdate(user.getId())).thenReturn(Optional.empty());
        assertThrows(IllegalStateException.class,
                () -> service.saveGrant(user, new TokenGrant("a", null, 3600, "s", "a@econz.net")));
        verify(tokenRepository, never()).save(any());
    }

    @Test
    @DisplayName("missingScopes lists required Gmail/Calendar scopes that were not granted")
    void missingScopes() {
        String all = String.join(" ", props.requiredScopes());
        assertTrue(service.missingScopes(all).isEmpty());
        assertEquals(1, service.missingScopes(all.replace("https://www.googleapis.com/auth/gmail.send", "")).size());
        assertEquals(props.requiredScopes().size(), service.missingScopes(null).size());
    }

    // ─── verify(): finding a dead connection before a feature trips over it ───────────────────────────

    @Test
    @DisplayName("verify asks Google even though the access token looks valid, and flags a revoked connection")
    void verifyFlagsARevokedConnection() {
        UserOAuthToken t = row("acc", "ref", in(1800));
        when(tokenRepository.findByUserId(user.getId())).thenReturn(Optional.of(t));
        when(tokenRepository.findByUserIdForUpdate(user.getId())).thenReturn(Optional.of(t));
        when(oauthApi.refresh("ref")).thenThrow(new GoogleReauthRequiredException("invalid_grant"));

        service.verify(user, true);

        assertTrue(t.isReauthRequired());
        assertFalse(service.hasServerConnection(user));
        assertTrue(service.status(user).reauthRequired());
    }

    @Test
    @DisplayName("verify keeps a working connection and stores the fresh token")
    void verifyKeepsAWorkingConnection() {
        UserOAuthToken t = row("acc", "ref", in(1800));
        when(tokenRepository.findByUserId(user.getId())).thenReturn(Optional.of(t));
        when(tokenRepository.findByUserIdForUpdate(user.getId())).thenReturn(Optional.of(t));
        when(oauthApi.refresh("ref")).thenReturn(new TokenGrant("new-acc", null, 3600L, "scope", null));

        service.verify(user, true);

        assertFalse(t.isReauthRequired());
        assertTrue(service.hasServerConnection(user));
        assertEquals("new-acc", crypto.decrypt(t.getAccessToken()));
    }

    @Test
    @DisplayName("verify does not ask Google again for a connection refreshed within the last minute")
    void verifyTrustsAFreshConnection() {
        UserOAuthToken t = row("acc", "ref", in(1800));
        t.setLastRefreshedAt(LocalDateTime.now(ZoneOffset.UTC).minusSeconds(10));
        when(tokenRepository.findByUserId(user.getId())).thenReturn(Optional.of(t));

        service.verify(user);

        verifyNoInteractions(oauthApi);
    }

    @Test
    @DisplayName("a temporary Google outage never marks the connection as needing a reconnect")
    void verifyIgnoresTransientGoogleErrors() {
        UserOAuthToken t = row("acc", "ref", in(1800));
        when(tokenRepository.findByUserId(user.getId())).thenReturn(Optional.of(t));
        when(tokenRepository.findByUserIdForUpdate(user.getId())).thenReturn(Optional.of(t));
        when(oauthApi.refresh("ref")).thenThrow(new GoogleTokenUnavailableException("Google is down", new RuntimeException()));

        assertDoesNotThrow(() -> service.verify(user, true));

        assertFalse(t.isReauthRequired());
    }

    @Test
    @DisplayName("verify skips users without a connection and ones already flagged")
    void verifySkipsNothingToCheck() {
        when(tokenRepository.findByUserId(user.getId())).thenReturn(Optional.empty());
        service.verify(user, true);

        UserOAuthToken flagged = row("acc", "ref", in(1800));
        flagged.setReauthRequired(true);
        when(tokenRepository.findByUserId(user.getId())).thenReturn(Optional.of(flagged));
        service.verify(user, true);

        verifyNoInteractions(oauthApi);
    }
}

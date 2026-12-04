package com.econz.crm.googleauth;

import com.econz.crm.googleauth.GoogleOAuthApi.TokenGrant;
import com.econz.crm.user.User;
import com.econz.crm.user.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class GoogleOAuthServiceTest {

    @Mock GoogleOAuthApi oauthApi;
    @Mock GoogleTokenService tokenService;
    @Mock GoogleConnectionService connectionService;
    @Mock UserRepository userRepository;
    @Mock OAuthStateUse stateUse;

    private GoogleOAuthProperties props;
    private GoogleOAuthService service;
    private User user;

    @BeforeEach
    void setUp() {
        props = new GoogleOAuthProperties();
        props.setClientId("client-id");
        props.setClientSecret("client-secret");
        props.setRedirectUri("https://api.example.com/api/v1/integrations/google/oauth/callback");
        props.setStateSecret("state-secret");
        service = new GoogleOAuthService(props, oauthApi, tokenService, connectionService, userRepository, stateUse);
        user = User.builder().id(UUID.randomUUID()).email("alice@econz.net").name("Alice").build();
        when(userRepository.findById(user.getId())).thenReturn(Optional.of(user));
        when(tokenService.missingScopes(any())).thenReturn(List.of());
        when(stateUse.claim(anyString(), any())).thenReturn(true);
    }

    @Test
    @DisplayName("authorization URL asks for offline access + consent so Google always returns a refresh token")
    void authorizationUrl() {
        String url = service.buildAuthorizationUrl(user);
        assertTrue(url.startsWith("https://accounts.google.com/o/oauth2/v2/auth?"));
        assertTrue(url.contains("access_type=offline"));
        assertTrue(url.contains("prompt=consent"));
        assertTrue(url.contains("response_type=code"));
        assertTrue(url.contains("client_id=client-id"));
        assertTrue(url.contains("login_hint=alice%40econz.net"));
        assertTrue(url.contains("gmail.readonly") && url.contains("calendar.events"));
        assertFalse(url.contains("client-secret"));
    }

    @Test
    @DisplayName("state round-trips to the user id")
    void stateRoundTrip() {
        assertEquals(user.getId(), service.verifyState(service.signState(user.getId())));
    }

    @Test
    @DisplayName("tampered, forged or malformed state is rejected")
    void stateRejected() {
        String good = service.signState(user.getId());
        String body = good.substring(0, good.lastIndexOf('.'));
        assertNull(service.verifyState(body + ".AAAA"), "bad signature");
        assertNull(service.verifyState("not-a-state"));
        assertNull(service.verifyState(""));

        GoogleOAuthProperties other = new GoogleOAuthProperties();
        other.setClientId("x");
        other.setClientSecret("y");
        other.setStateSecret("another-secret");
        GoogleOAuthService attacker = new GoogleOAuthService(other, oauthApi, tokenService, connectionService, userRepository, stateUse);
        assertNull(service.verifyState(attacker.signState(user.getId())), "signed with a different secret");
    }

    @Test
    @DisplayName("a state that has already come back once is refused, and nothing is exchanged or saved")
    void aStateWorksOnce() {
        when(stateUse.claim(anyString(), any())).thenReturn(false);

        GoogleOAuthService.CallbackResult r = service.handleCallback("code-1", service.signState(user.getId()), null);

        assertFalse(r.ok());
        assertEquals("invalid_state", r.reason());
        verifyNoInteractions(oauthApi);
        verify(tokenService, never()).saveGrant(any(), any());
    }

    @Test
    @DisplayName("the nonce inside the state is what gets claimed, until the state expires")
    void theNonceIsClaimed() {
        when(oauthApi.exchangeCode("code-1")).thenReturn(new TokenGrant("acc", "ref", 3600, "all-scopes", "alice@econz.net"));
        service.handleCallback("code-1", service.signState(user.getId()), null);
        org.mockito.ArgumentCaptor<java.time.Instant> expires = org.mockito.ArgumentCaptor.forClass(java.time.Instant.class);
        verify(stateUse).claim(matches("[A-Za-z0-9_-]{16}"), expires.capture());
        assertTrue(expires.getValue().isAfter(java.time.Instant.now()));
        assertTrue(expires.getValue().isBefore(java.time.Instant.now().plusSeconds(601)));
    }

    @Test
    @DisplayName("successful callback saves the grant and starts Gmail/Calendar in the background")
    void callbackSuccess() {
        when(oauthApi.exchangeCode("code-1")).thenReturn(
                new TokenGrant("acc", "ref", 3600, "all-scopes", "Alice@Econz.net"));

        GoogleOAuthService.CallbackResult r = service.handleCallback("code-1", service.signState(user.getId()), null);

        assertTrue(r.ok());
        verify(tokenService).saveGrant(eq(user), any(TokenGrant.class));
        verify(connectionService).onConnectedAsync(user.getId());
    }

    @Test
    @DisplayName("connecting a different Google account than the CRM user is refused and the grant revoked")
    void accountMismatch() {
        when(oauthApi.exchangeCode("code-1")).thenReturn(
                new TokenGrant("acc", "ref", 3600, "all-scopes", "someone.else@gmail.com"));

        GoogleOAuthService.CallbackResult r = service.handleCallback("code-1", service.signState(user.getId()), null);

        assertFalse(r.ok());
        assertEquals("account_mismatch", r.reason());
        verify(oauthApi).revoke("ref");
        verify(tokenService, never()).saveGrant(any(), any());
        verifyNoInteractions(connectionService);
    }

    @Test
    @DisplayName("unticking a Gmail/Calendar permission on Google's screen is refused and the grant revoked")
    void missingScopes() {
        when(oauthApi.exchangeCode("code-1")).thenReturn(
                new TokenGrant("acc", "ref", 3600, "openid email", "alice@econz.net"));
        when(tokenService.missingScopes("openid email")).thenReturn(List.of("https://www.googleapis.com/auth/gmail.send"));

        GoogleOAuthService.CallbackResult r = service.handleCallback("code-1", service.signState(user.getId()), null);

        assertEquals("scope_missing", r.reason());
        verify(oauthApi).revoke("ref");
        verify(tokenService, never()).saveGrant(any(), any());
    }

    @Test
    @DisplayName("user pressing Cancel on Google's screen, invalid state, and deleted users are all refused")
    void otherRefusals() {
        assertEquals("denied", service.handleCallback(null, null, "access_denied").reason());
        assertEquals("invalid_request", service.handleCallback(null, "s", null).reason());
        assertEquals("invalid_state", service.handleCallback("c", "forged.state", null).reason());

        when(userRepository.findById(user.getId())).thenReturn(java.util.Optional.empty());
        assertEquals("user_not_found", service.handleCallback("c", service.signState(user.getId()), null).reason());
        verifyNoInteractions(oauthApi);
    }

    @Test
    @DisplayName("Google being unreachable during the code exchange is reported without saving anything")
    void googleUnavailable() {
        when(oauthApi.exchangeCode("code-1")).thenThrow(new GoogleTokenUnavailableException("down", null));
        assertEquals("google_unavailable",
                service.handleCallback("code-1", service.signState(user.getId()), null).reason());
        verify(tokenService, never()).saveGrant(any(), any());
    }

    @Test
    @DisplayName("Google not returning a refresh token fails the connection")
    void noRefreshToken() {
        when(oauthApi.exchangeCode("code-1")).thenReturn(
                new TokenGrant("acc", null, 3600, "all-scopes", "alice@econz.net"));
        doThrow(new IllegalStateException("no refresh")).when(tokenService).saveGrant(eq(user), any());

        assertEquals("no_refresh_token",
                service.handleCallback("code-1", service.signState(user.getId()), null).reason());
        verifyNoInteractions(connectionService);
    }
}

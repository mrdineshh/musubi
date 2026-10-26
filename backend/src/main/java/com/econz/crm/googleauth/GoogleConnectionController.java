package com.econz.crm.googleauth;

import com.econz.crm.auth.CurrentUser;
import com.econz.crm.common.response.ApiResponse;
import com.econz.crm.email.GmailIntegrationState;
import com.econz.crm.email.GmailIntegrationStateRepository;
import com.econz.crm.email.GmailWatchState;
import com.econz.crm.email.GmailWatchStateRepository;
import com.econz.crm.meeting.GoogleCalendarIntegrationState;
import com.econz.crm.meeting.GoogleCalendarIntegrationStateRepository;
import com.econz.crm.meeting.GoogleCalendarWatchState;
import com.econz.crm.meeting.GoogleCalendarWatchStateRepository;
import com.econz.crm.user.User;
import lombok.Builder;
import lombok.Getter;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.net.URI;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

/**
 * One place for the user's Google connection (Gmail + Calendar).
 *
 *   GET    /api/v1/integrations/google/status          current state of the connection and both integrations
 *   POST   /api/v1/integrations/google/connect/start   returns the Google consent URL to send the browser to
 *   GET    /api/v1/integrations/google/oauth/callback  PUBLIC: Google redirects here with the one-time code
 *   POST   /api/v1/integrations/google/disconnect      stops watches, revokes the grant
 */
@RestController
@RequestMapping("/api/v1/integrations/google")
@RequiredArgsConstructor
@Slf4j
public class GoogleConnectionController {

    private final GoogleOAuthProperties props;
    private final GoogleOAuthService oauthService;
    private final GoogleConnectionService connectionService;
    private final GoogleTokenService tokenService;
    private final GmailIntegrationStateRepository gmailStateRepository;
    private final GmailWatchStateRepository gmailWatchRepository;
    private final GoogleCalendarIntegrationStateRepository calendarStateRepository;
    private final GoogleCalendarWatchStateRepository calendarWatchRepository;
    private final com.econz.crm.email.EmailSyncRetryService retryService;

    @GetMapping("/status")
    public ResponseEntity<ApiResponse<ConnectionStatusResponse>> status(@CurrentUser User user) {
        // Ask Google first (at most once a minute) so a dead connection is reported now, not when a feature next fails.
        tokenService.verify(user);
        GoogleTokenService.ConnectionStatus t = tokenService.status(user);
        GmailIntegrationState gmail = gmailStateRepository.findByUserId(user.getId()).orElse(null);
        GmailWatchState gmailWatch = gmailWatchRepository.findByUserId(user.getId()).orElse(null);
        GoogleCalendarIntegrationState cal = calendarStateRepository.findByUserId(user.getId()).orElse(null);
        GoogleCalendarWatchState calWatch = calendarWatchRepository.findByUserId(user.getId()).orElse(null);

        ConnectionStatusResponse body = ConnectionStatusResponse.builder()
                .oauthConfigured(props.isConfigured())
                .connected(t.connected())
                .reauthRequired(t.reauthRequired())
                .googleEmail(t.googleEmail())
                .missingScopes(t.missingScopes())
                .reason(t.reason())
                .grantedAt(t.grantedAt())
                .gmailStatus(gmail != null ? gmail.getIntegrationStatus().name() : "NOT_CONNECTED")
                .gmailWatchActive(gmailWatch != null && gmailWatch.isWatchActive())
                .gmailWatchExpiry(gmailWatch != null ? gmailWatch.getWatchExpiry() : null)
                .gmailLastSuccessfulSync(gmail != null ? gmail.getLastSuccessfulSync() : null)
                .gmailLastError(gmail != null ? gmail.getLastErrorMessage() : null)
                .gmailPendingRetries(retryService.pendingCount(user.getId()))
                .gmailGaveUp(retryService.gaveUpCount(user.getId()))
                .calendarStatus(cal != null ? cal.getIntegrationStatus().name() : "NOT_CONNECTED")
                .calendarWatchStatus(calWatch != null ? calWatch.determineEffectiveStatus(Instant.now()).name() : "NOT_CONFIGURED")
                .calendarWatchExpiry(calWatch != null ? calWatch.getWatchExpiry() : null)
                .calendarLastSuccessfulSync(cal != null ? cal.getLastSuccessfulSync() : null)
                .calendarLastError(cal != null ? cal.getLastErrorMessage() : null)
                .build();
        return ResponseEntity.ok(ApiResponse.of(body));
    }

    @PostMapping("/connect/start")
    public ResponseEntity<ApiResponse<Map<String, String>>> start(@CurrentUser User user) {
        String url = oauthService.buildAuthorizationUrl(user);
        return ResponseEntity.ok(ApiResponse.of(Map.of("authorizationUrl", url)));
    }

    /**
     * PUBLIC endpoint (no CRM bearer token - the browser arrives here from Google). Authenticity comes from the
     * signed, short-lived "state" parameter that only the CRM backend can produce.
     */
    @GetMapping("/oauth/callback")
    public ResponseEntity<Void> callback(
            @RequestParam(required = false) String code,
            @RequestParam(required = false) String state,
            @RequestParam(required = false) String error) {
        GoogleOAuthService.CallbackResult result = oauthService.handleCallback(code, state, error);

        String base = props.getFrontendUrl() != null ? props.getFrontendUrl().replaceAll("/+$", "") : "";
        String target = base + "/profile?google=" + (result.ok() ? "connected" : "error")
                + "&reason=" + URLEncoder.encode(result.reason(), StandardCharsets.UTF_8);
        return ResponseEntity.status(HttpStatus.FOUND)
                .header(HttpHeaders.LOCATION, URI.create(target).toString())
                .header(HttpHeaders.CACHE_CONTROL, "no-store")
                .build();
    }

    @PostMapping("/disconnect")
    public ResponseEntity<ApiResponse<Map<String, String>>> disconnect(@CurrentUser User user) {
        connectionService.disconnect(user);
        return ResponseEntity.ok(ApiResponse.of(Map.of("status", "DISCONNECTED")));
    }

    @Getter
    @Builder
    public static class ConnectionStatusResponse {
        private boolean oauthConfigured;
        private boolean connected;
        private boolean reauthRequired;
        private String googleEmail;
        private List<String> missingScopes;
        private String reason;
        private LocalDateTime grantedAt;

        private String gmailStatus;
        private boolean gmailWatchActive;
        private LocalDateTime gmailWatchExpiry;
        private LocalDateTime gmailLastSuccessfulSync;
        private String gmailLastError;
        /** Mailbox changes waiting to be retried / given up after repeated failures. */
        private long gmailPendingRetries;
        private long gmailGaveUp;

        private String calendarStatus;
        private String calendarWatchStatus;
        private Instant calendarWatchExpiry;
        private Instant calendarLastSuccessfulSync;
        private String calendarLastError;
    }
}

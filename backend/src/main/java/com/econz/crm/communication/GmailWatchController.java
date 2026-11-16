package com.econz.crm.communication;

import com.econz.crm.auth.CurrentUser;
import com.econz.crm.email.GmailWatchState;
import com.econz.crm.email.GmailWatchStateRepository;
import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.io.IOException;
import java.security.GeneralSecurityException;
import java.util.Map;
import java.util.Optional;

@RestController
@RequestMapping("/api/v1/gmail/watch")
@RequiredArgsConstructor
@Slf4j
public class GmailWatchController {

    private final GmailService gmailService;
    private final GmailWatchStateRepository gmailWatchStateRepository;

    /** Set up or renew Gmail Watch for the currently authenticated CRM user. */
    @PostMapping
    public ResponseEntity<Map<String, Object>> setupWatch(
            @CurrentUser User currentUser,
            @RequestBody(required = false) Map<String, String> body) {
        // The server-side Google connection is used when present; a browser token only matters for users
        // who have not connected Google yet (legacy fallback, no background sync).
        String clientToken = body != null ? body.get("googleAccessToken") : null;
        gmailService.upsertOAuthToken(currentUser, clientToken);
        try {
            gmailService.setupWatch(currentUser);
            GmailWatchState state = gmailWatchStateRepository
                    .findByUserId(currentUser.getId())
                    .orElseThrow();
            return ResponseEntity.ok(Map.of(
                    "watchActive", state.isWatchActive(),
                    "gmailEmail", state.getGmailEmail(),
                    "historyId", state.getHistoryId(),
                    "watchExpiry", state.getWatchExpiry().toString()
            ));
        } catch (com.google.api.client.googleapis.json.GoogleJsonResponseException e) {
            if (e.getStatusCode() == 401) {
                // Google rejected a freshly issued token (grant revoked): same "reconnect" answer as the import path.
                log.warn("[GmailWatchController] Gmail API 401 setting up watch for userId={} - marking REAUTH_REQUIRED",
                        currentUser.getId());
                String msg = "Google rejected the saved connection. Reconnect Google to resume email sync.";
                gmailService.markReauthRequired(currentUser, msg);
                throw new com.econz.crm.googleauth.GoogleReauthRequiredException(msg);
            }
            log.error("[GmailWatchController] Setup failed for userId={}: {}", currentUser.getId(), e.getMessage());
            return ResponseEntity.internalServerError()
                    .body(Map.of("error", "Failed to set up Gmail Watch: " + e.getMessage()));
        } catch (IOException e) {
            log.error("[GmailWatchController] Setup failed for userId={}: {}", currentUser.getId(), e.getMessage());
            return ResponseEntity.internalServerError()
                    .body(Map.of("error", "Failed to set up Gmail Watch: " + e.getMessage()));
        }
    }

    /** Get current Gmail Watch status for the authenticated user. */
    @GetMapping
    public ResponseEntity<Map<String, Object>> getWatchStatus(@CurrentUser User currentUser) {
        Optional<GmailWatchState> state = gmailWatchStateRepository.findByUserId(currentUser.getId());
        if (state.isEmpty()) {
            return ResponseEntity.ok(Map.of("watchActive", false, "message", "No watch configured"));
        }
        GmailWatchState s = state.get();
        return ResponseEntity.ok(Map.of(
                "watchActive", s.isWatchActive(),
                "gmailEmail", s.getGmailEmail(),
                "historyId", s.getHistoryId(),
                "watchExpiry", s.getWatchExpiry().toString()
        ));
    }

    /** Stop Gmail Watch for the authenticated user. */
    @DeleteMapping
    public ResponseEntity<Map<String, String>> stopWatch(
            @CurrentUser User currentUser) {
        try {
            gmailService.stopWatch(currentUser);
            return ResponseEntity.ok(Map.of("message", "Gmail Watch stopped"));
        } catch (IOException e) {
            log.error("[GmailWatchController] Stop failed for userId={}: {}", currentUser.getId(), e.getMessage());
            return ResponseEntity.internalServerError()
                    .body(Map.of("error", "Failed to stop Gmail Watch: " + e.getMessage()));
        }
    }
}

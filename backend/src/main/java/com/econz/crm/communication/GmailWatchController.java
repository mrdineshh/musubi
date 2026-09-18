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
            @RequestBody Map<String, String> body) {
        String accessToken = body.get("googleAccessToken");
        if (accessToken == null || accessToken.isBlank()) {
            return ResponseEntity.badRequest()
                    .body(Map.of("error", "googleAccessToken is required"));
        }
        try {
            gmailService.setupWatch(currentUser, accessToken);
            GmailWatchState state = gmailWatchStateRepository
                    .findByUserId(currentUser.getId())
                    .orElseThrow();
            return ResponseEntity.ok(Map.of(
                    "watchActive", state.isWatchActive(),
                    "gmailEmail", state.getGmailEmail(),
                    "historyId", state.getHistoryId(),
                    "watchExpiry", state.getWatchExpiry().toString()
            ));
        } catch (IOException | GeneralSecurityException e) {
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
            @CurrentUser User currentUser,
            @RequestBody Map<String, String> body) {
        String accessToken = body.get("googleAccessToken");
        if (accessToken == null || accessToken.isBlank()) {
            return ResponseEntity.badRequest()
                    .body(Map.of("error", "googleAccessToken is required"));
        }
        try {
            gmailService.stopWatch(currentUser, accessToken);
            return ResponseEntity.ok(Map.of("message", "Gmail Watch stopped"));
        } catch (IOException | GeneralSecurityException e) {
            log.error("[GmailWatchController] Stop failed for userId={}: {}", currentUser.getId(), e.getMessage());
            return ResponseEntity.internalServerError()
                    .body(Map.of("error", "Failed to stop Gmail Watch: " + e.getMessage()));
        }
    }
}

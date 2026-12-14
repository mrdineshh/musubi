package com.econz.crm.googleauth;

import com.econz.crm.communication.GmailService;
import com.econz.crm.email.EmailSyncService;
import com.econz.crm.email.GmailIntegrationState;
import com.econz.crm.email.GmailIntegrationStateRepository;
import com.econz.crm.email.GmailIntegrationStatus;
import com.econz.crm.meeting.CalendarAutoSetupService;
import com.econz.crm.meeting.CalendarIntegrationStatus;
import com.econz.crm.meeting.CalendarWatchLifecycleService;
import com.econz.crm.meeting.GoogleCalendarIntegrationStateRepository;
import com.econz.crm.user.User;
import com.econz.crm.user.UserRepository;
import jakarta.annotation.PreDestroy;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.util.UUID;

/**
 * Starts and stops everything that depends on a user's Google connection:
 * the Gmail watch (push notifications), the Gmail history catch-up, and the Calendar watch + sync.
 *
 * Runs after the OAuth callback (in the background, so the browser redirect is immediate) and on disconnect.
 * Every step is independent: one failing step never prevents the others, and all steps are idempotent.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class GoogleConnectionService {

    private final GmailService gmailService;
    private final EmailSyncService emailSyncService;
    private final CalendarAutoSetupService calendarAutoSetupService;
    private final CalendarWatchLifecycleService calendarWatchLifecycleService;
    private final GmailIntegrationStateRepository gmailStateRepository;
    private final GoogleCalendarIntegrationStateRepository calendarStateRepository;
    private final GoogleTokenService tokenService;
    private final UserRepository userRepository;
    private final com.econz.crm.audit.AuditLogService auditLogService;

    /**
     * Runs {@link #onConnected} before the OAuth callback responds. It used to run on a background thread, but the
     * backend runs on a request-billed (CPU-throttled) instance where a thread with no request in flight gets no CPU.
     */
    public void onConnectedAsync(UUID userId) {
        try {
            onConnected(userId);
        } catch (Exception e) {
            log.error("[GoogleConnectionService] Post-connect setup failed for userId={}: {}", userId, e.getMessage(), e);
        }
    }

    /**
     * Brings Gmail and Calendar up for a freshly (re)connected user.
     * The Gmail history cursor and the Calendar sync token are preserved, so anything that happened while
     * the connection was down is picked up now - nothing is skipped.
     */
    public void onConnected(UUID userId) {
        User user = userRepository.findById(userId).orElse(null);
        if (user == null) return;

        auditLogService.log(user, "GOOGLE_CONNECTED", "USER", user.getId(),
                "Google (Gmail + Calendar) connected for " + user.getEmail(), null, null, null);

        // Gmail
        markGmailConnected(user);
        if (gmailService.isWatchEnabled()) {
            try {
                gmailService.setupWatch(user);
                gmailService.catchUpHistory(user);
            } catch (Exception e) {
                log.warn("[GoogleConnectionService] Gmail setup failed for userId={}: {}", userId, e.getMessage());
                emailSyncService.recordSyncFailure(user, "Gmail setup failed: " + e.getMessage(), false);
            }
        }

        // Calendar (state, watch channel, initial / incremental sync)
        try {
            // The first import can take a minute; it runs as its own request from the Profile page, not in the callback.
            calendarAutoSetupService.autoSetupCalendar(user, false);
        } catch (Exception e) {
            log.warn("[GoogleConnectionService] Calendar setup failed for userId={}: {}", userId, e.getMessage());
        }
        log.info("[GoogleConnectionService] Google services started for userId={}", userId);
    }

    /**
     * Cuts a person's Google access just before their CRM account is deleted. It runs in its own transaction, committed
     * before the caller deletes the user: the audit entry and the integration states written here point at the user, and
     * inside the delete's own transaction they would still refer to a user that is being removed (the delete then failed).
     * Someone who never connected Google has nothing to stop, so nothing is attempted (and nothing is logged).
     */
    @org.springframework.transaction.annotation.Transactional(propagation = org.springframework.transaction.annotation.Propagation.REQUIRES_NEW)
    public void disconnectBeforeRemoval(User user) {
        if (!tokenService.hasServerConnection(user)) return;
        disconnect(user);
    }

    /** Stops watches (while the token is still valid), revokes the grant, and marks both integrations disconnected. */
    public void disconnect(User user) {
        try {
            gmailService.stopWatch(user);
        } catch (Exception e) {
            log.warn("[GoogleConnectionService] Could not stop Gmail watch for userId={}: {}", user.getId(), e.getMessage());
        }
        try {
            calendarWatchLifecycleService.stopWatch(user);
        } catch (Exception e) {
            log.warn("[GoogleConnectionService] Could not stop Calendar watch for userId={}: {}", user.getId(), e.getMessage());
        }

        tokenService.disconnect(user);
        auditLogService.log(user, "GOOGLE_DISCONNECTED", "USER", user.getId(),
                "Google (Gmail + Calendar) disconnected for " + user.getEmail(), null, null, null);

        gmailStateRepository.findByUserId(user.getId()).ifPresent(st -> {
            st.setIntegrationStatus(GmailIntegrationStatus.DISCONNECTED);
            gmailStateRepository.save(st);
        });
        calendarStateRepository.findByUserId(user.getId()).ifPresent(st -> {
            st.setIntegrationStatus(CalendarIntegrationStatus.DISCONNECTED);
            calendarStateRepository.save(st);
        });
    }

    private void markGmailConnected(User user) {
        GmailIntegrationState st = gmailStateRepository.findByUserId(user.getId())
                .orElseGet(() -> GmailIntegrationState.builder()
                        .user(user)
                        .gmailAddress(user.getEmail())
                        .build());
        st.setIntegrationStatus(GmailIntegrationStatus.CONNECTED);
        st.setLastErrorMessage(null);
        st.setGrantedScopes(tokenService.status(user).grantedScopes());
        gmailStateRepository.save(st);
    }
}

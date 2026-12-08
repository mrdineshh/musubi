package com.econz.crm.meeting;

import com.econz.crm.auth.CurrentUser;
import com.econz.crm.common.response.ApiResponse;
import com.econz.crm.contact.dto.ContactCreateRequest;
import com.econz.crm.meeting.dto.*;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * REST API for the CRM Meeting feature.
 *
 * Endpoints:
 *   POST   /api/v1/meetings                             Create a new Meeting (+ Google Calendar event).
 *   GET    /api/v1/meetings/{id}                        Get a Meeting by ID.
 *   PUT    /api/v1/meetings/{id}                        Update Meeting details + push to Google Calendar.
 *   DELETE /api/v1/meetings/{id}                        Cancel Meeting + push cancellation to Google Calendar.
 *   PATCH  /api/v1/meetings/{id}/outcome                Update CRM outcome only (no Calendar change).
 *   POST   /api/v1/meetings/{id}/attendees/{aId}/contact Add unknown attendee as CRM Contact.
 *
 * All endpoints are authenticated via Firebase JWT.
 * Current user is resolved by the @CurrentUser annotation.
 */
@RestController
@RequestMapping("/api/v1/meetings")
@RequiredArgsConstructor
public class MeetingController {

    private final MeetingService meetingService;
    private final CalendarSyncService calendarSyncService;
    private final RbacService rbacService;

    // ─── Create Meeting ───────────────────────────────────────────────────────

    /**
     * Create a CRM Meeting.
     * - Pushes the event to Google Calendar using the provided Google access token.
     * - Resolves all attendees: CRM User / CRM Contact / Unknown External.
     * - CRM Contacts are auto-associated with the meeting activity.
     * - Returns split attendee lists in the response.
     */
    @PostMapping
    public ResponseEntity<ApiResponse<MeetingResponse>> create(
            @RequestBody @Valid MeetingCreateRequest req,
            @CurrentUser User user) {
        MeetingResponse response = meetingService.create(req, user);
        return ResponseEntity.ok(ApiResponse.of(response));
    }

    // ─── Get Meeting ──────────────────────────────────────────────────────────

    /**
     * Get a CRM Meeting by its ID.
     */
    @GetMapping("/{id}")
    public ResponseEntity<ApiResponse<MeetingResponse>> getById(
            @PathVariable UUID id,
            @CurrentUser User user) {
        // A meeting is an activity: reading it needs the same permission as reading any other activity
        rbacService.requirePermission(user, "activity.view");
        return ResponseEntity.ok(ApiResponse.of(meetingService.getById(id, user)));
    }

    // ─── Sync Meeting from Google Calendar ────────────────────────────────────

    /**
     * Pulls the latest Google Calendar changes for the current user (incremental sync)
     * and returns the up-to-date Meeting. Used by the CRM UI refresh action.
     */
    @PostMapping("/{id}/sync")
    public ResponseEntity<ApiResponse<MeetingResponse>> sync(
            @PathVariable UUID id,
            @CurrentUser User user) {
        CalendarSyncService.SyncOutcome outcome = calendarSyncService.syncForUser(user);
        MeetingResponse response = meetingService.getById(id, user);
        response.setCalendarSyncStatus(outcome.ok() ? "SYNCED"
                : (outcome.error() != null && outcome.error().contains("Re-authorize") ? "AUTH_EXPIRED" : "SYNC_FAILED"));
        return ResponseEntity.ok(ApiResponse.of(response));
    }

    // ─── Update Meeting (CRM + Google Calendar) ───────────────────────────────

    /**
     * Update a Meeting from the CRM UI.
     * - Persists title, description, times, location, attendees in CRM.
     * - Pushes the update to Google Calendar through the user's Google connection and notifies all attendees.
     *
     * Only the organizer (or an admin) may update a meeting.
     */
    @PutMapping("/{id}")
    public ResponseEntity<ApiResponse<MeetingResponse>> update(
            @PathVariable UUID id,
            @RequestBody MeetingUpdateRequest req,
            @CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(meetingService.update(id, req, user)));
    }

    // ─── Cancel Meeting (CRM + Google Calendar) ───────────────────────────────

    /**
     * Cancel a CRM Meeting.
     * - Sets outcome = CANCELLED and status = CANCELLED in CRM.
     * - Pushes a "cancelled" status to Google Calendar so attendees are notified.
     *
     * Only the organizer (or an admin) may cancel a meeting.
     * The push uses the user's server-side Google connection.
     */
    @DeleteMapping("/{id}")
    public ResponseEntity<ApiResponse<Map<String, String>>> cancel(
            @PathVariable UUID id,
            @CurrentUser User user) {
        String calendarSync = meetingService.cancel(id, user);
        return ResponseEntity.ok(ApiResponse.of(Map.of("status", "CANCELLED", "calendarSync", calendarSync)));
    }

    // ─── Update CRM outcome only (no Calendar propagation) ───────────────────

    /**
     * Update just the CRM business outcome of a Meeting.
     * This does NOT modify the Google Calendar event.
     * Allowed values: SCHEDULED | COMPLETED | CANCELLED | NO_SHOW | RESCHEDULED
     */
    @PatchMapping("/{id}/outcome")
    public ResponseEntity<ApiResponse<MeetingResponse>> updateOutcome(
            @PathVariable UUID id,
            @RequestBody MeetingOutcomeUpdateRequest req,
            @CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(meetingService.updateOutcome(id, req, user)));
    }

    // ─── Create Contact from unknown attendee (Chrome extension) ─────────────

    /**
     * Called from the Chrome extension when a user clicks "+ Add as Contact"
     * for an unknown external attendee in a Meeting.
     */
    @PostMapping("/{meetingId}/attendees/{attendeeId}/contact")
    public ResponseEntity<ApiResponse<MeetingResponse>> createContactFromAttendee(
            @PathVariable UUID meetingId,
            @PathVariable UUID attendeeId,
            @RequestBody @Valid ContactCreateRequest req,
            @CurrentUser User user) {
        MeetingResponse response = meetingService.createContactFromAttendee(meetingId, attendeeId, req, user);
        return ResponseEntity.ok(ApiResponse.of(response));
    }

    // ─── Meetings for Contact (Chrome extension sidebar) ─────────────────────

    @GetMapping("/by-contact/{contactId}")
    public ResponseEntity<ApiResponse<List<MeetingResponse>>> getMeetingsForContact(
            @PathVariable UUID contactId,
            @CurrentUser User user) {
        // Same permission as every other activity list: without activity.view no meeting is shown either
        rbacService.requirePermission(user, "activity.view");
        return ResponseEntity.ok(ApiResponse.of(meetingService.getMeetingsForContact(contactId, user)));
    }
}

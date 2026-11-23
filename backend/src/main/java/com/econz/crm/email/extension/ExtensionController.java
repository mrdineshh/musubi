package com.econz.crm.email.extension;

import com.econz.crm.auth.CurrentUser;
import com.econz.crm.common.response.ApiResponse;
import com.econz.crm.email.extension.dto.*;
import com.econz.crm.user.User;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

/**
 * REST controller for Chrome extension ↔ CRM integration API.
 *
 * All endpoints require Firebase JWT authentication (enforced by the security
 * filter chain). RBAC checks are performed inside {@link ExtensionService}.
 *
 * V3.1 spec §14.1 — Extension APIs:
 * <pre>
 *   POST  /api/v1/email/extension/auto-sync     Auto-sync Gmail thread on open (V3.1 correction #1)
 *   POST  /api/v1/email/extension/resolve       Resolve sender to CRM state
 *   POST  /api/v1/email/extension/store         Store/import Gmail thread (manual flow)
 *   POST  /api/v1/email/extension/loop-in-owner Route conversation to owner
 *   GET   /api/v1/email/extension/status        Thread tracking status
 * </pre>
 *
 * Security note: endpoint inputs are NEVER trusted as access decisions.
 * The backend resolves and validates all CRM record access from its own state.
 */
@RestController
@RequestMapping("/api/v1/email/extension")
@RequiredArgsConstructor
public class ExtensionController {

    private final ExtensionService extensionService;
    private final com.econz.crm.rbac.RbacService rbacService;

    // ─── GET /access ──────────────────────────────────────────────────────────

    /**
     * Whether the extension is switched on for the signed-in user (permission extension.use, set by an administrator).
     * Never refused: the extension asks it to decide whether to show itself at all.
     */
    @GetMapping("/access")
    public ResponseEntity<ApiResponse<java.util.Map<String, Object>>> access(@CurrentUser User currentUser) {
        return ResponseEntity.ok(ApiResponse.of(java.util.Map.of(
                "enabled", rbacService.hasPermission(currentUser, ExtensionAccessInterceptor.PERMISSION))));
    }

    // ─── POST /auto-sync (V3.1 correction #1) ────────────────────────────────

    /**
     * Automatic synchronization — called by the extension when a Gmail message/thread
     * is opened and the sender resolves to an existing CRM Contact.
     *
     * No "Store in CRM" button needed: this endpoint resolves + syncs in one call.
     * Returns CONTACT_NOT_FOUND if sender is unknown (extension shows Add Contact).
     */
    @PostMapping("/auto-sync")
    public ResponseEntity<ApiResponse<ExtensionAutoSyncResponse>> autoSync(
            @Valid @RequestBody ExtensionAutoSyncRequest req,
            @CurrentUser User currentUser) {

        ExtensionAutoSyncResponse response = extensionService.autoSync(req, currentUser);
        HttpStatus status = "SYNCED".equals(response.getSyncStatus())
                ? HttpStatus.CREATED : HttpStatus.OK;
        return ResponseEntity.status(status).body(ApiResponse.of(response));
    }



    /**
     * Resolve a Gmail message/sender context to a CRM routing decision.
     *
     * The extension calls this whenever a Gmail message is opened to determine
     * which action panel to display (AUTO_LOG / CONTACT_NOT_FOUND /
     * CONTACT_NO_OWNER / OWNER_MISMATCH / ALREADY_TRACKED).
     */
    @PostMapping("/resolve")
    public ResponseEntity<ApiResponse<ExtensionResolveResponse>> resolve(
            @Valid @RequestBody ExtensionResolveRequest req,
            @CurrentUser User currentUser) {

        ExtensionResolveResponse response = extensionService.resolve(req, currentUser);
        return ResponseEntity.ok(ApiResponse.of(response));
    }

    // ─── POST /store ──────────────────────────────────────────────────────────

    /**
     * Store / import a Gmail thread into CRM and link it to a Contact.
     *
     * Idempotent: subsequent calls for the same Gmail thread ID return
     * ALREADY_STORED without creating duplicates.
     *
     * Returns 201 CREATED on first store; 200 OK when ALREADY_STORED.
     */
    @PostMapping("/store")
    public ResponseEntity<ApiResponse<ExtensionStoreResponse>> store(
            @Valid @RequestBody ExtensionStoreRequest req,
            @CurrentUser User currentUser) {

        ExtensionStoreResponse response = extensionService.store(req, currentUser);

        HttpStatus status = "ALREADY_STORED".equals(response.getStoreStatus())
                ? HttpStatus.OK
                : HttpStatus.CREATED;

        return ResponseEntity.status(status).body(ApiResponse.of(response));
    }

    // ─── POST /loop-in-owner ──────────────────────────────────────────────────

    /**
     * Route a Gmail conversation to the Contact's primary owner.
     *
     * Called when the current user is not the Contact owner and wants to
     * involve the owner. The CRM records the routing intent and emits an
     * outbox event; actual Gmail delivery is handled externally.
     */
    @PostMapping("/loop-in-owner")
    public ResponseEntity<ApiResponse<ExtensionLoopInOwnerResponse>> loopInOwner(
            @Valid @RequestBody ExtensionLoopInOwnerRequest req,
            @CurrentUser User currentUser) {

        ExtensionLoopInOwnerResponse response = extensionService.loopInOwner(req, currentUser);
        return ResponseEntity.ok(ApiResponse.of(response));
    }

    // ─── GET /status ──────────────────────────────────────────────────────────

    /**
     * Return the CRM tracking state of a Gmail thread.
     *
     * Lightweight endpoint for the extension's "tracked / not tracked" indicator.
     * Does not trigger any mutation.
     *
     * @param gmailThreadId Gmail thread ID from the extension context.
     */
    @GetMapping("/status")
    public ResponseEntity<ApiResponse<ExtensionStatusResponse>> status(
            @RequestParam("gmailThreadId") String gmailThreadId,
            @CurrentUser User currentUser) {

        ExtensionStatusResponse response = extensionService.status(gmailThreadId, currentUser);
        return ResponseEntity.ok(ApiResponse.of(response));
    }

    // ─── POST /create-contact ─────────────────────────────────────────────────

    /**
     * Quick-create a contact from the Gmail Chrome extension, assign the current user
     * as owner, resolve/create company, and optionally link/store the Gmail thread.
     */
    @PostMapping("/create-contact")
    public ResponseEntity<ApiResponse<ExtensionCreateContactResponse>> createContact(
            @Valid @RequestBody ExtensionCreateContactRequest req,
            @CurrentUser User currentUser) {

        ExtensionCreateContactResponse response = extensionService.createContact(req, currentUser);
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.of(response));
    }
}

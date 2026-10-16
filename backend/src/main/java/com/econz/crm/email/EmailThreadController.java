package com.econz.crm.email;

import com.econz.crm.auth.CurrentUser;
import com.econz.crm.common.exception.ResourceNotFoundException;
import com.econz.crm.common.response.ApiResponse;
import com.econz.crm.contact.Contact;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

/**
 * REST controller for CRM email threads, messages, and polymorphic associations.
 * Used by frontend EmailThreadComponent and email thread views.
 */
@RestController
@RequestMapping("/api/v1/email/threads")
@RequiredArgsConstructor
public class EmailThreadController {

    private final EmailThreadRepository emailThreadRepository;
    private final EmailThreadAssociationRepository emailThreadAssociationRepository;
    private final EmailMessageRepository emailMessageRepository;
    private final EmailSyncService emailSyncService;
    private final com.econz.crm.communication.GmailService gmailService;
    private final RbacService rbacService;
    private final com.econz.crm.email.extension.EmailThreadService emailThreadService;
    private final EmailThreadAccess threadAccess;
    private final com.econz.crm.association.AssociationRepository associationRepository;
    private final com.econz.crm.audit.AuditLogService auditLogService;

    /**
     * Fetch a complete thread and all its messages ordered chronologically.
     * Supports lookup by CRM thread UUID or Gmail thread ID.
     */
    @GetMapping("/{idOrGmailThreadId}")
    @Transactional(readOnly = true)
    public ResponseEntity<ApiResponse<EmailThreadResponse>> getThread(
            @PathVariable String idOrGmailThreadId,
            @CurrentUser User currentUser) {

        rbacService.requirePermission(currentUser, "activity.view");

        Optional<EmailThread> threadOpt = emailThreadService.findByAnyId(currentUser, idOrGmailThreadId);

        if (threadOpt.isEmpty()) {
            throw new ResourceNotFoundException("Email thread not found: " + idOrGmailThreadId);
        }

        EmailThread thread = threadOpt.get();
        threadAccess.require(currentUser, thread);

        List<EmailMessageSummary> messages = emailMessageRepository
                .findByThreadIdOrderBySentAtAsc(thread.getId())
                .stream()
                .map(m -> EmailMessageSummary.builder()
                        .id(m.getId())
                        .gmailMessageId(m.getGmailMessageId())
                        .rfcMessageId(m.getRfcMessageId())
                        .inReplyTo(m.getInReplyTo())
                        .direction(m.getDirection())
                        .fromAddress(m.getFromAddress())
                        .toAddresses(m.getToAddresses())
                        .ccAddresses(m.getCcAddresses())
                        .bccAddresses(m.getBccAddresses())
                        .snippet(m.getSnippet())
                        .bodyHtml(m.getBodyHtml())
                        .bodyText(m.getBodyText())
                        .webSource(m.getWebSource() != null ? m.getWebSource().name() : "CRM")
                        .messageState(m.getMessageState() != null ? m.getMessageState().name() : "ACTIVE")
                        .attachmentMetadata(m.getAttachmentMetadata())
                        .sentAt(m.getSentAt())
                        .build())
                .toList();

        List<ThreadAssociationSummary> associations = emailThreadAssociationRepository
                .findByThread(thread)
                .stream()
                .map(a -> ThreadAssociationSummary.builder()
                        .id(a.getId())
                        .objectType(a.getObjectType())
                        .recordId(a.getRecordId())
                        .build())
                .toList();

        Contact primary = thread.getPrimaryContact();

        EmailThreadResponse response = EmailThreadResponse.builder()
                .id(thread.getId())
                .gmailThreadId(thread.getGmailThreadId())
                .subject(thread.getSubject())
                .externalParticipantEmail(thread.getExternalParticipantEmail())
                .messageCount(thread.getMessageCount())
                .lastMessageAt(thread.getLastMessageAt())
                .status(thread.getStatus() != null ? thread.getStatus().name() : "ACTIVE")
                .primaryContactId(primary != null ? primary.getId() : null)
                .primaryContactName(primary != null ? primary.getFirstName() + " " + primary.getLastName() : null)
                .primaryContactEmail(primary != null ? primary.getEmail() : null)
                .ownerUserId(primary != null && primary.getOwner() != null ? primary.getOwner().getId() : null)
                .ownerName(primary != null && primary.getOwner() != null ? primary.getOwner().getDisplayName() : null)
                .messages(messages)
                .associations(associations)
                .build();

        return ResponseEntity.ok(ApiResponse.of(response));
    }

    /**
     * Add a polymorphic association to an email thread (e.g. link Company or Deal).
     */
    @PostMapping("/{idOrGmailThreadId}/associations")
    @Transactional
    public ResponseEntity<ApiResponse<ThreadAssociationSummary>> addAssociation(
            @PathVariable String idOrGmailThreadId,
            @Valid @RequestBody AddAssociationRequest req,
            @CurrentUser User currentUser) {

        rbacService.requirePermission(currentUser, "activity.edit");

        EmailThread thread = emailThreadService.findByAnyId(currentUser, idOrGmailThreadId)
                .orElseThrow(() -> new ResourceNotFoundException("Email thread not found: " + idOrGmailThreadId));
        threadAccess.require(currentUser, thread);

        String objType = req.getObjectType().toUpperCase().trim();
        threadAccess.requireRecord(currentUser, objType, req.getRecordId());
        boolean exists = emailThreadAssociationRepository
                .existsByThreadAndObjectTypeAndRecordId(thread, objType, req.getRecordId());

        // the conversation's messages already on the timeline must show on the newly linked record too
        propagateToActivities(thread, objType, req.getRecordId());

        if (exists) {
            EmailThreadAssociation assoc = emailThreadAssociationRepository
                    .findByThread(thread).stream()
                    .filter(a -> a.getObjectType().equals(objType) && a.getRecordId().equals(req.getRecordId()))
                    .findFirst()
                    .orElseThrow();

            return ResponseEntity.ok(ApiResponse.of(ThreadAssociationSummary.builder()
                    .id(assoc.getId())
                    .objectType(assoc.getObjectType())
                    .recordId(assoc.getRecordId())
                    .build()));
        }

        EmailThreadAssociation newAssoc = EmailThreadAssociation.builder()
                .thread(thread)
                .objectType(objType)
                .recordId(req.getRecordId())
                .build();

        newAssoc = emailThreadAssociationRepository.save(newAssoc);
        auditLogService.log(currentUser, "EMAIL_THREAD_LINKED", "EMAIL_THREAD", thread.getId(),
                "Email conversation \"" + thread.getSubject() + "\" linked to " + objType,
                null, java.util.Map.of("objectType", objType, "recordId", req.getRecordId().toString()), null);

        return ResponseEntity.status(201).body(ApiResponse.of(ThreadAssociationSummary.builder()
                .id(newAssoc.getId())
                .objectType(newAssoc.getObjectType())
                .recordId(newAssoc.getRecordId())
                .build()));
    }

    /**
     * Delete a polymorphic association from an email thread.
     */
    @DeleteMapping("/{idOrGmailThreadId}/associations/{objectType}/{recordId}")
    @Transactional
    public ResponseEntity<ApiResponse<Void>> removeAssociation(
            @PathVariable String idOrGmailThreadId,
            @PathVariable String objectType,
            @PathVariable UUID recordId,
            @CurrentUser User currentUser) {

        rbacService.requirePermission(currentUser, "activity.edit");

        EmailThread thread = emailThreadService.findByAnyId(currentUser, idOrGmailThreadId)
                .orElseThrow(() -> new ResourceNotFoundException("Email thread not found: " + idOrGmailThreadId));
        threadAccess.require(currentUser, thread);

        emailThreadAssociationRepository
                .deleteByThreadAndObjectTypeAndRecordId(thread, objectType.toUpperCase().trim(), recordId);
        removeFromActivities(thread, objectType.toUpperCase().trim(), recordId);
        auditLogService.log(currentUser, "EMAIL_THREAD_UNLINKED", "EMAIL_THREAD", thread.getId(),
                "Email conversation \"" + thread.getSubject() + "\" unlinked from " + objectType.toUpperCase().trim(),
                java.util.Map.of("objectType", objectType.toUpperCase().trim(), "recordId", recordId.toString()), null, null);

        return ResponseEntity.ok(ApiResponse.of(null));
    }

    /**
     * Force synchronize a thread against Gmail.
     * Supports CRM thread UUID or Gmail thread ID string.
     * POST /api/v1/email/threads/{idOrGmailThreadId}/sync
     */
    @PostMapping("/{idOrGmailThreadId}/sync")
    public ResponseEntity<ApiResponse<EmailSyncService.SyncResult>> syncThread(
            @PathVariable String idOrGmailThreadId,
            @RequestBody(required = false) Map<String, String> body,
            @CurrentUser User currentUser) {
        if (body != null && body.containsKey("googleAccessToken") && body.get("googleAccessToken") != null && !body.get("googleAccessToken").isBlank()) {
            gmailService.upsertOAuthToken(currentUser, body.get("googleAccessToken"));
        }
        EmailSyncService.SyncResult result = emailSyncService.syncThreadByIdOrGmailId(idOrGmailThreadId, currentUser);
        return ResponseEntity.ok(ApiResponse.of(result));
    }

    /**
     * Force synchronize a specific message against Gmail.
     * POST /api/v1/email/messages/{messageId}/sync
     */
    @PostMapping("/api/v1/email/messages/{messageId}/sync")
    public ResponseEntity<ApiResponse<EmailSyncService.SyncResult>> syncMessage(
            @PathVariable UUID messageId,
            @CurrentUser User currentUser) {
        EmailSyncService.SyncResult result = emailSyncService.syncMessage(messageId, currentUser);
        return ResponseEntity.ok(ApiResponse.of(result));
    }

    /**
     * Get user's Gmail integration and sync health status.
     * GET /api/v1/email/integration/status
     */
    @GetMapping("/api/v1/email/integration/status")
    public ResponseEntity<ApiResponse<GmailIntegrationState>> getIntegrationStatus(
            @CurrentUser User currentUser) {
        GmailIntegrationState state = emailSyncService.getIntegrationStatus(currentUser);
        return ResponseEntity.ok(ApiResponse.of(state));
    }

    /**
     * Direct reply to thread.
     * POST /api/v1/email/threads/{threadId}/reply
     */
    @PostMapping("/{threadId}/reply")
    public ResponseEntity<ApiResponse<com.econz.crm.communication.dto.SendEmailResponse>> replyToThread(
            @PathVariable UUID threadId,
            @Valid @RequestBody com.econz.crm.communication.dto.SendEmailRequest req,
            @CurrentUser User currentUser) {

        rbacService.requirePermission(currentUser, "activity.create");
        EmailThread thread = emailThreadRepository.findById(threadId)
                .orElseThrow(() -> new ResourceNotFoundException("Email thread not found: " + threadId));
        threadAccess.require(currentUser, thread);

        req.setReplyToGmailThreadId(thread.getGmailThreadId());
        com.econz.crm.communication.dto.SendEmailResponse resp = gmailService.sendEmail(req, currentUser);
        return ResponseEntity.status(201).body(ApiResponse.of(resp));
    }

    /**
     * Direct reply-all to thread.
     * POST /api/v1/email/threads/{threadId}/reply-all
     */
    @PostMapping("/{threadId}/reply-all")
    public ResponseEntity<ApiResponse<com.econz.crm.communication.dto.SendEmailResponse>> replyAllToThread(
            @PathVariable UUID threadId,
            @Valid @RequestBody com.econz.crm.communication.dto.SendEmailRequest req,
            @CurrentUser User currentUser) {

        rbacService.requirePermission(currentUser, "activity.create");
        EmailThread thread = emailThreadRepository.findById(threadId)
                .orElseThrow(() -> new ResourceNotFoundException("Email thread not found: " + threadId));
        threadAccess.require(currentUser, thread);

        req.setReplyToGmailThreadId(thread.getGmailThreadId());
        com.econz.crm.communication.dto.SendEmailResponse resp = gmailService.sendEmail(req, currentUser);
        return ResponseEntity.status(201).body(ApiResponse.of(resp));
    }

    /**
     * Forward email thread.
     * POST /api/v1/email/threads/{threadId}/forward
     */
    @PostMapping("/{threadId}/forward")
    public ResponseEntity<ApiResponse<com.econz.crm.communication.dto.SendEmailResponse>> forwardThread(
            @PathVariable UUID threadId,
            @Valid @RequestBody com.econz.crm.communication.dto.SendEmailRequest req,
            @CurrentUser User currentUser) {

        rbacService.requirePermission(currentUser, "activity.create");
        threadAccess.require(currentUser, emailThreadRepository.findById(threadId)
                .orElseThrow(() -> new ResourceNotFoundException("Email thread not found: " + threadId)));

        com.econz.crm.communication.dto.SendEmailResponse resp = gmailService.sendEmail(req, currentUser);
        return ResponseEntity.status(201).body(ApiResponse.of(resp));
    }

    private void propagateToActivities(EmailThread thread, String objType, UUID recordId) {
        com.econz.crm.association.ObjectType type = com.econz.crm.association.ObjectType.valueOf(objType);
        for (EmailMessage m : emailMessageRepository.findByThreadIdOrderBySentAtAsc(thread.getId())) {
            if (m.getActivity() == null) continue;
            UUID activityId = m.getActivity().getId();
            if (associationRepository.existsByFromObjectTypeAndFromRecordIdAndToObjectTypeAndToRecordId(
                    com.econz.crm.association.ObjectType.ACTIVITY, activityId, type, recordId)) continue;
            associationRepository.save(com.econz.crm.association.Association.builder()
                    .fromObjectType(com.econz.crm.association.ObjectType.ACTIVITY).fromRecordId(activityId)
                    .toObjectType(type).toRecordId(recordId)
                    .associationType("ACTIVITY_TO_" + objType)
                    .build());
        }
    }

    private void removeFromActivities(EmailThread thread, String objType, UUID recordId) {
        com.econz.crm.association.ObjectType type = com.econz.crm.association.ObjectType.valueOf(objType);
        for (EmailMessage m : emailMessageRepository.findByThreadIdOrderBySentAtAsc(thread.getId())) {
            if (m.getActivity() == null) continue;
            associationRepository.deleteByFromObjectTypeAndFromRecordIdAndToObjectTypeAndToRecordId(
                    com.econz.crm.association.ObjectType.ACTIVITY, m.getActivity().getId(), type, recordId);
        }
    }

    // ── DTOs ─────────────────────────────────────────────────────────────────

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class EmailThreadResponse {
        private UUID id;
        private String gmailThreadId;
        private String subject;
        private String externalParticipantEmail;
        private int messageCount;
        private LocalDateTime lastMessageAt;
        private String status;

        private UUID primaryContactId;
        private String primaryContactName;
        private String primaryContactEmail;
        private UUID ownerUserId;
        private String ownerName;

        private List<EmailMessageSummary> messages;
        private List<ThreadAssociationSummary> associations;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class EmailMessageSummary {
        private UUID id;
        private String gmailMessageId;
        private String rfcMessageId;
        private String inReplyTo;
        private String direction;
        private String fromAddress;
        private String toAddresses;
        private String ccAddresses;
        private String bccAddresses;
        private String snippet;
        private String bodyHtml;
        private String bodyText;
        private String webSource;
        private String messageState;
        private String attachmentMetadata;
        private LocalDateTime sentAt;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class ThreadAssociationSummary {
        private UUID id;
        private String objectType;
        private UUID recordId;
    }

    @Data
    @NoArgsConstructor
    @AllArgsConstructor
    public static class AddAssociationRequest {
        @NotBlank(message = "objectType is required")
        private String objectType;

        @NotNull(message = "recordId is required")
        private UUID recordId;
    }
}

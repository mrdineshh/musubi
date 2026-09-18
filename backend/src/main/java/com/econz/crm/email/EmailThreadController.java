package com.econz.crm.email;

import com.econz.crm.auth.CurrentUser;
import com.econz.crm.user.User;
import lombok.Builder;
import lombok.Data;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

/**
 * REST endpoint to fetch a complete email thread with all its messages.
 * Used by the frontend EmailThreadComponent to render the conversation view.
 */
@RestController
@RequestMapping("/api/v1/email/threads")
@RequiredArgsConstructor
public class EmailThreadController {

    private final EmailThreadRepository emailThreadRepository;
    private final EmailThreadAssociationRepository emailThreadAssociationRepository;
    private final EmailMessageRepository emailMessageRepository;

    /**
     * Returns a thread and all its messages ordered chronologically.
     * Used by the frontend to render the conversation box.
     */
    @GetMapping("/{gmailThreadId}")
    public ResponseEntity<EmailThreadResponse> getThread(
            @PathVariable String gmailThreadId,
            @CurrentUser User currentUser) {

        return emailThreadRepository.findByGmailThreadId(gmailThreadId)
                .map(thread -> {
                    List<EmailMessageSummary> messages = emailMessageRepository
                            .findByGmailThreadIdOrderBySentAtAsc(gmailThreadId)
                            .stream()
                            .map(m -> EmailMessageSummary.builder()
                                    .id(m.getId())
                                    .gmailMessageId(m.getGmailMessageId())
                                    .direction(m.getDirection())
                                    .fromAddress(m.getFromAddress())
                                    .toAddresses(m.getToAddresses())
                                    .ccAddresses(m.getCcAddresses())
                                    .snippet(m.getSnippet())
                                    .sentAt(m.getSentAt())
                                    .build())
                            .toList();

                    List<ThreadAssociationSummary> associations = emailThreadAssociationRepository
                            .findByThread(thread)
                            .stream()
                            .map(a -> ThreadAssociationSummary.builder()
                                    .objectType(a.getObjectType())
                                    .recordId(a.getRecordId())
                                    .build())
                            .toList();

                    EmailThreadResponse response = EmailThreadResponse.builder()
                            .id(thread.getId())
                            .gmailThreadId(thread.getGmailThreadId())
                            .subject(thread.getSubject())
                            .externalParticipantEmail(thread.getExternalParticipantEmail())
                            .messageCount(thread.getMessageCount())
                            .lastMessageAt(thread.getLastMessageAt())
                            .messages(messages)
                            .associations(associations)
                            .build();

                    return ResponseEntity.ok(response);
                })
                .orElse(ResponseEntity.notFound().build());
    }

    // ── Response DTOs ────────────────────────────────────────────────────────

    @Data @Builder
    public static class EmailThreadResponse {
        private UUID id;
        private String gmailThreadId;
        private String subject;
        private String externalParticipantEmail;
        private int messageCount;
        private LocalDateTime lastMessageAt;
        private List<EmailMessageSummary> messages;
        private List<ThreadAssociationSummary> associations;
    }

    @Data @Builder
    public static class EmailMessageSummary {
        private UUID id;
        private String gmailMessageId;
        private String direction;  // SENT | RECEIVED
        private String fromAddress;
        private String toAddresses;
        private String ccAddresses;
        private String snippet;
        private LocalDateTime sentAt;
    }

    @Data @Builder
    public static class ThreadAssociationSummary {
        private String objectType;
        private UUID recordId;
    }
}

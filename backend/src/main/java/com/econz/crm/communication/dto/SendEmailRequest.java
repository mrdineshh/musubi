package com.econz.crm.communication.dto;

import com.econz.crm.association.dto.AssociationRef;
import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.constraints.NotBlank;
import lombok.*;

import java.util.List;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
// Tabs still running an older frontend may send the removed googleAccessToken field: ignore it.
@com.fasterxml.jackson.annotation.JsonIgnoreProperties(ignoreUnknown = true)
public class SendEmailRequest {

    /**
     * Google OAuth2 access token with gmail.send + gmail.readonly scopes.
     *
     * SECURITY: Write-only in JSON — never included in serialized responses or
     * error envelopes. If this object is accidentally serialized (e.g. by an
     * exception handler), the token will not be exposed.
     */
    /**
     * Optional. Emails are sent through the user's server-side Google connection (Connect Google); a browser token is
     * only a legacy fallback for users who have not connected yet, so it must never be required.
     */
    @JsonProperty(access = JsonProperty.Access.WRITE_ONLY)

    /**
     * Recipient email address(es) (single or comma-separated).
     */
    @NotBlank(message = "to address is required")
    private String to;

    /** Optional CC address (single or comma-separated). */
    private String cc;

    /** Optional BCC address (single or comma-separated). */
    private String bcc;

    @NotBlank(message = "subject is required")
    private String subject;

    /** Plain-text or HTML body. */
    @NotBlank(message = "body is required")
    private String body;

    /** Optional rich HTML body with styled mentions, links, and formatting. */
    private String bodyHtml;

    /**
     * CRM associations the resulting EMAIL activity should be linked to.
     * At least one is required for new thread sends.
     * For replies, this field may be omitted — associations are inherited from the email thread.
     */
    private List<AssociationRef> associations;

    /** Optional file attachments to send with the email. */
    private List<EmailAttachmentDto> attachments;

    // ── Reply threading fields (Phase 7) ─────────────────────────────────────
    // Present only when sending a reply; absent for new thread sends.

    /**
     * Gmail message ID of the message being replied to.
     * Used to look up the RFC2822 Message-ID for the In-Reply-To header.
     * If set, replyToGmailThreadId must also be set.
     */
    private String replyToGmailMessageId;

    /**
     * Gmail thread ID to continue.
     * Must already exist in the email_threads table AND be owned by the current user.
     * If set, associations are inherited from email_thread_associations
     * and the associations field above is ignored.
     */
    private String replyToGmailThreadId;

    /**
     * Extra MIME headers (e.g. List-Unsubscribe) set by server-side callers only. Never read from a JSON request,
     * so a client cannot inject headers such as From or Bcc.
     */
    @com.fasterxml.jackson.annotation.JsonIgnore
    private java.util.Map<String, String> extraHeaders;

    /**
     * True when bodyHtml is a complete, already-cleaned HTML document (a marketing design) that must be sent exactly
     * as given: not sanitized again and not wrapped in the standard template. Server-side callers only.
     */
    @com.fasterxml.jackson.annotation.JsonIgnore
    private boolean preformattedHtml;

    /**
     * The HTML to keep in the CRM for this message when it differs from what is sent (a campaign email without its
     * tracking pixel and tracked links, so that viewing it in the CRM never counts as the recipient opening or
     * clicking). Server-side callers only.
     */
    @com.fasterxml.jackson.annotation.JsonIgnore
    private String recordBodyHtml;

    /** The campaign this email is sent for, so its activity can be told apart from one-to-one email. Server-side callers only. */
    @com.fasterxml.jackson.annotation.JsonIgnore
    private java.util.UUID campaignId;
}

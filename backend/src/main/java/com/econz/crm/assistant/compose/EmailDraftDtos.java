package com.econz.crm.assistant.compose;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.List;

/** Request and response of the email drafting assistant. */
public final class EmailDraftDtos {

    private EmailDraftDtos() {}

    /** What the draft is for; it decides the format of the body and which merge fields exist. */
    public enum Purpose {
        /** A one-to-one email written in the CRM's email composer. */
        CRM_EMAIL,
        /** A campaign email written in the rich text editor (merge fields, no signature). */
        CAMPAIGN_TEXT,
        /** A campaign email that is a complete designed HTML document. */
        CAMPAIGN_HTML
    }

    public enum Role { USER, ASSISTANT }

    public record Turn(@NotNull Role role, @NotBlank @Size(max = 4000) String text) {}

    /**
     * The whole conversation so far, the newest user message last. The browser keeps it while the editor is open and
     * sends it each time, so nothing about the chat is stored on the server. The draft the user is looking at travels
     * with every request, so changes they made by hand are seen too.
     */
    public record DraftRequest(
            @NotNull Purpose purpose,
            @NotEmpty @Size(max = 30) List<@Valid Turn> messages,
            @Size(max = 300_000) String currentBody,
            @Size(max = 500) String subject,
            /** Names of the people the email is for, as shown to the user (CRM email). */
            @Size(max = 500) String recipients,
            @Size(max = 200) String senderName,
            /** True when a signature is added after the body automatically, so the body must not sign off with a name. */
            boolean signatureAdded) {}

    /**
     * message: what the assistant says back (always). subject and body: only when it wrote or changed them; body is
     * always the complete email, never a fragment.
     */
    public record DraftResponse(String message, String subject, String body) {}
}

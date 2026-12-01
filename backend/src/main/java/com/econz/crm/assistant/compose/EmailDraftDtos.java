package com.econz.crm.assistant.compose;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.List;
import java.util.UUID;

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
     * For a campaign email: which parts of the campaign Gemini may read. The browser only says which; the server reads
     * them, and only for a campaign the user may see.
     *
     * @param emailId      the email being written, when it has been saved before
     * @param details      the campaign's name, goal, description and dates
     * @param otherEmails  the campaign's other emails
     * @param styleEmailId an earlier email whose design this one should follow (designed emails only)
     * @param placement    where the email sits in a journey that is still being designed, in words
     */
    public record CampaignRef(@NotNull UUID campaignId, UUID emailId, boolean details, boolean otherEmails, UUID styleEmailId,
                              @Size(max = 600) String placement) {}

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
            boolean signatureAdded,
            /** Campaign emails only: what Gemini may know about the campaign. */
            @Valid CampaignRef campaign) {}

    /**
     * message: what the assistant says back (always). subject and body: only when it wrote or changed them; body is
     * always the complete email, never a fragment.
     */
    public record DraftResponse(String message, String subject, String body) {}
}

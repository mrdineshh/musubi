package com.econz.crm.campaign;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

/** Request and response shapes of the Campaigns API. */
public final class CampaignDtos {

    private CampaignDtos() {}

    public record CampaignRequest(
            String name,
            String description,
            String goal,
            UUID ownerId,
            LocalDate startDate,
            LocalDate endDate) {}

    public record StatusRequest(CampaignStatus status) {}

    /**
     * A campaign as listed and as opened. The engagement figures are null until email tracking exists, so the UI
     * can show "-" instead of a misleading 0%.
     */
    public record CampaignView(
            UUID id,
            String name,
            String description,
            String goal,
            CampaignStatus status,
            UUID ownerId,
            String ownerName,
            String ownerPicture,
            LocalDate startDate,
            LocalDate endDate,
            long contactCount,
            long emailCount,
            Double openRate,
            Double clickRate,
            Long replyCount,
            boolean canEdit,
            boolean canDelete,
            LocalDateTime createdAt,
            LocalDateTime updatedAt,
            /** Number of steps in the journey; 0 when there is none. */
            int journeySteps,
            /** Contacts who have finished the journey (completed it or left early); with contactCount, its progress. */
            long journeyFinished,
            /** The journey's sending is not approved yet: the campaign cannot be activated, resumed or scheduled. */
            boolean awaitingApproval) {}

    /** A campaign a contact belongs to, for the contact's related-records panel. */
    public record ContactCampaign(UUID id, String name, CampaignStatus status) {}

    public record CampaignAnalytics(
            long audience,
            long sent,
            long queued,
            long failed,
            long skipped,
            /** Recipients who opened or clicked. */
            long opened,
            long clicked,
            long replied,
            long unsubscribed,
            Double openRate,
            Double clickRate,
            Double replyRate,
            List<EmailAnalytics> emails,
            List<LinkStat> topLinks,
            /** Null when the campaign has no journey. */
            JourneyProgress journey) {}

    /** How contacts are moving through the journey. */
    public record JourneyProgress(
            long pending,
            long active,
            long completed,
            long exited,
            /** Why contacts left early, e.g. UNSUBSCRIBED, REPLIED, SEND_FAILED. */
            java.util.Map<String, Long> exitReasons,
            List<StepProgress> steps,
            /** The average share of their own path people have covered, 0 to 1; null with nobody in the journey. */
            Double percent,
            /** When the last person can finish if no email is held up; null when nobody is on the way. */
            LocalDateTime expectedFinishAt) {}

    /**
     * Contacts that reached a step, and how many are standing on it right now (waiting on a WAIT step, or for the email
     * of a SEND_EMAIL step to leave). {@code nextDueAt}: for a WAIT step, when the first of them moves on.
     */
    public record StepProgress(int index, long entered, long here, LocalDateTime nextDueAt) {}

    /** A person standing on a journey step. */
    public record JourneyPerson(
            UUID memberId,
            /** Null for a person from an uploaded list. */
            UUID contactId,
            String name,
            String email,
            String companyName,
            /** True when the viewer may not see this contact; the identifying fields are then blank. */
            boolean restricted,
            boolean imported,
            /** When they reached this step. */
            LocalDateTime since,
            /** When the engine looks at them next: the end of their wait, or the next check on their email. */
            LocalDateTime nextRunAt) {}

    public record EmailAnalytics(
            UUID emailId,
            String name,
            long sent,
            long queued,
            long failed,
            long skipped,
            long opened,
            long clicked,
            long replied,
            Double openRate,
            Double clickRate,
            Double replyRate) {}

    /** One audience member and what they did with this campaign's emails: who to follow up with. */
    public record RecipientEngagement(
            UUID contactId,
            String name,
            String email,
            String companyName,
            /** True when the viewer may not see this contact; the identifying fields are then blank. */
            boolean restricted,
            long emailsSent,
            long opened,
            long clicked,
            boolean replied,
            /** The address opted out of campaign email; do not contact it. */
            boolean unsubscribed,
            boolean failed,
            LocalDateTime lastSentAt,
            LocalDateTime lastActivityAt,
            List<String> clickedLinks,
            String journeyStatus,
            String exitReason) {}

    /** What happened to one recipient of one email. */
    public record EmailRecipient(
            UUID contactId,
            String name,
            String email,
            String companyName,
            /** True when the viewer may not see this contact; the identifying fields are then blank. */
            boolean restricted,
            /** SENT, QUEUED, SENDING, FAILED or SKIPPED. */
            String status,
            String error,
            LocalDateTime sentAt,
            LocalDateTime firstOpenedAt,
            boolean opened,
            boolean clicked,
            boolean replied,
            boolean unsubscribed,
            List<String> clickedLinks) {}

    /** The in-depth view of a single email: its figures, its links, and what each recipient did with it. */
    public record EmailAnalysis(
            UUID emailId,
            String name,
            String subject,
            long sent,
            long queued,
            long failed,
            long skipped,
            long opened,
            long clicked,
            long replied,
            /** Recipients of this email whose address has opted out of campaign email. */
            long unsubscribed,
            Double openRate,
            Double clickRate,
            Double replyRate,
            List<LinkStat> links,
            List<EmailRecipient> recipients) {}

    public record LinkStat(String url, long uniqueClicks, long totalClicks) {}

    public record SummaryView(long totalCampaigns, long activeCampaigns, long contactsInCampaigns) {}

    public record AudienceMember(
            /** The audience row; removing a member uses this, because an uploaded person has no contact id. */
            UUID memberId,
            /** Null for a person from an uploaded list. */
            UUID contactId,
            String name,
            String email,
            String companyName,
            String lifecycleStage,
            LocalDateTime addedAt,
            /** The address unsubscribed from campaign email and is skipped by every send. */
            boolean unsubscribed,
            /** True when the viewer may not see this contact; the identifying fields are then blank. */
            boolean restricted,
            /** True for a person from an uploaded list (not a CRM contact). */
            boolean imported) {}

    public record AddContactsRequest(List<UUID> contactIds) {}

    public record AddContactsResult(int added, int alreadyInCampaign, int skipped) {}

    /**
     * "Add everyone this list shows": the same search, filters and saved view the Contacts list takes, so the server
     * finds the people itself (visibility applies) instead of the browser sending thousands of ids.
     */
    public record AddMatchingRequest(String search, UUID companyId, String lifecycleStage, String leadStatus,
                                     String ownerId, String teamId, UUID viewId) {}

    // ─── Audience from an uploaded list ─────────────────────────────────────────

    public record ImportPreviewRequest(String csv) {}

    /** One person to add; the browser sends these back after the user has reviewed the check. */
    public record ImportRow(String firstName, String lastName, String email) {}

    public record ImportRequest(List<ImportRow> rows) {}

    /** What was found wrong (or worth knowing) about one row, and in which column. */
    public record ImportIssue(
            /** FIRST_NAME, LAST_NAME or EMAIL. */
            String field,
            /** ERROR stops the row from being added; WARNING and INFO do not. */
            String severity,
            String message) {}

    /**
     * One checked row. status: OK, CRM_CONTACT (already a contact the user can see: added as that contact), TYPO
     * (a likely mistake, with a suggestion), INVALID, NO_MAIL_SERVER, DUPLICATE, ALREADY_IN_AUDIENCE or UNSUBSCRIBED.
     */
    public record ImportCheckedRow(
            /** Row number as in the spreadsheet: the header is row 1. */
            int row,
            String firstName,
            String lastName,
            String email,
            String status,
            /** True when the row is added as it is (status OK or CRM_CONTACT). */
            boolean importable,
            /** For TYPO: the address with the likely fix applied. */
            String suggestion,
            List<ImportIssue> issues) {}

    public record ImportPreview(
            int totalRows,
            int ok,
            int crmContacts,
            int typos,
            int invalid,
            int duplicates,
            int alreadyInAudience,
            int unsubscribed,
            /** Problems with the file as a whole (no email column, too many rows ...); then there are no rows. */
            List<String> fileProblems,
            List<ImportCheckedRow> rows) {}

    public record ImportResult(int added, int matchedCrmContacts, int alreadyInCampaign, int skipped) {}

    public record EmailRequest(String name, String subject, UUID senderUserId, String bodyHtml,
                               CampaignEmail.ContentType contentType) {}

    public record TestSendResult(String sentTo) {}

    public record EmailView(
            UUID id,
            UUID campaignId,
            String name,
            String subject,
            UUID senderId,
            String senderName,
            String bodyHtml,
            CampaignEmail.ContentType contentType,
            int position,
            LocalDateTime createdAt,
            LocalDateTime updatedAt,
            int queued,
            int sent,
            int failed,
            int skipped,
            /** Files every send of this email carries. */
            List<AttachmentView> attachments) {}

    // ─── New campaigns made from existing ones ──────────────────────────────────

    /** Make a campaign of the people of one group of one email's results (minus the ones the user unticked). */
    public record CreateFromEmailRequest(String name, String segment, List<String> excludeEmails) {}

    /** The new campaign, how many people it starts with, and who was left out and why. */
    public record CreatedCampaignResult(UUID campaignId, String name, int added, int skippedUnsubscribed, int skippedNoAccess) {}

    /** Copy a campaign. A copy of the emails is what a copy of the journey needs, so the journey follows them. */
    public record CloneRequest(String name, Boolean copyAudience, Boolean copyEmails) {}

    public record CloneResult(UUID campaignId, String name, int emails, int audience, int skippedNoAccess) {}

    /** A file attached to a campaign email, without its bytes. */
    public record AttachmentView(UUID id, String fileName, String contentType, long sizeBytes) {}

    /** A file to attach: its bytes as base64 (a data: URL prefix is tolerated), the way the CRM composer sends files. */
    public record AttachmentUpload(String fileName, String contentType, String dataBase64) {}
}

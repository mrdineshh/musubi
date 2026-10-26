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
            long journeyFinished) {}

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
            List<StepProgress> steps) {}

    /** Contacts that reached a step, and how many are on it right now. */
    public record StepProgress(int index, long entered, long here) {}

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
            UUID contactId,
            String name,
            String email,
            String companyName,
            String lifecycleStage,
            LocalDateTime addedAt,
            /** The address unsubscribed from campaign email and is skipped by every send. */
            boolean unsubscribed,
            /** True when the viewer may not see this contact; the identifying fields are then blank. */
            boolean restricted) {}

    public record AddContactsRequest(List<UUID> contactIds) {}

    public record AddContactsResult(int added, int alreadyInCampaign, int skipped) {}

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
            int skipped) {}
}

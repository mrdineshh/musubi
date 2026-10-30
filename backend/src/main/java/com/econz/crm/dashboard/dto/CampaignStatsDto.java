package com.econz.crm.dashboard.dto;

/**
 * Totals over the campaigns the viewer can see, all time (a campaign runs over days or weeks, so a date range would
 * cut its results in two). Rates are fractions of sent emails, null while nothing was sent. Opened, clicked and
 * replied count people per campaign.
 */
public record CampaignStatsDto(
        long totalCampaigns,
        long activeCampaigns,
        long emailsSent,
        long opened,
        long clicked,
        long replied,
        long unsubscribed,
        Double openRate,
        Double replyRate,
        java.util.List<Item> topCampaigns) {

    /** One campaign's results, for the campaigns with the most emails sent. */
    public record Item(String id, String name, String status, long sent, long opened, long replied, Double openRate) {}
}

package com.econz.crm.home;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/** What the Home page shows. Everything here belongs to, or was sent to, the person asking. */
public final class HomeDtos {

    private HomeDtos() {}

    public record HomeView(
            String firstName,
            List<String> sectionOrder,
            List<String> hiddenSections,
            List<String> quickActions,
            List<MeetingItem> meetings,
            boolean calendarSynced,
            Attention attention,
            Numbers numbers,
            List<RecentItem> recent,
            List<ChangeItem> changes,
            int stalledDays) {}

    /** A customer meeting on the person's own calendar, today to Sunday. */
    public record MeetingItem(UUID id, String title, Instant start, Instant end, boolean allDay, String withText,
                              String link, String joinUrl) {}

    /** tone: red, amber, teal or slate. */
    public record Counter(String key, long count, String label, String tone) {}

    public record AttentionItem(String key, String title, String meta, String tag, String tone, String link) {}

    public record Attention(List<Counter> counters, List<AttentionItem> items) {}

    public record Stat(String label, String value, String change, Boolean up, String note) {}

    public record Bar(String label, String value, long count, int percent) {}

    public record TeamChoice(UUID id, String name) {}

    /**
     * The figures box. kind is DEALS, TEAM, BUSINESS, CONTRACTS or CAMPAIGNS. view is "bars", "table" or null. notes are
     * plain sentences shown under the figures (left-out currencies, how a figure is counted).
     */
    public record Numbers(String kind, String title, String rule, String linkLabel, String link,
                          List<Stat> stats, String viewTitle, String view, List<Bar> bars,
                          List<String> columns, List<List<String>> rows,
                          List<TeamChoice> teams, UUID teamId, List<String> notes) {}

    /** type: COMPANY, CONTACT, DEAL, CONTRACT, CAMPAIGN or TEAM. */
    public record RecentItem(String type, UUID id, String label, String typeLabel, String link, Instant openedAt) {}

    public record ChangeItem(UUID id, String type, String text, String actorName, String link, Instant at, boolean unread) {}

    /** An attention row with the date it is sorted by; the date is not sent. */
    record Ranked(AttentionItem item, String counterKey, int rank, LocalDate date) {}
}

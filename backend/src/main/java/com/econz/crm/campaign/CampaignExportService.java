package com.econz.crm.campaign;

import com.econz.crm.campaign.CampaignDtos.EmailAnalysis;
import com.econz.crm.campaign.CampaignDtos.EmailRecipient;
import com.econz.crm.common.export.GoogleSheetsExportService;
import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.time.DateTimeException;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.*;

/**
 * Exports one campaign email's analytics to a Google Sheet in the user's Drive.
 *
 * The rows come from the same analysis the page shows ({@link CampaignService#emailAnalysis}), so a contact the user
 * may not see is as hidden in the sheet as on the page. What the user chose in the export dialog (file name, which
 * people, which columns, whether to start with a summary) is applied here, so the server, not the browser, decides what
 * ends up in the file.
 */
@Service
@RequiredArgsConstructor
public class CampaignExportService {

    public enum Segment { EVERYONE, OPENED, CLICKED, REPLIED, NOT_OPENED, UNSUBSCRIBED, NOT_SENT }

    public enum Column {
        NAME("Name"), EMAIL("Email"), COMPANY("Company"), WHAT_HAPPENED("What happened"), DELIVERY("Delivery"),
        SENT_AT("Sent"), FIRST_OPENED("First opened"), OPENED("Opened"), CLICKED("Clicked"), REPLIED("Replied"),
        UNSUBSCRIBED("Unsubscribed"), CLICKED_LINKS("Links clicked"), ERROR("Error");

        final String header;
        Column(String header) { this.header = header; }
    }

    /** What the user decided in the export dialog. Every field is optional. */
    public record ExportRequest(String title, String segment, List<String> columns, Boolean includeSummary,
                                List<String> excludeEmails, String timeZone) {}

    static final List<Column> DEFAULT_COLUMNS = List.of(Column.NAME, Column.EMAIL, Column.COMPANY, Column.WHAT_HAPPENED,
            Column.SENT_AT, Column.FIRST_OPENED, Column.CLICKED_LINKS);
    static final int MAX_TITLE = 100;
    static final int MAX_EXCLUDED = 10_000;

    private static final DateTimeFormatter STAMP = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm");

    private final CampaignService campaigns;
    private final GoogleSheetsExportService sheets;

    /** @return the URL of the new spreadsheet */
    public String export(UUID campaignId, UUID emailId, ExportRequest req, String googleToken, User user) {
        EmailAnalysis analysis = campaigns.emailAnalysis(campaignId, emailId, user);
        Built built = build(analysis, req == null ? new ExportRequest(null, null, null, null, null, null) : req);
        return sheets.exportToSheets(googleToken, built.title(), built.headers(), built.rows());
    }

    record Built(String title, List<String> headers, List<List<Object>> rows, int people) {}

    /** The sheet's content. Separate from the Google call so it can be checked without Google. */
    static Built build(EmailAnalysis a, ExportRequest req) {
        Segment segment = parseSegment(req.segment());
        List<Column> columns = parseColumns(req.columns());
        ZoneId zone = zone(req.timeZone());
        Set<String> excluded = new HashSet<>();
        if (req.excludeEmails() != null) {
            if (req.excludeEmails().size() > MAX_EXCLUDED) {
                throw new IllegalArgumentException("Too many people were left out of the export.");
            }
            req.excludeEmails().stream().filter(Objects::nonNull).map(e -> e.trim().toLowerCase(Locale.ROOT)).forEach(excluded::add);
        }

        List<EmailRecipient> people = new ArrayList<>();
        for (EmailRecipient r : a.recipients()) {
            // A contact the user may not see is not in the file at all (the page hides them the same way).
            if (r.restricted() || !inSegment(r, segment)) continue;
            if (r.email() != null && excluded.contains(r.email().trim().toLowerCase(Locale.ROOT))) continue;
            people.add(r);
        }

        List<List<Object>> rows = new ArrayList<>();
        boolean summary = req.includeSummary() == null || req.includeSummary();
        String zoneLabel = zone.getId();
        if (summary) {
            rows.add(row("Subject", a.subject()));
            rows.add(row("Sent", a.sent()));
            rows.add(row("Opened", a.opened() + " (" + percent(a.openRate()) + ")"));
            rows.add(row("Clicked", a.clicked() + " (" + percent(a.clickRate()) + ")"));
            rows.add(row("Replied", a.replied() + " (" + percent(a.replyRate()) + ")"));
            rows.add(row("Unsubscribed", a.unsubscribed()));
            rows.add(row("Not sent", a.failed() + a.skipped() + a.queued()));
            rows.add(row("People in this export", people.size() + (segment == Segment.EVERYONE ? "" : " (" + label(segment) + ")")));
            for (CampaignDtos.LinkStat link : a.links()) {
                rows.add(row("Link: " + link.url(), link.uniqueClicks() + " people, " + link.totalClicks() + " clicks"));
            }
            rows.add(new ArrayList<>());
        }
        List<Object> head = new ArrayList<>();
        for (Column c : columns) {
            head.add(c == Column.SENT_AT || c == Column.FIRST_OPENED ? c.header + " (" + zoneLabel + ")" : c.header);
        }
        rows.add(head);
        for (EmailRecipient r : people) {
            List<Object> line = new ArrayList<>();
            for (Column c : columns) line.add(cell(c, r, zone));
            rows.add(line);
        }

        String title = title(req.title(), a.name());
        // The sheet service writes its header row first; with a summary that row is the report's title instead.
        List<String> headers;
        if (summary) {
            // The sheet is sized to the header row, so it must be as wide as the people table below it.
            headers = new ArrayList<>(List.of("Campaign email report", a.name() == null ? "" : a.name()));
            while (headers.size() < columns.size()) headers.add("");
        } else {
            headers = head.stream().map(String::valueOf).toList();
        }
        List<List<Object>> data = summary ? rows : rows.subList(1, rows.size());
        return new Built(title, headers, data, people.size());
    }

    private static Object cell(Column c, EmailRecipient r, ZoneId zone) {
        return switch (c) {
            case NAME -> nz(r.name());
            case EMAIL -> nz(r.email());
            case COMPANY -> nz(r.companyName());
            case WHAT_HAPPENED -> whatHappened(r);
            case DELIVERY -> r.status();
            case SENT_AT -> stamp(r.sentAt(), zone);
            case FIRST_OPENED -> stamp(r.firstOpenedAt(), zone);
            case OPENED -> yes(r.opened() || r.replied());
            case CLICKED -> yes(r.clicked());
            case REPLIED -> yes(r.replied());
            case UNSUBSCRIBED -> yes(r.unsubscribed());
            case CLICKED_LINKS -> r.clickedLinks() == null ? "" : String.join(", ", r.clickedLinks());
            case ERROR -> nz(r.error());
        };
    }

    /** The same wording as the table on the page. */
    static String whatHappened(EmailRecipient r) {
        if (!"SENT".equals(r.status())) {
            return switch (r.status()) {
                case "FAILED" -> "Failed";
                case "SKIPPED" -> "Skipped";
                default -> "Waiting to send";
            };
        }
        List<String> parts = new ArrayList<>();
        if (r.replied()) parts.add("Replied");
        else if (r.clicked()) parts.add("Clicked");
        else if (r.opened()) parts.add("Opened");
        else parts.add("Not opened");
        if (r.unsubscribed()) parts.add("Unsubscribed");
        return String.join(", ", parts);
    }

    static boolean inSegment(EmailRecipient r, Segment segment) {
        boolean sent = "SENT".equals(r.status());
        return switch (segment) {
            case EVERYONE -> true;
            // A reply counts as an open: the person read it even if the pixel was blocked (same as the page).
            case OPENED -> sent && (r.opened() || r.replied());
            case CLICKED -> sent && r.clicked();
            case REPLIED -> sent && r.replied();
            case NOT_OPENED -> sent && !r.opened() && !r.replied();
            case UNSUBSCRIBED -> r.unsubscribed();
            case NOT_SENT -> !sent;
        };
    }

    static Segment parseSegment(String s) {
        if (s == null || s.isBlank()) return Segment.EVERYONE;
        try {
            return Segment.valueOf(s.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            throw new IllegalArgumentException("Unknown group of people: " + s);
        }
    }

    static List<Column> parseColumns(List<String> names) {
        if (names == null || names.isEmpty()) return DEFAULT_COLUMNS;
        LinkedHashSet<Column> out = new LinkedHashSet<>();
        for (String n : names) {
            try {
                out.add(Column.valueOf(n.trim().toUpperCase(Locale.ROOT)));
            } catch (Exception e) {
                throw new IllegalArgumentException("Unknown column: " + n);
            }
        }
        return new ArrayList<>(out);
    }

    /** A clean file name: trimmed, no control characters, capped; the email's name when none is given. */
    static String title(String requested, String emailName) {
        String t = requested == null ? "" : requested.replaceAll("\\p{Cntrl}", " ").replaceAll("\\s+", " ").trim();
        if (t.isEmpty()) t = (emailName == null || emailName.isBlank() ? "Campaign email" : emailName.trim()) + " - analytics";
        return t.length() > MAX_TITLE ? t.substring(0, MAX_TITLE).trim() : t;
    }

    private static ZoneId zone(String id) {
        if (id == null || id.isBlank()) return ZoneOffset.UTC;
        try {
            return ZoneId.of(id.trim());
        } catch (DateTimeException e) {
            return ZoneOffset.UTC;
        }
    }

    /** Times are stored in UTC. */
    private static String stamp(LocalDateTime utc, ZoneId zone) {
        return utc == null ? "" : STAMP.format(utc.atOffset(ZoneOffset.UTC).atZoneSameInstant(zone));
    }

    private static String percent(Double rate) {
        return rate == null ? "-" : Math.round(rate * 100) + "%";
    }

    private static String label(Segment s) {
        return switch (s) {
            case EVERYONE -> "everyone";
            case OPENED -> "opened";
            case CLICKED -> "clicked";
            case REPLIED -> "replied";
            case NOT_OPENED -> "not opened";
            case UNSUBSCRIBED -> "unsubscribed";
            case NOT_SENT -> "not sent";
        };
    }

    private static String yes(boolean b) { return b ? "Yes" : "No"; }

    private static String nz(String s) { return s == null ? "" : s; }

    private static List<Object> row(Object a, Object b) {
        List<Object> r = new ArrayList<>();
        r.add(a);
        r.add(b);
        return r;
    }
}

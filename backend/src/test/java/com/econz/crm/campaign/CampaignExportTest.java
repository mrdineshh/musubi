package com.econz.crm.campaign;

import com.econz.crm.campaign.CampaignDtos.EmailAnalysis;
import com.econz.crm.campaign.CampaignDtos.EmailRecipient;
import com.econz.crm.campaign.CampaignDtos.LinkStat;
import com.econz.crm.campaign.CampaignExportService.ExportRequest;
import org.junit.jupiter.api.Test;

import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

/** What goes into the exported sheet: the people chosen, the columns chosen, the name and the layout. */
class CampaignExportTest {

    private static final LocalDateTime SENT = LocalDateTime.of(2026, 10, 26, 11, 14);
    private static final LocalDateTime OPENED = LocalDateTime.of(2026, 10, 26, 11, 15);

    private EmailRecipient person(String name, String email, String status, boolean opened, boolean clicked,
                                  boolean replied, boolean unsubscribed, boolean restricted) {
        return new EmailRecipient(UUID.randomUUID(), restricted ? null : name, restricted ? null : email,
                restricted ? null : "Econz", restricted, status, null, "SENT".equals(status) ? SENT : null,
                opened ? OPENED : null, opened, clicked, replied, unsubscribed,
                clicked ? List.of("https://example.com/") : List.of());
    }

    private EmailAnalysis analysis() {
        return new EmailAnalysis(UUID.randomUUID(), "First Invite mail", "Invitation Test mail",
                5, 0, 1, 0, 3, 1, 1, 1, 0.6, 0.2, 0.2,
                List.of(new LinkStat("https://example.com/", 1, 2)),
                List.of(person("Vaishnavi", "v@example.com", "SENT", true, false, true, false, false),
                        person("Jithin", "j@example.com", "SENT", true, true, false, false, false),
                        person("Sujeeth", "s@example.com", "SENT", false, false, false, false, false),
                        person("Pardhesh", "p@example.com", "SENT", true, false, false, true, false),
                        person("Hidden", "h@example.com", "SENT", true, false, false, false, true),
                        person("Nina", "n@example.com", "FAILED", false, false, false, false, false)));
    }

    private ExportRequest request(String title, String segment, List<String> columns, Boolean summary, List<String> excluded) {
        return new ExportRequest(title, segment, columns, summary, excluded, "Asia/Kolkata");
    }

    @Test
    void everyoneIsExportedWithTheDefaultColumnsAndASummaryOnTop() {
        CampaignExportService.Built b = CampaignExportService.build(analysis(), request(null, null, null, null, null));

        assertEquals("First Invite mail - analytics", b.title());
        assertEquals(5, b.people(), "the contact the user cannot see is not exported");
        assertEquals("Campaign email report", b.headers().get(0));
        assertEquals(CampaignExportService.DEFAULT_COLUMNS.size(), b.headers().size(), "wide enough for the people table");
        assertEquals("Subject", b.rows().get(0).get(0));
        assertEquals("Invitation Test mail", b.rows().get(0).get(1));
        List<Object> header = b.rows().stream().filter(r -> "Name".equals(r.isEmpty() ? null : r.get(0))).findFirst().orElseThrow();
        assertEquals("Sent (Asia/Kolkata)", header.get(4));
        // 11:14 UTC is 16:44 in India.
        List<Object> first = b.rows().get(b.rows().indexOf(header) + 1);
        assertEquals("Vaishnavi", first.get(0));
        assertEquals("Replied", first.get(3));
        assertEquals("2026-10-26 16:44", first.get(4));
        assertEquals("2026-10-26 16:45", first.get(5));
    }

    @Test
    void thePageWordingIsUsedForWhatHappened() {
        EmailAnalysis a = analysis();
        assertEquals("Replied", CampaignExportService.whatHappened(a.recipients().get(0)));
        assertEquals("Clicked", CampaignExportService.whatHappened(a.recipients().get(1)));
        assertEquals("Not opened", CampaignExportService.whatHappened(a.recipients().get(2)));
        assertEquals("Opened, Unsubscribed", CampaignExportService.whatHappened(a.recipients().get(3)));
        assertEquals("Failed", CampaignExportService.whatHappened(a.recipients().get(5)));
    }

    @Test
    void aGroupOfPeopleCanBeChosen() {
        assertEquals(3, build("OPENED").people(), "everyone who opened, including those who clicked or replied");
        assertEquals(1, build("CLICKED").people());
        assertEquals(1, build("REPLIED").people());
        assertEquals(1, build("NOT_OPENED").people(), "sent but not opened");
        assertEquals(1, build("UNSUBSCRIBED").people());
        assertEquals(1, build("NOT_SENT").people());
        assertThrows(IllegalArgumentException.class, () -> build("NOBODY"));
    }

    private CampaignExportService.Built build(String segment) {
        return CampaignExportService.build(analysis(), request(null, segment, null, false, null));
    }

    @Test
    void peopleCanBeLeftOut() {
        CampaignExportService.Built b = CampaignExportService.build(analysis(),
                request(null, null, List.of("name", "email"), false, List.of(" V@Example.com ", "j@example.com")));
        assertEquals(3, b.people());
        assertEquals(List.of("Name", "Email"), b.headers());
        assertEquals(3, b.rows().size(), "no summary and no header row among the data");
    }

    @Test
    void columnsAreChosenAndOrderedByTheUser() {
        CampaignExportService.Built b = CampaignExportService.build(analysis(),
                request("My list", "REPLIED", List.of("EMAIL", "NAME", "EMAIL", "REPLIED", "UNSUBSCRIBED"), false, null));
        assertEquals("My list", b.title());
        assertEquals(List.of("Email", "Name", "Replied", "Unsubscribed"), b.headers());
        assertEquals(List.of("v@example.com", "Vaishnavi", "Yes", "No"), b.rows().get(0));
        assertThrows(IllegalArgumentException.class,
                () -> CampaignExportService.build(analysis(), request(null, null, List.of("SECRET"), false, null)));
    }

    @Test
    void aContactTheUserCannotSeeIsNotInTheSheetAtAll() {
        CampaignExportService.Built b = CampaignExportService.build(analysis(),
                request(null, "OPENED", List.of("NAME", "EMAIL", "COMPANY", "WHAT_HAPPENED"), false, null));
        assertEquals(3, b.rows().size());
        assertFalse(b.rows().toString().contains("h@example.com"));
        assertFalse(b.rows().toString().contains("Hidden"));
        assertFalse(b.rows().toString().contains("restricted"));
    }

    @Test
    void theSummaryCanBeLeftOutAndLinksAreListed() {
        CampaignExportService.Built with = CampaignExportService.build(analysis(), request(null, null, null, true, null));
        assertTrue(with.rows().stream().anyMatch(r -> String.valueOf(r.get(0)).startsWith("Link: https://example.com/")));
        assertTrue(with.rows().stream().anyMatch(r -> "Opened".equals(r.get(0)) && "3 (60%)".equals(r.get(1))));

        CampaignExportService.Built without = CampaignExportService.build(analysis(), request(null, null, null, false, null));
        assertEquals(5, without.rows().size());
        assertEquals("Name", without.headers().get(0));
    }

    @Test
    void theFileNameIsCleanedAndCapped() {
        assertEquals("Q4 list", CampaignExportService.title("  Q4\n\tlist ", "x"));
        assertEquals(CampaignExportService.MAX_TITLE, CampaignExportService.title("y".repeat(300), "x").length());
        assertEquals("Welcome - analytics", CampaignExportService.title("   ", "Welcome"));
        assertEquals("Campaign email - analytics", CampaignExportService.title(null, null));
    }

    @Test
    void anUnknownTimeZoneFallsBackToUtc() {
        CampaignExportService.Built b = CampaignExportService.build(analysis(),
                new ExportRequest(null, "REPLIED", List.of("SENT_AT"), false, null, "Not/AZone"));
        assertEquals("Sent (Z)", b.headers().get(0));
        assertEquals("2026-10-26 11:14", b.rows().get(0).get(0));
    }
}

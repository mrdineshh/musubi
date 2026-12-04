package com.econz.crm.campaign;

import com.econz.crm.campaign.CampaignDtos.EmailRequest;
import com.econz.crm.campaign.CampaignDtos.TestSendResult;
import com.econz.crm.common.exception.ForbiddenException;
import com.econz.crm.common.service.HtmlSanitizerService;
import com.econz.crm.communication.GmailService;
import com.econz.crm.communication.dto.SendEmailRequest;
import com.econz.crm.contact.Contact;
import com.econz.crm.googleauth.GoogleTokenService;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import jakarta.mail.Multipart;
import jakarta.mail.internet.MimeMessage;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/** Pasted HTML designs: cleaning, personalising and tracking them, sending them as designed, and test sends. */
class CampaignHtmlEmailTest {

    /** What a design tool exports: a full document with a head, styles, media queries and Outlook comments. */
    private static final String DESIGN = """
            <!DOCTYPE html>
            <html lang="en"><head><meta charset="utf-8"><title>Spring sale</title>
            <style>
              @media (max-width: 600px) { .col { width: 100% !important; } }
              body { margin: 0; background: #f4f4f4; }
            </style>
            <!--[if mso]><style>td { font-family: Arial; }</style><![endif]-->
            </head>
            <body>
              <table role="presentation" width="600" style="margin:0 auto"><tr><td class="col" style="padding:20px">
                <img src="https://cdn.example.com/hero.png" alt="Hero" width="560">
                <h1 style="color:#222">Hi {{firstName}}, our spring sale is on</h1>
                <p><a href="https://shop.example.com/sale" style="background:#e11;color:#fff">Shop the sale</a></p>
                <p><a href="mailto:help@example.com">Questions?</a></p>
              </td></tr></table>
            </body></html>
            """;

    private final MarketingHtmlSanitizer sanitizer = new MarketingHtmlSanitizer();
    private final CampaignEmailRenderer renderer = new CampaignEmailRenderer();
    private final User owner = User.builder().id(UUID.randomUUID()).name("Pardhesh Maddala").email("owner@acme.com").build();

    private static CampaignEmail design(String html) {
        CampaignEmail e = new CampaignEmail();
        e.setContentType(CampaignEmail.ContentType.HTML);
        e.setSubject("Spring sale for {{firstName}}");
        e.setBodyHtml(html);
        return e;
    }

    private static Contact contact(String first) {
        Contact c = new Contact();
        c.setId(UUID.randomUUID());
        c.setFirstName(first);
        c.setEmail("a@example.com");
        return c;
    }

    private static CampaignEmailRenderer.Tracking tracking() {
        return new CampaignEmailRenderer.Tracking("https://x/u/t", "https://x/t/o/t", url -> "https://x/c/t?u=" + url.hashCode());
    }

    @Test
    void everyEmailCarriesThePostalAddress() {
        CampaignEmail plain = new CampaignEmail();
        plain.setContentType(CampaignEmail.ContentType.RICH_TEXT);
        plain.setSubject("Hello");
        plain.setBodyHtml("<p>Hi</p>");
        CampaignEmailRenderer.Rendered r = renderer.render(plain, contact("Asha"), owner, tracking(), "Hi");
        assertTrue(r.html().contains("Brigade Road, Bengaluru"), "html footer");
        assertTrue(r.text().contains("Brigade Road, Bengaluru"), "text footer");

        // A design that places its own unsubscribe link still gets the address.
        CampaignEmailRenderer.Rendered d = renderer.render(design(DESIGN + "{{unsubscribeUrl}}"), contact("Asha"), owner, tracking(), "Hi");
        assertTrue(d.html().contains("Brigade Road, Bengaluru"), "design footer");
    }

    // ─── Cleaning ──────────────────────────────────────────────────────────────

    @Test
    void cleaningKeepsEverythingTheDesignDependsOn() {
        String out = sanitizer.clean(DESIGN);
        assertTrue(out.toLowerCase().startsWith("<!doctype html>"));
        assertTrue(out.contains("@media (max-width: 600px)"), "media queries");
        assertTrue(out.contains("<!--[if mso]>"), "Outlook conditional comments");
        assertTrue(out.contains("<title>Spring sale</title>"));
        assertTrue(out.contains("<table role=\"presentation\" width=\"600\""));
        assertTrue(out.contains("style=\"padding:20px\""), "inline styles");
        assertTrue(out.contains("src=\"https://cdn.example.com/hero.png\""), "hosted images");
        assertTrue(out.contains("href=\"mailto:help@example.com\""));
    }

    @Test
    void cleaningRemovesWhatCouldRunOrPhoneHome() {
        String dirty = "<html><head><base href=\"https://evil.example/\"><meta http-equiv=\"refresh\" content=\"0;url=https://evil.example\">"
                + "<script>alert(1)</script></head><body onload=\"steal()\">"
                + "<a href=\"javascript:alert(1)\" onclick=\"x()\">a</a>"
                + "<a href=\"  java\tscript:alert(1)\">sneaky</a>"
                + "<a href=\"data:text/html;base64,PHNjcmlwdD4=\">data</a>"
                + "<iframe src=\"https://evil.example\"></iframe><form action=\"https://evil.example\"><input name=\"x\"></form>"
                + "<p style=\"width:expression(alert(1))\">text</p><object data=\"x.swf\"></object>"
                + "<img src=\"https://cdn.example.com/a.png\" onerror=\"x()\"></body></html>";
        String out = sanitizer.clean(dirty).toLowerCase();
        for (String bad : new String[]{"<script", "alert(1)", "onload", "onclick", "onerror", "javascript:", "java\tscript",
                "data:text/html", "<iframe", "<form", "<input", "<object", "<base", "http-equiv", "expression("}) {
            assertFalse(out.contains(bad), "should be gone: " + bad);
        }
        assertTrue(out.contains("https://cdn.example.com/a.png"), "the image stays");
        assertTrue(out.contains(">text</p>"));
    }

    @Test
    void embeddedRasterImagesStayButEmbeddedSvgGoes() {
        String out = sanitizer.clean("<img src=\"data:image/png;base64,AAAA\"><img src=\"data:image/svg+xml;base64,BBBB\">");
        assertTrue(out.contains("data:image/png;base64,AAAA"));
        assertFalse(out.contains("svg+xml"));
    }

    @Test
    void styleBlocksWithScriptingTricksAreDefanged() {
        String out = sanitizer.clean("<html><head><style>p{width:expression(alert(1))} .ok{color:red}</style></head><body><p>x</p></body></html>");
        assertFalse(out.contains("expression("));
        assertTrue(out.contains(".ok{color:red}"));
    }

    @Test
    void visibleContentMeansTextOrAnImage() {
        assertTrue(sanitizer.hasVisibleContent(DESIGN));
        assertTrue(sanitizer.hasVisibleContent("<img src=\"https://x/y.png\">"));
        assertFalse(sanitizer.hasVisibleContent("<html><head><style>p{}</style></head><body></body></html>"));
        assertFalse(sanitizer.hasVisibleContent("   "));
        assertFalse(sanitizer.hasVisibleContent(null));
    }

    // ─── Designs copied from a chat assistant ──────────────────────────────────

    @Test
    void aMarkdownCodeFenceAroundTheHtmlIsRemovedAndStylesStayInTheHead() {
        String pasted = "```html\n" + DESIGN + "\n```";
        String out = sanitizer.clean(pasted);
        assertFalse(out.contains("```"), "the fence is not part of the email");
        assertTrue(out.toLowerCase().startsWith("<!doctype html>"));
        assertTrue(out.indexOf("@media (max-width: 600px)") < out.indexOf("<body"), "the stylesheet is in the head");
    }

    @Test
    void anAlreadySavedDesignWithAFenceAndBodyStylesIsRepairedWhenSent() {
        String saved = "<html><body>```html\n<style>.x{color:red}</style><p class=\"x\">Hello</p>\n```</body></html>";
        String html = renderer.render(design(saved), contact("Asha"), owner, tracking(), "").html();
        assertFalse(html.contains("```"));
        assertTrue(html.indexOf("<style>") < html.indexOf("<body"), "the stylesheet moved to the head");
    }

    @Test
    void stylesheetRulesAreCopiedOntoTheElementsAsInlineStyles() {
        String html = "<html><head><style>:root{--brand:#e11} .btn{background:var(--brand);padding:8px} p.btn{color:#fff} "
                + "#top{margin:0} @media (max-width:600px){.btn{width:100%}} a:hover{color:red}</style></head>"
                + "<body><p id=\"top\" class=\"btn\" style=\"padding:20px\">Go</p><a href=\"https://x.example/\">x</a></body></html>";
        String out = renderer.render(design(html), contact("Asha"), owner, tracking(), "").html();
        assertTrue(out.contains("background:#e11"), "the variable is resolved: " + out);
        assertTrue(out.contains("padding:20px"), "the element's own style wins");
        String p = out.substring(out.indexOf("<p id=\"top\""), out.indexOf("</p>"));
        assertFalse(p.contains("padding:8px"), "the stylesheet's padding lost to the element's own: " + p);
        assertTrue(p.contains("color:#fff") && p.contains("margin:0"), p);
        assertTrue(out.contains("@media (max-width:600px)"), "media queries stay in the stylesheet");
    }

    // ─── Rendering a design for one recipient ──────────────────────────────────

    @Test
    void aDesignKeepsItsHeadAndStylesWhileMergeFieldsLinksAndFooterAreAdded() {
        CampaignEmailRenderer.Rendered r = renderer.render(design(sanitizer.clean(DESIGN)), contact("Asha"), owner, tracking(), "");

        assertEquals("Spring sale for Asha", r.subject());
        assertTrue(r.html().contains("Hi Asha, our spring sale is on"));
        assertTrue(r.html().contains("@media (max-width: 600px)"), "head styles survive rendering");
        assertTrue(r.html().contains("<!--[if mso]>"));
        assertTrue(r.html().contains("href=\"https://x/c/t?u=" + "https://shop.example.com/sale".hashCode() + "\""), "web links are tracked");
        assertTrue(r.html().contains("href=\"mailto:help@example.com\""), "mailto is left alone");
        assertTrue(r.html().contains("src=\"https://cdn.example.com/hero.png\""), "images are not tracked");
        assertTrue(r.html().contains("href=\"https://x/u/t\""), "an unsubscribe footer is added");
        assertTrue(r.html().contains("<img src=\"https://x/t/o/t\""), "and the open pixel");
        assertTrue(r.html().indexOf("</table>") < r.html().indexOf("unsubscribe</a>"), "inside the body, after the design");
    }

    @Test
    void aDesignThatPlacesItsOwnUnsubscribeLinkGetsNoExtraFooter() {
        String html = "<html><body><p>Hello {{firstName}}</p><a href=\"{{unsubscribeUrl}}\">Opt out</a></body></html>";
        CampaignEmailRenderer.Rendered r = renderer.render(design(html), contact("Asha"), owner, tracking(), "");

        assertTrue(r.html().contains("<a href=\"https://x/u/t\">Opt out</a>"), "the real link, not tracked");
        assertEquals(1, r.html().split("https://x/u/t\"", -1).length - 1, "no second unsubscribe footer");
        assertFalse(r.html().contains("{{"));
    }

    @Test
    void richTextEmailsAreRenderedAsBefore() {
        CampaignEmail e = new CampaignEmail();
        e.setSubject("Hi");
        e.setBodyHtml("<p>Hello {{firstName}}</p>");
        CampaignEmailRenderer.Rendered r = renderer.render(e, contact("Asha"), owner, tracking(), "");
        assertTrue(r.html().contains("Hello Asha"));
        assertFalse(r.html().toLowerCase().contains("<html"), "a fragment stays a fragment");
    }

    @Test
    void thePlainTextVersionOfADesignIsItsBodyTextWithoutTheTitleOrStyles() {
        String text = new HtmlSanitizerService().convertToPlainText(DESIGN);
        assertTrue(text.contains("our spring sale is on"));
        assertFalse(text.contains("Spring sale Hi"), "the <title> is not part of the message");
        assertFalse(text.contains("@media"), "styles are not text");
    }

    // ─── What goes on the wire ─────────────────────────────────────────────────

    private GmailService gmailWithRealMimeBuilder() {
        GmailService svc = mock(GmailService.class, withSettings().defaultAnswer(CALLS_REAL_METHODS));
        ReflectionTestUtils.setField(svc, "htmlSanitizerService", new HtmlSanitizerService());
        return svc;
    }

    /** The MIME builder is private; call it the way the send does. */
    private static MimeMessage mime(GmailService svc, SendEmailRequest req) throws Exception {
        java.lang.reflect.Method m = GmailService.class.getDeclaredMethod(
                "buildMimeMessage", SendEmailRequest.class, boolean.class, String.class, String.class);
        m.setAccessible(true);
        return (MimeMessage) m.invoke(svc, req, false, null, null);
    }

    private static String htmlPart(MimeMessage mime) throws Exception {
        mime.saveChanges();
        Object content = mime.getContent();
        Multipart alt = (Multipart) content;
        return (String) alt.getBodyPart(1).getContent();
    }

    @Test
    void aPreformattedDesignIsSentExactlyAsGivenNotSanitizedOrWrapped() throws Exception {
        String rendered = renderer.render(design(sanitizer.clean(DESIGN)), contact("Asha"), owner, tracking(), "").html();
        SendEmailRequest req = SendEmailRequest.builder().to("a@example.com").subject("s").body("plain")
                .bodyHtml(rendered).preformattedHtml(true).build();

        String sent = htmlPart(mime(gmailWithRealMimeBuilder(), req));

        assertEquals(rendered, sent);
        assertTrue(sent.contains("@media (max-width: 600px)") && sent.contains("<!--[if mso]>"));
        assertEquals(1, sent.split("<html", -1).length - 1, "not wrapped in a second document");
    }

    @Test
    void anEditorEmailIsStillSanitizedAndWrapped() throws Exception {
        SendEmailRequest req = SendEmailRequest.builder().to("a@example.com").subject("s").body("plain")
                .bodyHtml("<p>Hi</p><script>x()</script><style>p{}</style>").build();

        String sent = htmlPart(mime(gmailWithRealMimeBuilder(), req));

        assertTrue(sent.contains("<p>Hi</p>"));
        assertFalse(sent.contains("<script"));
        assertTrue(sent.contains("font-family:Arial"), "the standard template wraps it");
    }

    // ─── Test send ─────────────────────────────────────────────────────────────

    private CampaignRepository campaigns;
    private RbacService rbac;
    private GoogleTokenService tokens;
    private GmailService gmail;
    private CampaignEmailTestService tests;
    private Campaign campaign;

    @BeforeEach
    void setUpTestSend() {
        campaigns = mock(CampaignRepository.class);
        rbac = mock(RbacService.class);
        tokens = mock(GoogleTokenService.class);
        gmail = mock(GmailService.class);
        CampaignProperties props = new CampaignProperties();
        props.setPublicBaseUrl("https://api.example.com/");
        tests = new CampaignEmailTestService(campaigns, sanitizer, new HtmlSanitizerService(), renderer, rbac, tokens, gmail, props,
                org.mockito.Mockito.mock(CampaignEmailRepository.class), org.mockito.Mockito.mock(CampaignAttachmentService.class));
        campaign = new Campaign();
        campaign.setId(UUID.randomUUID());
        campaign.setOwner(owner);
        when(campaigns.findById(campaign.getId())).thenReturn(Optional.of(campaign));
        when(tokens.hasServerConnection(owner)).thenReturn(true);
    }

    @Test
    void aTestGoesOnlyToTheSenderAndIsMarkedAsATest() {
        TestSendResult r = tests.sendTest(campaign.getId(),
                new EmailRequest("Sale", "Spring sale for {{firstName}}", null, DESIGN, CampaignEmail.ContentType.HTML), owner);

        assertEquals("owner@acme.com", r.sentTo());
        ArgumentCaptor<SendEmailRequest> sent = ArgumentCaptor.forClass(SendEmailRequest.class);
        verify(gmail).sendUnlogged(sent.capture(), eq(owner));
        SendEmailRequest req = sent.getValue();
        assertEquals("owner@acme.com", req.getTo());
        assertEquals("[Test] Spring sale for Pardhesh", req.getSubject());
        assertTrue(req.isPreformattedHtml());
        assertTrue(req.getBodyHtml().contains("Test email: sent only to you"));
        assertTrue(req.getBodyHtml().contains("@media (max-width: 600px)"), "the design itself is intact");
        assertTrue(req.getBodyHtml().contains("href=\"https://shop.example.com/sale\""), "links are not tracked in a test");
        assertFalse(req.getBodyHtml().contains("/t/o/"), "no tracking pixel in a test");
        verify(tokens).verify(owner, true);
    }

    @Test
    void aTestOfAnEditorEmailIsNotPreformatted() {
        tests.sendTest(campaign.getId(), new EmailRequest("A", "Hi", null, "<p>Hello</p>", null), owner);
        ArgumentCaptor<SendEmailRequest> sent = ArgumentCaptor.forClass(SendEmailRequest.class);
        verify(gmail).sendUnlogged(sent.capture(), any());
        assertFalse(sent.getValue().isPreformattedHtml());
    }

    @Test
    void aTestNeedsOwnershipASubjectContentAndAWorkingGoogleConnection() {
        User other = User.builder().id(UUID.randomUUID()).name("Other").email("o@acme.com").build();
        EmailRequest ok = new EmailRequest("A", "Hi", null, "<p>Hello</p>", null);
        assertThrows(ForbiddenException.class, () -> tests.sendTest(campaign.getId(), ok, other));

        assertThrows(IllegalArgumentException.class,
                () -> tests.sendTest(campaign.getId(), new EmailRequest("A", " ", null, "<p>Hello</p>", null), owner));
        assertThrows(IllegalArgumentException.class,
                () -> tests.sendTest(campaign.getId(), new EmailRequest("A", "Hi", null, " ", null), owner));
        assertThrows(IllegalArgumentException.class,
                () -> tests.sendTest(campaign.getId(),
                        new EmailRequest("A", "Hi", null, "<html><body></body></html>", CampaignEmail.ContentType.HTML), owner));

        when(tokens.hasServerConnection(owner)).thenReturn(false);
        assertThrows(IllegalArgumentException.class, () -> tests.sendTest(campaign.getId(), ok, owner));
        verify(gmail, never()).sendUnlogged(any(), any());
    }
}

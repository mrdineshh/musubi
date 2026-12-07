package com.econz.crm.campaign;

import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.util.HtmlUtils;

import java.util.Locale;

/**
 * Public unsubscribe endpoint, opened from the link in a campaign email. It sits outside CRM authentication: the
 * unguessable per-send token is the credential.
 *
 * GET only shows a confirmation page, because mail scanners and link previewers fetch links and must not unsubscribe
 * anyone. The change happens on POST: the button on that page, or the one-click request mail clients send for the
 * List-Unsubscribe-Post header.
 *
 * The token is looked up in campaign_unsubscribe_links (V85), which outlives the send: a link keeps working after its
 * campaign or campaign email has been deleted. A test email carries the placeholder token "test-preview", which gets
 * a page saying so instead of "Link not found".
 */
@RestController
@RequestMapping("/api/v1/public/campaign/unsubscribe")
@RequiredArgsConstructor
public class CampaignUnsubscribeController {

    /** The token in a test email's unsubscribe link (CampaignEmailTestService). */
    static final String TEST_PREVIEW_TOKEN = "test-preview";

    private final CampaignUnsubscribeLinkRepository links;
    private final CampaignSendRepository sends;
    private final EmailSuppressionRepository suppressions;
    private final CampaignOptOutRecorder optOuts;

    @GetMapping(value = "/{token}", produces = MediaType.TEXT_HTML_VALUE)
    @Transactional(readOnly = true)
    public ResponseEntity<String> confirm(@PathVariable String token) {
        if (TEST_PREVIEW_TOKEN.equals(token)) return testPreview();
        return links.findById(token)
                .map(l -> page(HttpStatus.OK, "Unsubscribe",
                        "<p>Stop receiving campaign emails at <strong>" + HtmlUtils.htmlEscape(mask(l.getToAddress())) + "</strong>?</p>"
                                + "<form method=\"post\"><button type=\"submit\">Unsubscribe</button></form>"))
                .orElseGet(CampaignUnsubscribeController::notFound);
    }

    @PostMapping(value = "/{token}", produces = MediaType.TEXT_HTML_VALUE)
    @Transactional
    public ResponseEntity<String> unsubscribe(@PathVariable String token) {
        if (TEST_PREVIEW_TOKEN.equals(token)) return testPreview();
        return links.findById(token).map(l -> {
            String address = l.getToAddress();
            if (!suppressions.existsById(address)) {
                suppressions.save(new EmailSuppression(address, EmailSuppression.Reason.UNSUBSCRIBED, l.getCampaignId()));
                optOuts.unsubscribed(address, l.getCampaignId(), l.getCampaignName());
            }
            sends.skipQueuedFor(address);
            return page(HttpStatus.OK, "You are unsubscribed",
                    "<p><strong>" + HtmlUtils.htmlEscape(mask(address)) + "</strong> will not receive any more campaign emails.</p>");
        }).orElseGet(CampaignUnsubscribeController::notFound);
    }

    private static ResponseEntity<String> testPreview() {
        return page(HttpStatus.OK, "This is a test email",
                "<p>This link is in a test email, so nothing was changed. In the real campaign email, this link lets the "
                        + "recipient unsubscribe from campaign emails.</p>");
    }

    private static ResponseEntity<String> notFound() {
        return page(HttpStatus.NOT_FOUND, "Link not found", "<p>This unsubscribe link is not valid.</p>");
    }

    /** j***@example.com: enough to recognise the address without exposing it to whoever holds the link. */
    static String mask(String address) {
        int at = address.indexOf('@');
        if (at <= 0) return "your address";
        return address.substring(0, 1).toLowerCase(Locale.ROOT) + "***" + address.substring(at);
    }

    private static ResponseEntity<String> page(HttpStatus status, String title, String bodyHtml) {
        String html = "<!DOCTYPE html><html><head><meta charset=\"UTF-8\">"
                + "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">"
                + "<meta name=\"robots\" content=\"noindex\"><title>" + title + "</title>"
                + "<style>body{font-family:Arial,Helvetica,sans-serif;max-width:420px;margin:15vh auto;padding:0 16px;color:#111827}"
                + "button{background:#1e593a;color:#fff;border:0;border-radius:4px;padding:10px 18px;font-size:14px;cursor:pointer}</style>"
                + "</head><body><h2>" + title + "</h2>" + bodyHtml + "</body></html>";
        return ResponseEntity.status(status).contentType(MediaType.TEXT_HTML).body(html);
    }
}

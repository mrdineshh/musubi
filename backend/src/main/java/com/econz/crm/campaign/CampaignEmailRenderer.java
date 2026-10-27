package com.econz.crm.campaign;

import com.econz.crm.contact.Contact;
import com.econz.crm.user.User;
import org.jsoup.Jsoup;
import org.jsoup.nodes.Document;
import org.jsoup.nodes.Element;
import org.jsoup.nodes.Document;

import org.springframework.stereotype.Component;
import org.springframework.web.util.HtmlUtils;

import java.util.Locale;
import java.util.Map;
import java.util.function.UnaryOperator;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Turns a campaign email into what one recipient receives: merge fields filled in, links routed through click
 * tracking, an unsubscribe footer and an open-tracking pixel added.
 *
 * Merge fields: {{firstName}} (falls back to "there"), {{lastName}}, {{fullName}}, {{companyName}}, {{senderName}},
 * and {{unsubscribeUrl}} for a design that places its own unsubscribe link.
 * Unknown fields are removed rather than shown as raw braces.
 */
@Component
public class CampaignEmailRenderer {

    private static final Pattern FIELD = Pattern.compile("\\{\\{\\s*([A-Za-z]+)\\s*}}");
    /** A design that places the unsubscribe link itself (e.g. in its footer) uses this tag; no extra footer is added. */
    private static final Pattern UNSUBSCRIBE_TAG = Pattern.compile("\\{\\{\\s*unsubscribe(url)?\\s*}}", Pattern.CASE_INSENSITIVE);

    public record Rendered(String subject, String text, String html) {}

    /** Where a rendered email points back at the CRM; the click tracker maps an outside URL to its tracking URL. */
    public record Tracking(String unsubscribeUrl, String openPixelUrl, UnaryOperator<String> clickTracker) {}

    /** Whom an email is written to: what the merge fields fill in. */
    public record Recipient(String firstName, String lastName, String companyName) {
        public static Recipient of(Contact contact) {
            if (contact == null) return new Recipient(null, null, null);
            return new Recipient(contact.getFirstName(), contact.getLastName(),
                    contact.getCompany() == null ? null : contact.getCompany().getCompanyName());
        }
    }

    public Rendered render(CampaignEmail email, Contact contact, User sender, Tracking tracking, String plainBody) {
        return render(email, Recipient.of(contact), sender, tracking, plainBody);
    }

    public Rendered render(CampaignEmail email, Recipient recipient, User sender, Tracking tracking, String plainBody) {
        Map<String, String> values = values(recipient, sender, tracking.unsubscribeUrl());
        String subject = fill(email.getSubject(), values, false);
        String text = fill(plainBody, values, false);
        boolean design = email.getContentType() == CampaignEmail.ContentType.HTML;

        String footerHtml = "<p style=\"margin-top:24px;font-size:12px;color:#6b7280;\">"
                + "If you no longer want to receive these emails, "
                + "<a href=\"" + HtmlUtils.htmlEscape(tracking.unsubscribeUrl()) + "\">unsubscribe</a>.</p>";
        String pixel = tracking.openPixelUrl() == null ? ""
                : "<img src=\"" + HtmlUtils.htmlEscape(tracking.openPixelUrl()) + "\" width=\"1\" height=\"1\" alt=\"\">";
        String footerText = "\n\n--\nIf you no longer want to receive these emails, unsubscribe: " + tracking.unsubscribeUrl();

        String filled = fill(email.getBodyHtml(), values, true);
        if (design) {
            // A complete design: keep its head, styles and comments; add tracking and the footer inside <body>.
            Document doc = Jsoup.parse(MarketingHtmlSanitizer.stripCodeFence(filled));
            doc.outputSettings().prettyPrint(false);
            MarketingHtmlSanitizer.tidy(doc);
            EmailCssInliner.inline(doc);
            trackLinks(doc, tracking.clickTracker(), tracking.unsubscribeUrl());
            if (!UNSUBSCRIBE_TAG.matcher(email.getBodyHtml()).find()) doc.body().append(footerHtml);
            if (!pixel.isEmpty()) doc.body().append(pixel);
            return new Rendered(subject, text + footerText, doc.outerHtml());
        }
        return new Rendered(subject, text + footerText,
                trackLinks(filled, tracking.clickTracker()) + footerHtml + pixel);
    }

    /** Points every http(s) link at its tracking URL; mailto:, tel: and anchors are left alone. */
    static String trackLinks(String html, UnaryOperator<String> tracker) {
        if (tracker == null || html == null || html.isBlank()) return html == null ? "" : html;
        Document doc = Jsoup.parseBodyFragment(html);
        doc.outputSettings().prettyPrint(false);
        trackLinks(doc, tracker, null);
        return doc.body().html();
    }

    /** Rewrites links of a parsed document; {@code skip} (the unsubscribe URL) is never tracked. */
    private static void trackLinks(Document doc, UnaryOperator<String> tracker, String skip) {
        if (tracker == null) return;
        for (Element a : doc.select("a[href]")) {
            String href = a.attr("href").trim();
            String lower = href.toLowerCase(Locale.ROOT);
            if ((lower.startsWith("http://") || lower.startsWith("https://")) && !href.equals(skip)) {
                a.attr("href", tracker.apply(href));
            }
        }
    }

    private static Map<String, String> values(Recipient recipient, User sender, String unsubscribeUrl) {
        String first = clean(recipient == null ? null : recipient.firstName());
        String last = clean(recipient == null ? null : recipient.lastName());
        String company = clean(recipient == null ? null : recipient.companyName());
        return Map.of(
                "firstname", first.isEmpty() ? "there" : first,
                "lastname", last,
                "fullname", (first + " " + last).trim(),
                "companyname", company,
                "sendername", sender == null ? "" : clean(sender.getDisplayName()),
                "unsubscribeurl", unsubscribeUrl == null ? "" : unsubscribeUrl,
                "unsubscribe", unsubscribeUrl == null ? "" : unsubscribeUrl);
    }

    private static String fill(String template, Map<String, String> values, boolean html) {
        if (template == null) return "";
        Matcher m = FIELD.matcher(template);
        StringBuilder out = new StringBuilder();
        while (m.find()) {
            String v = values.getOrDefault(m.group(1).toLowerCase(), "");
            m.appendReplacement(out, Matcher.quoteReplacement(html ? HtmlUtils.htmlEscape(v) : v));
        }
        m.appendTail(out);
        return out.toString();
    }

    private static String clean(String s) {
        return s == null ? "" : s.trim();
    }
}

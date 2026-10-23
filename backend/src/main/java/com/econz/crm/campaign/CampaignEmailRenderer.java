package com.econz.crm.campaign;

import com.econz.crm.contact.Contact;
import com.econz.crm.user.User;
import org.jsoup.Jsoup;
import org.jsoup.nodes.Document;
import org.jsoup.nodes.Element;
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
 * Merge fields: {{firstName}} (falls back to "there"), {{lastName}}, {{fullName}}, {{companyName}}, {{senderName}}.
 * Unknown fields are removed rather than shown as raw braces.
 */
@Component
public class CampaignEmailRenderer {

    private static final Pattern FIELD = Pattern.compile("\\{\\{\\s*([A-Za-z]+)\\s*}}");

    public record Rendered(String subject, String text, String html) {}

    /** Where a rendered email points back at the CRM; the click tracker maps an outside URL to its tracking URL. */
    public record Tracking(String unsubscribeUrl, String openPixelUrl, UnaryOperator<String> clickTracker) {}

    public Rendered render(CampaignEmail email, Contact contact, User sender, Tracking tracking, String plainBody) {
        Map<String, String> values = values(contact, sender);
        String subject = fill(email.getSubject(), values, false);
        String html = trackLinks(fill(email.getBodyHtml(), values, true), tracking.clickTracker());
        String text = fill(plainBody, values, false);

        String footerHtml = "<p style=\"margin-top:24px;font-size:12px;color:#6b7280;\">"
                + "If you no longer want to receive these emails, "
                + "<a href=\"" + HtmlUtils.htmlEscape(tracking.unsubscribeUrl()) + "\">unsubscribe</a>.</p>";
        String pixel = tracking.openPixelUrl() == null ? ""
                : "<img src=\"" + HtmlUtils.htmlEscape(tracking.openPixelUrl()) + "\" width=\"1\" height=\"1\" alt=\"\">";
        String footerText = "\n\n--\nIf you no longer want to receive these emails, unsubscribe: " + tracking.unsubscribeUrl();
        return new Rendered(subject, text + footerText, html + footerHtml + pixel);
    }

    /** Points every http(s) link at its tracking URL; mailto:, tel: and anchors are left alone. */
    static String trackLinks(String html, UnaryOperator<String> tracker) {
        if (tracker == null || html == null || html.isBlank()) return html == null ? "" : html;
        Document doc = Jsoup.parseBodyFragment(html);
        doc.outputSettings().prettyPrint(false);
        for (Element a : doc.select("a[href]")) {
            String href = a.attr("href").trim();
            String lower = href.toLowerCase(Locale.ROOT);
            if (lower.startsWith("http://") || lower.startsWith("https://")) {
                a.attr("href", tracker.apply(href));
            }
        }
        return doc.body().html();
    }

    private static Map<String, String> values(Contact contact, User sender) {
        String first = clean(contact == null ? null : contact.getFirstName());
        String last = clean(contact == null ? null : contact.getLastName());
        String company = contact == null || contact.getCompany() == null ? "" : clean(contact.getCompany().getCompanyName());
        return Map.of(
                "firstname", first.isEmpty() ? "there" : first,
                "lastname", last,
                "fullname", (first + " " + last).trim(),
                "companyname", company,
                "sendername", sender == null ? "" : clean(sender.getDisplayName()));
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

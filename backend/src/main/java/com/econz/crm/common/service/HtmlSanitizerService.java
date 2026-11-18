package com.econz.crm.common.service;

import lombok.extern.slf4j.Slf4j;
import org.jsoup.Jsoup;
import org.jsoup.nodes.Document;
import org.jsoup.nodes.Element;
import org.jsoup.safety.Safelist;
import org.springframework.stereotype.Service;

import java.util.regex.Pattern;

/**
 * Service for safe HTML sanitization and conversion.
 *
 * Sanitizes received email HTML and user-created signatures to prevent XSS,
 * malicious scripts, dangerous URLs, and harmful iframe/object injections,
 * while preserving rich email formatting, inline styles, tables, images (including cid: and data:),
 * fonts, colors, and layouts.
 */
@Slf4j
@Service
public class HtmlSanitizerService {

    private static final Safelist EMAIL_SAFELIST;
    /** position: fixed / sticky declarations (with an optional !important). */
    private static final Pattern PINNED_POSITION =
            Pattern.compile("(?i)position\\s*:\\s*(fixed|sticky)\\s*(!\\s*important)?\\s*;?");

    private static final Pattern DANGEROUS_CSS_PATTERN =
            Pattern.compile("(?i)(javascript|expression|behavior|vbscript|include-source|url\\s*\\(\\s*['\"]?\\s*javascript)", Pattern.CASE_INSENSITIVE);

    static {
        EMAIL_SAFELIST = Safelist.relaxed()
                // Additional allowed tags for email formatting
                .addTags("hr", "s", "strike", "font", "center", "sub", "sup", "tbody", "thead", "tfoot", "pre", "code")

                // Allow styling and alignment attributes across all tags
                .addAttributes(":all", "style", "class", "dir", "align", "title", "id")

                // Table formatting attributes
                .addAttributes("table", "border", "cellpadding", "cellspacing", "width", "height", "bgcolor", "valign")
                .addAttributes("tr", "bgcolor", "valign", "align")
                .addAttributes("td", "bgcolor", "valign", "align", "width", "height", "colspan", "rowspan")
                .addAttributes("th", "bgcolor", "valign", "align", "width", "height", "colspan", "rowspan")

                // Font formatting attributes
                .addAttributes("font", "color", "face", "size")

                // Image attributes
                .addAttributes("img", "src", "alt", "title", "width", "height", "border", "align", "loading")

                // Link attributes
                .addAttributes("a", "href", "title", "target", "rel", "download")

                // Protocols
                .addProtocols("a", "href", "http", "https", "mailto", "tel")
                .addProtocols("img", "src", "http", "https", "data", "cid");
    }

    /**
     * Sanitizes raw untrusted HTML for safe visual rendering in CRM.
     *
     * @param html raw HTML string
     * @return sanitized, safe HTML string
     */
    public String sanitize(String html) {
        if (html == null || html.isBlank()) {
            return "";
        }

        try {
            // Parse & clean with JSoup safelist
            Document.OutputSettings outputSettings = new Document.OutputSettings()
                    .prettyPrint(false)
                    .outline(false);

            String cleaned = Jsoup.clean(html, "", EMAIL_SAFELIST, outputSettings);

            // Post-process with JSoup to ensure target="_blank" and rel="noopener noreferrer" on all links
            Document doc = Jsoup.parseBodyFragment(cleaned);
            doc.outputSettings(outputSettings);

            for (Element a : doc.select("a[href]")) {
                a.attr("target", "_blank");
                a.attr("rel", "noopener noreferrer");
            }

            // Remove any dangerous inline style expressions
            for (Element el : doc.select("[style]")) {
                String style = el.attr("style");
                if (style != null && DANGEROUS_CSS_PATTERN.matcher(style).find()) {
                    el.removeAttr("style");
                    continue;
                }
                // An email is shown inside the CRM page: content pinned to the screen could cover the app (a fake
                // "sign in again" box). Gmail drops these too.
                if (style != null && PINNED_POSITION.matcher(style).find()) {
                    el.attr("style", PINNED_POSITION.matcher(style).replaceAll(""));
                }
            }

            // Normalize .crm-signature styling so email clients (Gmail, Outlook) render it compactly
            for (Element sig : doc.select(".crm-signature")) {
                String style = sig.attr("style");
                if (!style.contains("margin-top")) {
                    sig.attr("style", (style.isEmpty() ? "" : style + ";") + "margin-top:14px;margin-bottom:0;padding:0;line-height:1.4;");
                }
            }
            // Normalize paragraphs and headings inside signature or table cells to avoid huge spacing gaps
            for (Element p : doc.select(".crm-signature p, .crm-signature table td p, .crm-signature div p")) {
                String style = p.attr("style");
                if (!style.contains("margin")) {
                    p.attr("style", (style.isEmpty() ? "" : style + ";") + "margin:0 0 2px 0;padding:0;line-height:1.35;");
                }
            }
            for (Element tbl : doc.select(".crm-signature table")) {
                String style = tbl.attr("style");
                if (!style.contains("border-collapse")) {
                    tbl.attr("style", (style.isEmpty() ? "" : style + ";") + "border-collapse:collapse;margin:0;padding:0;");
                }
            }
            for (Element td : doc.select(".crm-signature td")) {
                String style = td.attr("style");
                if (!style.contains("line-height")) {
                    td.attr("style", (style.isEmpty() ? "" : style + ";") + "vertical-align:top;padding:1px 4px 1px 0;line-height:1.4;");
                }
            }

            return doc.body().html();
        } catch (Exception e) {
            log.warn("[HtmlSanitizerService] Sanitization failed, returning escaped text: {}", e.getMessage());
            return html
                    .replace("&", "&amp;")
                    .replace("<", "&lt;")
                    .replace(">", "&gt;")
                    .replace("\"", "&quot;")
                    .replace("\n", "<br/>");
        }
    }

    /**
     * Converts HTML to clean plain text for fallback, search indexing, and snippets.
     *
     * @param html HTML string
     * @return clean plain text
     */
    public String convertToPlainText(String html) {
        if (html == null || html.isBlank()) {
            return "";
        }
        try {
            Document doc = Jsoup.parse(html);
            // The body only: a full HTML email also has a <title> in its head, which is not part of the message.
            return doc.body() != null ? doc.body().text() : doc.text();
        } catch (Exception e) {
            return html.replaceAll("<[^>]+>", " ").replaceAll("\\s+", " ").trim();
        }
    }
}

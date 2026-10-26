package com.econz.crm.campaign;

import org.jsoup.Jsoup;
import org.jsoup.nodes.Attribute;
import org.jsoup.nodes.Document;
import org.jsoup.nodes.Element;
import org.jsoup.nodes.TextNode;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Cleans a complete HTML email that someone pasted from a design tool.
 *
 * Unlike {@link com.econz.crm.common.service.HtmlSanitizerService} (which reduces HTML to a plain body fragment for
 * showing inside the CRM), this keeps what an email design depends on: the document structure, {@code <style>} blocks
 * and media queries, conditional comments for Outlook, table layouts, inline styles, images and links.
 *
 * It removes only what could run or phone home: scripts, frames, plug-ins, forms, base/refresh tags, event-handler
 * attributes, javascript: and non-image data: URLs and CSS tricks such as expression() and behavior. Mail apps strip
 * most of these anyway; removing them keeps the stored copy safe wherever it is shown.
 */
@Component
public class MarketingHtmlSanitizer {

    private static final String REMOVE = "script, iframe, frame, frameset, object, embed, applet, form, input, button, "
            + "select, textarea, base, meta[http-equiv], link[rel~=(?i)(import|preload|prefetch|prerender|modulepreload)]";

    private static final Set<String> URL_ATTRS = Set.of("href", "src", "background", "action", "formaction", "poster",
            "data", "xlink:href", "srcset", "cite", "longdesc");

    private static final Pattern SAFE_DATA_IMAGE = Pattern.compile("^data:image/(png|jpe?g|gif|webp|bmp);", Pattern.CASE_INSENSITIVE);
    private static final Pattern BAD_CSS = Pattern.compile(
            "(?i)expression\\s*\\(|javascript\\s*:|vbscript\\s*:|behaviou?r\\s*:|-moz-binding\\s*:|@import\\s+url\\s*\\(\\s*['\"]?\\s*javascript");

    /** @return the cleaned complete document, as HTML */
    public String clean(String html) {
        if (html == null || html.isBlank()) return "";
        Document doc = Jsoup.parse(stripCodeFence(html));
        doc.outputSettings().prettyPrint(false);
        tidy(doc);

        doc.select(REMOVE).remove();

        for (Element el : doc.getAllElements()) {
            List<Attribute> attrs = el.attributes().asList();
            for (Attribute a : List.copyOf(attrs)) {
                String name = a.getKey().toLowerCase(Locale.ROOT);
                if (name.startsWith("on")) {
                    el.removeAttr(a.getKey());
                } else if (URL_ATTRS.contains(name) && !isSafeUrl(name, a.getValue())) {
                    el.removeAttr(a.getKey());
                } else if (name.equals("style") && BAD_CSS.matcher(a.getValue()).find()) {
                    el.removeAttr(a.getKey());
                }
            }
        }
        for (Element style : doc.select("style")) {
            String css = style.data();
            if (BAD_CSS.matcher(css).find()) style.text(BAD_CSS.matcher(css).replaceAll(""));
        }
        return doc.outerHtml();
    }

    /** True when the design has something to show: text or an image. */
    public boolean hasVisibleContent(String html) {
        if (html == null || html.isBlank()) return false;
        Document doc = Jsoup.parse(stripCodeFence(html));
        tidy(doc);
        return !doc.body().text().isBlank() || !doc.select("img").isEmpty();
    }

    private static final Pattern FENCE_START = Pattern.compile("^\\s*```[a-zA-Z]*[ \\t]*\\r?\\n?");
    private static final Pattern FENCE_END = Pattern.compile("\\r?\\n?[ \\t]*```\\s*$");

    /**
     * HTML copied from a chat assistant usually comes wrapped in a markdown code fence. The fence is text, so left in
     * place it would open the body before the design's own head and show up in the email.
     */
    public static String stripCodeFence(String html) {
        return FENCE_END.matcher(FENCE_START.matcher(html).replaceFirst("")).replaceFirst("");
    }

    /**
     * Puts a parsed design in the shape mail apps expect. Gmail only honours {@code <style>} in {@code <head>}, so
     * stylesheets that ended up in the body are moved there, and stray fence lines left in already-saved designs go.
     */
    static void tidy(Document doc) {
        for (TextNode t : List.copyOf(doc.body().textNodes())) {
            String s = t.text().trim();
            if (s.matches("```[a-zA-Z]*")) t.remove();
        }
        for (Element style : doc.body().select("style")) {
            doc.head().appendChild(style);
        }
    }

    private static boolean isSafeUrl(String attr, String value) {
        // Browsers ignore whitespace and control characters inside the scheme: "java\tscript:" still runs.
        String v = value.replaceAll("[\\s\\u0000-\\u001f]", "").toLowerCase(Locale.ROOT);
        if (v.startsWith("javascript:") || v.startsWith("vbscript:")) return false;
        if (v.startsWith("data:")) {
            boolean image = attr.equals("src") || attr.equals("background") || attr.equals("srcset") || attr.equals("poster");
            return image && SAFE_DATA_IMAGE.matcher(v).find();
        }
        return true;
    }
}

package com.econz.crm.campaign;

import org.jsoup.nodes.Document;
import org.jsoup.nodes.Element;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Copies the rules of a design's {@code <style>} blocks onto the elements they match, as inline styles.
 *
 * A browser applies a design's stylesheet wherever it is, but mail apps are stricter: Gmail ignores a stylesheet that is
 * not in {@code <head>} or is too large, and some apps ignore it altogether. Inline styles are honoured everywhere, so
 * the email looks as it did in the preview. The stylesheet itself is kept for what cannot be inlined (media queries,
 * hover rules). CSS variables ({@code var(--x)}) are resolved too, since most mail apps do not support them.
 */
final class EmailCssInliner {

    private static final Pattern COMMENT = Pattern.compile("/\\*.*?\\*/", Pattern.DOTALL);
    private static final Pattern VAR = Pattern.compile("var\\(\\s*(--[\\w-]+)\\s*(?:,\\s*([^()]*(?:\\([^()]*\\)[^()]*)*))?\\)");
    /** Selectors a mail app cannot match on an element: states and generated content. */
    private static final Pattern UNMATCHABLE = Pattern.compile(":(hover|focus|active|visited|link|before|after|root|first-line|first-letter|target|focus-within|checked|disabled)\\b|::");

    private EmailCssInliner() {}

    private record Rule(String selector, int specificity, int order, Map<String, String> declarations) {}

    static void inline(Document doc) {
        List<Rule> rules = new ArrayList<>();
        Map<String, String> variables = new LinkedHashMap<>();
        int order = 0;
        for (Element style : doc.select("style")) {
            String media = style.attr("media").trim().toLowerCase(Locale.ROOT);
            if (!media.isEmpty() && !media.equals("all") && !media.equals("screen")) continue;
            order = parse(COMMENT.matcher(style.data()).replaceAll(""), rules, variables, order);
        }
        if (rules.isEmpty()) return;

        rules.sort(Comparator.comparingInt(Rule::specificity).thenComparingInt(Rule::order));
        Map<Element, Map<String, String>> byElement = new java.util.IdentityHashMap<>();
        for (Rule r : rules) {
            List<Element> matched;
            try {
                matched = doc.select(r.selector());
            } catch (RuntimeException e) {
                continue; // a selector this parser does not understand: leave it to the stylesheet
            }
            for (Element el : matched) {
                Map<String, String> into = byElement.computeIfAbsent(el, k -> new LinkedHashMap<>());
                r.declarations().forEach((k, v) -> { into.remove(k); into.put(k, resolve(v, variables)); });
            }
        }
        for (Map.Entry<Element, Map<String, String>> e : byElement.entrySet()) {
            Element el = e.getKey();
            if (el.normalName().equals("html") || el.normalName().equals("head")) continue;
            Map<String, String> merged = e.getValue();
            // What the element already says for itself wins over the stylesheet.
            split(el.attr("style")).forEach((k, v) -> { merged.remove(k); merged.put(k, v); });
            StringBuilder css = new StringBuilder();
            merged.forEach((k, v) -> css.append(k).append(':').append(v).append(';'));
            el.attr("style", css.toString());
        }
    }

    private static int parse(String css, List<Rule> rules, Map<String, String> variables, int order) {
        int i = 0;
        int n = css.length();
        while (i < n) {
            int open = css.indexOf('{', i);
            if (open < 0) break;
            String prelude = css.substring(i, open).trim();
            int close = matching(css, open);
            if (prelude.startsWith("@")) {
                i = close + 1; // @media, @font-face, @keyframes...: left to the stylesheet
                continue;
            }
            Map<String, String> decls = split(css.substring(open + 1, Math.min(close, n)));
            for (String sel : prelude.split(",")) {
                String s = sel.trim();
                if (s.isEmpty()) continue;
                if (s.equals(":root") || s.equals("html") || s.equals("body")) {
                    decls.forEach((k, v) -> { if (k.startsWith("--")) variables.put(k, v); });
                }
                if (UNMATCHABLE.matcher(s).find()) continue;
                Map<String, String> own = new LinkedHashMap<>();
                decls.forEach((k, v) -> { if (!k.startsWith("--")) own.put(k, v); });
                if (!own.isEmpty()) rules.add(new Rule(s, specificity(s), order++, own));
            }
            i = close + 1;
        }
        return order;
    }

    private static int matching(String css, int open) {
        int depth = 0;
        for (int i = open; i < css.length(); i++) {
            char c = css.charAt(i);
            if (c == '{') depth++;
            else if (c == '}' && --depth == 0) return i;
        }
        return css.length();
    }

    private static String resolve(String value, Map<String, String> variables) {
        String v = value;
        for (int pass = 0; pass < 4 && v.contains("var("); pass++) {
            Matcher m = VAR.matcher(v);
            StringBuilder out = new StringBuilder();
            while (m.find()) {
                String replacement = variables.getOrDefault(m.group(1), m.group(2) == null ? "" : m.group(2).trim());
                m.appendReplacement(out, Matcher.quoteReplacement(replacement));
            }
            m.appendTail(out);
            v = out.toString();
        }
        return v;
    }

    /** Ids, then classes/attributes/pseudo-classes, then tags: weighted the way CSS orders them. */
    static int specificity(String selector) {
        String s = selector.replaceAll("\\[[^]]*]", " [a] ");
        int ids = count(s, "#[\\w-]+");
        int classes = count(s, "\\.[\\w-]+") + count(s, "\\[a]") + count(s, ":[\\w-]+");
        String tags = s.replaceAll("#[\\w-]+|\\.[\\w-]+|\\[a]|:[\\w-]+(\\([^)]*\\))?|[>+~*]", " ");
        int elements = count(tags, "[a-zA-Z][\\w-]*");
        return ids * 10_000 + classes * 100 + elements;
    }

    private static int count(String s, String regex) {
        Matcher m = Pattern.compile(regex).matcher(s);
        int c = 0;
        while (m.find()) c++;
        return c;
    }

    /** Declarations of a rule body or style attribute, in order; separators inside quotes and brackets do not split. */
    static Map<String, String> split(String block) {
        Map<String, String> out = new LinkedHashMap<>();
        if (block == null) return out;
        StringBuilder cur = new StringBuilder();
        int paren = 0;
        char quote = 0;
        for (int i = 0; i <= block.length(); i++) {
            char c = i < block.length() ? block.charAt(i) : ';';
            if (quote != 0) {
                cur.append(c);
                if (c == quote) quote = 0;
            } else if (c == '"' || c == '\'') {
                quote = c;
                cur.append(c);
            } else if (c == '(') {
                paren++;
                cur.append(c);
            } else if (c == ')') {
                paren = Math.max(0, paren - 1);
                cur.append(c);
            } else if (c == ';' && paren == 0) {
                String d = cur.toString();
                cur.setLength(0);
                int colon = d.indexOf(':');
                if (colon > 0) {
                    String k = d.substring(0, colon).trim().toLowerCase(Locale.ROOT);
                    String v = d.substring(colon + 1).trim();
                    if (!k.isEmpty() && !v.isEmpty()) out.put(k, v);
                }
            } else {
                cur.append(c);
            }
        }
        return out;
    }
}

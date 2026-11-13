package com.econz.crm.contract.agreement;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * The agreement template language, kept small enough for RevOps to edit in a text box.
 *
 * <pre>
 *   {{customer.name}}                   a value from the contract (see {@link AgreementData})
 *   {{#if customer.indian}}..{{else}}..{{/if}}   text shown when the value is not empty (else part optional, no nesting)
 *   # TITLE                             the document title, centred
 *   >> text                             a centred italic subtitle
 *   ## 1. HEADING                       a section heading
 *   ### Heading                         a smaller heading (Schedule A4..., Client's Obligations)
 *   1.1 text  /  2. text                a numbered clause, the number hanging in the margin
 *   (a) text                            an indented sub-clause
 *   | a | b |                           a table row (the first row of a table is its header)
 *   **bold**  *italic*  https://...      inline styles; links are underlined
 *   {{block:name}}                      a part drawn by the CRM (title-box, signatures, schedule-A1/A2/A3, product-annexures)
 *   {{pagebreak}}                       a new page
 * </pre>
 * Every other non-empty line is a paragraph.
 */
public final class AgreementText {

    private AgreementText() {}

    public enum Kind { TITLE, SUBTITLE, HEADING, SUBHEADING, CLAUSE, SUBCLAUSE, PARAGRAPH, TABLE, BLOCK, PAGEBREAK }

    /** A piece of a line: plain, bold, italic or a link. */
    public record Run(String text, boolean bold, boolean italic, boolean link) {}

    /** One element of the document. CLAUSE carries its number; TABLE its rows of cells; BLOCK the block's name. */
    public record Block(Kind kind, String number, List<Run> runs, List<List<String>> rows, String name) {
        public String plain() {
            StringBuilder b = new StringBuilder();
            if (runs != null) for (Run r : runs) b.append(r.text());
            return b.toString();
        }
    }

    private static final Pattern IF = Pattern.compile("\\{\\{#if\\s+([\\w.]+)\\s*}}(.*?)(?:\\{\\{else}}(.*?))?\\{\\{/if}}", Pattern.DOTALL);
    private static final Pattern VALUE = Pattern.compile("\\{\\{\\s*([\\w.]+)\\s*}}");
    private static final Pattern CLAUSE = Pattern.compile("^(\\d+(?:\\.\\d+)*\\.?)\\s+(.*)$");
    private static final Pattern SUB = Pattern.compile("^(\\([a-z]{1,4}\\))\\s+(.*)$");
    private static final Pattern BLOCK = Pattern.compile("^\\{\\{block:([\\w-]+)}}$");
    private static final Pattern INLINE = Pattern.compile("\\*\\*(.+?)\\*\\*|\\*(.+?)\\*|(https?://\\S+)");

    /** Fills in the values and resolves the if-blocks. Unknown values become empty; block markers stay for the renderer. */
    public static String fill(String template, Map<String, String> values) {
        if (template == null) return "";
        String s = template.replace("\r\n", "\n");
        Matcher m = IF.matcher(s);
        StringBuilder out = new StringBuilder();
        while (m.find()) {
            String v = values.get(m.group(1));
            String chosen = v != null && !v.isBlank() ? m.group(2) : (m.group(3) == null ? "" : m.group(3));
            m.appendReplacement(out, Matcher.quoteReplacement(chosen));
        }
        m.appendTail(out);
        Matcher v = VALUE.matcher(out.toString());
        StringBuilder done = new StringBuilder();
        while (v.find()) {
            String key = v.group(1);
            String replacement = key.equals("pagebreak") ? "{{pagebreak}}" : values.getOrDefault(key, "");
            v.appendReplacement(done, Matcher.quoteReplacement(replacement == null ? "" : replacement));
        }
        v.appendTail(done);
        return done.toString();
    }

    /** The values a template uses that the CRM does not know, so the editor can warn about typos. */
    public static List<String> unknownValues(String template, java.util.Set<String> known) {
        List<String> out = new ArrayList<>();
        Matcher m = Pattern.compile("\\{\\{\\s*(?:#if\\s+)?([\\w.]+)\\s*}}").matcher(template == null ? "" : template);
        while (m.find()) {
            String k = m.group(1);
            if (k.equals("else") || k.equals("pagebreak") || k.startsWith("block")) continue;
            if (!known.contains(k) && !out.contains(k)) out.add(k);
        }
        Matcher b = Pattern.compile("\\{\\{block:([\\w-]+)}}").matcher(template == null ? "" : template);
        while (b.find()) {
            if (!AgreementData.BLOCKS.contains(b.group(1)) && !out.contains("block:" + b.group(1))) out.add("block:" + b.group(1));
        }
        return out;
    }

    /** Splits filled text into blocks. Block markers ({{block:x}}) and page breaks must stand on a line of their own. */
    public static List<Block> parse(String filled) {
        List<Block> out = new ArrayList<>();
        List<List<String>> table = null;
        for (String raw : filled.split("\n", -1)) {
            String line = raw.strip();
            if (line.startsWith("|") && line.endsWith("|") && line.length() > 1) {
                if (table == null) table = new ArrayList<>();
                List<String> cells = new ArrayList<>();
                for (String c : line.substring(1, line.length() - 1).split("\\|", -1)) cells.add(c.strip());
                table.add(cells);
                continue;
            }
            if (table != null) {
                out.add(new Block(Kind.TABLE, null, null, table, null));
                table = null;
            }
            if (line.isEmpty()) continue;
            Matcher bm = BLOCK.matcher(line);
            if (bm.matches()) { out.add(new Block(Kind.BLOCK, null, null, null, bm.group(1))); continue; }
            if (line.equals("{{pagebreak}}")) { out.add(new Block(Kind.PAGEBREAK, null, null, null, null)); continue; }
            if (line.startsWith("### ")) { out.add(text(Kind.SUBHEADING, null, line.substring(4))); continue; }
            if (line.startsWith("## ")) { out.add(text(Kind.HEADING, null, line.substring(3))); continue; }
            if (line.startsWith("# ")) { out.add(text(Kind.TITLE, null, line.substring(2))); continue; }
            if (line.startsWith(">> ")) { out.add(text(Kind.SUBTITLE, null, line.substring(3))); continue; }
            Matcher cm = CLAUSE.matcher(line);
            if (cm.matches()) { out.add(text(Kind.CLAUSE, cm.group(1), cm.group(2))); continue; }
            Matcher sm = SUB.matcher(line);
            if (sm.matches()) { out.add(text(Kind.SUBCLAUSE, sm.group(1), sm.group(2))); continue; }
            out.add(text(Kind.PARAGRAPH, null, line));
        }
        if (table != null) out.add(new Block(Kind.TABLE, null, null, table, null));
        return out;
    }

    private static Block text(Kind kind, String number, String line) {
        return new Block(kind, number, runs(line), null, null);
    }

    /** Bold, italic and links in a line of text. */
    public static List<Run> runs(String line) {
        List<Run> out = new ArrayList<>();
        Matcher m = INLINE.matcher(line);
        int at = 0;
        while (m.find()) {
            if (m.start() > at) out.add(new Run(line.substring(at, m.start()), false, false, false));
            if (m.group(1) != null) out.add(new Run(m.group(1), true, false, false));
            else if (m.group(2) != null) out.add(new Run(m.group(2), false, true, false));
            else out.add(new Run(m.group(3), false, false, true));
            at = m.end();
        }
        if (at < line.length()) out.add(new Run(line.substring(at), false, false, false));
        return out;
    }
}

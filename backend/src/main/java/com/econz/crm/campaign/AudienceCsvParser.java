package com.econz.crm.campaign;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Reads an uploaded audience list: a header row naming the columns (first name, last name, email) and one person per
 * row. Understands quoted values (with commas, doubled quotes and line breaks inside), a leading byte-order mark, any
 * line ending, and comma, semicolon or tab separated files (Excel saves semicolons in many regions).
 *
 * The parser only reads; whether an address is any good is {@link EmailAddressChecker}'s job.
 */
final class AudienceCsvParser {

    static final int MAX_ROWS = 5000;
    static final int MAX_CHARS = 2_000_000;
    static final int MAX_NAME_CHARS = 200;

    record Row(int number, String firstName, String lastName, String email) {}

    /** rows is empty when problems is not. */
    record Parsed(List<Row> rows, List<String> problems) {}

    private AudienceCsvParser() {}

    static Parsed parse(String text) {
        List<String> problems = new ArrayList<>();
        if (text == null || text.isBlank()) {
            problems.add("The file is empty.");
            return new Parsed(List.of(), problems);
        }
        if (text.length() > MAX_CHARS) {
            problems.add("The file is too large. Upload at most " + MAX_ROWS + " people at a time.");
            return new Parsed(List.of(), problems);
        }
        if (text.charAt(0) == '﻿') text = text.substring(1);

        char delimiter = detectDelimiter(text);
        List<List<String>> records = records(text, delimiter);
        while (!records.isEmpty() && isBlank(records.get(records.size() - 1))) records.remove(records.size() - 1);
        if (records.isEmpty()) {
            problems.add("The file is empty.");
            return new Parsed(List.of(), problems);
        }

        List<String> header = records.get(0);
        int first = -1, last = -1, email = -1;
        for (int i = 0; i < header.size(); i++) {
            switch (key(header.get(i))) {
                case "firstname", "first", "fname", "givenname" -> { if (first < 0) first = i; }
                case "lastname", "last", "lname", "surname", "familyname" -> { if (last < 0) last = i; }
                case "email", "emailaddress", "mail", "emailid", "eml" -> { if (email < 0) email = i; }
                default -> { }
            }
        }
        if (email < 0) {
            String found = header.stream().map(String::trim).filter(h -> !h.isEmpty()).limit(8)
                    .map(h -> "\"" + h + "\"").reduce((a, b) -> a + ", " + b).orElse("none");
            problems.add(header.stream().anyMatch(h -> h.contains("@"))
                    ? "The first row has an email address in it. The first row must be a header naming the columns: First name, Last name, Email."
                    : "No Email column found. The first row must name the columns: First name, Last name, Email. Found: " + found + ".");
            return new Parsed(List.of(), problems);
        }
        if (records.size() - 1 > MAX_ROWS) {
            problems.add("The file has " + (records.size() - 1) + " rows. Upload at most " + MAX_ROWS + " people at a time.");
            return new Parsed(List.of(), problems);
        }

        List<Row> rows = new ArrayList<>();
        for (int r = 1; r < records.size(); r++) {
            List<String> rec = records.get(r);
            if (isBlank(rec)) continue;
            rows.add(new Row(r + 1, name(cell(rec, first)), name(cell(rec, last)), cell(rec, email).trim()));
        }
        if (rows.isEmpty()) problems.add("The file has a header but no people under it.");
        return new Parsed(rows, problems);
    }

    /** The address column of the header, lower-cased and stripped to letters and digits ("E-mail Address" -> "emailaddress"). */
    private static String key(String header) {
        return header == null ? "" : header.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]", "");
    }

    private static String cell(List<String> rec, int index) {
        return index < 0 || index >= rec.size() || rec.get(index) == null ? "" : rec.get(index);
    }

    /** Trims, collapses inner spaces, drops control characters and caps the length. */
    static String name(String raw) {
        if (raw == null) return "";
        String s = raw.replaceAll("\\p{Cntrl}", " ").replaceAll("\\s+", " ").trim();
        return s.length() > MAX_NAME_CHARS ? s.substring(0, MAX_NAME_CHARS) : s;
    }

    private static boolean isBlank(List<String> rec) {
        return rec.stream().allMatch(c -> c == null || c.isBlank());
    }

    /** The separator that appears most often in the header line, outside quotes. */
    private static char detectDelimiter(String text) {
        int end = text.indexOf('\n');
        String line = end < 0 ? text : text.substring(0, end);
        int comma = 0, semicolon = 0, tab = 0;
        boolean quoted = false;
        for (char c : line.toCharArray()) {
            if (c == '"') quoted = !quoted;
            else if (!quoted) {
                if (c == ',') comma++;
                else if (c == ';') semicolon++;
                else if (c == '\t') tab++;
            }
        }
        if (tab > comma && tab >= semicolon) return '\t';
        return semicolon > comma ? ';' : ',';
    }

    private static List<List<String>> records(String text, char delimiter) {
        List<List<String>> out = new ArrayList<>();
        List<String> record = new ArrayList<>();
        StringBuilder field = new StringBuilder();
        boolean quoted = false;
        int n = text.length();
        for (int i = 0; i < n; i++) {
            char c = text.charAt(i);
            if (quoted) {
                if (c == '"') {
                    if (i + 1 < n && text.charAt(i + 1) == '"') { field.append('"'); i++; }
                    else quoted = false;
                } else {
                    field.append(c);
                }
            } else if (c == '"' && field.length() == 0) {
                quoted = true;
            } else if (c == delimiter) {
                record.add(field.toString());
                field.setLength(0);
            } else if (c == '\n' || c == '\r') {
                if (c == '\r' && i + 1 < n && text.charAt(i + 1) == '\n') i++;
                record.add(field.toString());
                field.setLength(0);
                out.add(record);
                record = new ArrayList<>();
            } else {
                field.append(c);
            }
        }
        if (field.length() > 0 || !record.isEmpty()) {
            record.add(field.toString());
            out.add(record);
        }
        return out;
    }
}

package com.econz.crm.communication;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * A Gmail message reduced to what the CRM needs, independent of the Gmail API objects.
 *
 * {@code gmailMessageId} / {@code gmailThreadId} are the IDs inside ONE user's mailbox (they differ for every
 * recipient of the same email); {@code rfcMessageId} is the same everywhere and is what identifies the email.
 *
 * Header-only instances (bodies null) are used to decide whether a message is relevant before fetching it in full.
 */
public record ParsedEmail(
        String gmailMessageId,
        String gmailThreadId,
        String rfcMessageId,
        String inReplyTo,
        List<String> references,
        String from,
        String to,
        String cc,
        String bcc,
        String subject,
        LocalDateTime sentAt,
        String snippet,
        String bodyText,
        String bodyHtml,
        String rawHeadersJson,
        String attachmentMetadataJson,
        List<String> labelIds,
        boolean contractMail) {

    /** The usual form: an email that is not a contract email. */
    public ParsedEmail(String gmailMessageId, String gmailThreadId, String rfcMessageId, String inReplyTo, List<String> references,
                       String from, String to, String cc, String bcc, String subject, LocalDateTime sentAt, String snippet,
                       String bodyText, String bodyHtml, String rawHeadersJson, String attachmentMetadataJson, List<String> labelIds) {
        this(gmailMessageId, gmailThreadId, rfcMessageId, inReplyTo, references, from, to, cc, bcc, subject, sentAt, snippet,
                bodyText, bodyHtml, rawHeadersJson, attachmentMetadataJson, labelIds, false);
    }

    /** Normalises an RFC Message-ID to the form {@code <id>}; null/blank stays null. */
    public static String normalizeRfc(String id) {
        if (id == null) return null;
        String t = id.trim();
        if (t.isEmpty()) return null;
        if (!t.startsWith("<")) t = "<" + t;
        if (!t.endsWith(">")) t = t + ">";
        return t;
    }

    /** Splits a {@code References} header ("<a> <b> <c>") into normalised ids, oldest first. */
    public static List<String> splitReferences(String header) {
        List<String> out = new ArrayList<>();
        if (header == null || header.isBlank()) return out;
        for (String part : header.trim().split("\\s+")) {
            String n = normalizeRfc(part);
            if (n != null && !out.contains(n)) out.add(n);
        }
        return out;
    }

    private static final Pattern EMAIL = Pattern.compile("[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}");

    /** All email addresses in an address header, lower-cased, in order of appearance. */
    public static List<String> emailsIn(String header) {
        List<String> out = new ArrayList<>();
        if (header == null || header.isBlank()) return out;
        Matcher m = EMAIL.matcher(header);
        while (m.find()) {
            String e = m.group().toLowerCase().trim();
            if (!out.contains(e)) out.add(e);
        }
        return out;
    }

    /** Sender first, then To, Cc and Bcc - distinct, lower-cased. */
    public List<String> participantEmails() {
        Set<String> all = new LinkedHashSet<>();
        all.addAll(emailsIn(from));
        all.addAll(emailsIn(to));
        all.addAll(emailsIn(cc));
        all.addAll(emailsIn(bcc));
        return new ArrayList<>(all);
    }

    public boolean hasBody() {
        return (bodyHtml != null && !bodyHtml.isBlank()) || (bodyText != null && !bodyText.isBlank());
    }

    /** Ids of earlier messages in the conversation (In-Reply-To + References). */
    public Set<String> ancestorIds() {
        Set<String> ids = new LinkedHashSet<>();
        if (references != null) ids.addAll(references);
        String r = normalizeRfc(inReplyTo);
        if (r != null) ids.add(r);
        return ids;
    }

    /**
     * Key identifying the conversation, used to serialise concurrent ingestion of the same email arriving through
     * several mailboxes at once: the first message of the conversation (References[0]) or the message itself.
     */
    public String conversationKey() {
        if (references != null && !references.isEmpty()) return references.get(0);
        if (rfcMessageId != null) return rfcMessageId;
        return "gmail:" + gmailMessageId;
    }
}

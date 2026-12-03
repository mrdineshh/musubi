package com.econz.crm.issues;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.UUID;

/**
 * One occurrence of a problem. Text must already be free of private data (see {@link IssueSanitizer}).
 *
 * @param groupKey     what, beside source, kind, title and place, tells two problems apart (for example the failing method)
 * @param baseSeverity 0 low, 1 medium, 2 high; raised later by the number of hits and people affected
 * @param userId       who ran into it, or null for background work
 */
public record IssueEvent(Source source, Kind kind, String title, String location, String detail, String groupKey,
                         int baseSeverity, UUID userId) {

    public enum Source { SERVER, JOB, GOOGLE, AI, WEB }

    public enum Kind { ERROR, WARNING, SERVER_ERROR, SLOW_REQUEST, JOB_FAILED, CRASH, REQUEST_FAILED, OUTDATED_PAGE, REQUEST_LOOP }

    /** The same problem always gives the same fingerprint, so repeats are counted on one issue. */
    public String fingerprint() {
        String key = source + "|" + kind + "|" + title + "|" + location + "|" + groupKey;
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(key.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}

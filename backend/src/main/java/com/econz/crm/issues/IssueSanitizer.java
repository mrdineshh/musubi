package com.econz.crm.issues;

import java.util.regex.Pattern;

/**
 * Keeps private data out of the issues. Text that could hold anything (a log argument, the message of one of our own
 * exceptions, a browser error) is never kept as it is: {@link #knownPartsOnly} lets through only status codes and a
 * fixed list of technical words. Text from the platform itself (database, network, runtime) is kept after
 * {@link #clean} has removed tokens, keys, passwords, addresses, ids, numbers, row values and quoted content.
 */
public final class IssueSanitizer {

    private IssueSanitizer() {}

    private static final Pattern JWT = Pattern.compile("eyJ[\\w-]+\\.[\\w-]+\\.[\\w-]*");
    private static final Pattern BEARER = Pattern.compile("(?i)\\bbearer\\s+[^\\s,;\"']+");
    private static final Pattern GOOGLE_SECRET = Pattern.compile("ya29\\.[\\w-]+|AIza[\\w-]{20,}|1//[\\w-]{20,}");
    private static final Pattern NAMED_SECRET = Pattern.compile(
            "(?i)\\b(password|passwd|secret|token|api[_-]?key|authorization|access_token|refresh_token|code|otp|sig(?:nature)?)(\\s*[=:]\\s*)[^\\s&,;\"'}]+");
    /** PostgreSQL puts the offending values after these. */
    private static final Pattern ROW_VALUES = Pattern.compile("(?im)(Detail:|Failing row contains|Key \\()[^\\r\\n]*");
    private static final Pattern EMAIL = Pattern.compile("[A-Za-z0-9._%+-]+(?:@|%40)[A-Za-z0-9.-]+\\.[A-Za-z]{2,}");
    private static final Pattern URL_QUERY = Pattern.compile("((?:https?://|/)[^\\s?\"']*)\\?[^\\s\"')]*");
    private static final Pattern ID = Pattern.compile("[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}");
    private static final Pattern PUBLIC_LINK = Pattern.compile("(/(?:sign|unsubscribe|t)/)[^\\s/\"'?]+");
    /** Quoted text is kept only when it is a plain identifier (a column, table or property name). */
    private static final Pattern DOUBLE_QUOTED = Pattern.compile("\"(?![A-Za-z_][A-Za-z0-9_.]{0,60}\")[^\"\\r\\n]*\"");
    private static final Pattern SINGLE_QUOTED = Pattern.compile("(?<![A-Za-z0-9])'(?![A-Za-z_][A-Za-z0-9_.-]{0,60}')[^'\\r\\n]*'(?![A-Za-z0-9])");
    private static final Pattern LONG_TOKEN = Pattern.compile("(?<![A-Za-z0-9_+=-])(?=[A-Za-z_+=-]*[0-9])[A-Za-z0-9_+=-]{24,}");
    private static final Pattern LONG_NUMBER = Pattern.compile("(?<![\\w.])\\+?\\d[\\d -]{6,}\\d(?![\\w.])");

    private static final Pattern STATUS_LINE = Pattern.compile("[1-5]\\d\\d( [A-Za-z][A-Za-z -]{1,40})?");
    private static final Pattern REASON_CODE = Pattern.compile("\"reason\"\\s*:\\s*\"([A-Za-z_]{3,60})\"");
    private static final Pattern KNOWN = Pattern.compile("(?i)\\b(timed out|timeout|connection refused|connection reset|unknown host|unreachable|"
            + "forbidden|unauthorized|unauthenticated|not found|bad request|conflict|quota|rate limit|too many requests|unavailable|"
            + "internal server error|invalid_grant|invalid argument|insufficient permissions?|insufficientPermissions|permission denied|"
            + "handshake|certificate|out of memory|too large|already exists|deadline exceeded|[45]\\d\\d)\\b");

    /**
     * What may be kept of a text that could contain anything: an HTTP status line, Google's reason codes and known
     * technical words. Everything else becomes {@code <value>}.
     */
    public static String knownPartsOnly(String text) {
        if (text == null || text.isBlank()) return "<value>";
        String first = text.strip().split("\\R", 2)[0].strip();
        if (STATUS_LINE.matcher(first).matches()) return first;
        var found = new java.util.LinkedHashSet<String>();
        var codes = REASON_CODE.matcher(text);
        while (codes.find() && found.size() < 5) found.add(codes.group(1));
        var words = KNOWN.matcher(text);
        while (words.find() && found.size() < 5) {
            String word = words.group(1);
            if (found.stream().noneMatch(word::equalsIgnoreCase)) found.add(word.toLowerCase(java.util.Locale.ROOT));
        }
        return found.isEmpty() ? "<value>" : "<" + String.join(", ", found) + ">";
    }

    private static final Pattern PLATFORM_EXCEPTION = Pattern.compile(
            "(java\\.(net|sql)\\.|javax\\.net\\.|org\\.postgresql\\.|org\\.hibernate\\.|org\\.springframework\\.|jakarta\\.persistence\\.).*|"
            + "java\\.lang\\.(NullPointerException|ClassCastException|ArithmeticException|UnsupportedOperationException|"
            + "ArrayIndexOutOfBoundsException|StringIndexOutOfBoundsException|IndexOutOfBoundsException|StackOverflowError|"
            + "OutOfMemoryError|NoSuchMethodError|NoClassDefFoundError)|java\\.util\\.concurrent\\.TimeoutException");

    /** The message of an exception: the first line for the platform's own, only the known parts for any other. */
    public static String exceptionMessage(Throwable t) {
        if (t == null || t.getMessage() == null) return "";
        return PLATFORM_EXCEPTION.matcher(t.getClass().getName()).matches()
                ? firstLine(t.getMessage(), 300) : knownPartsOnly(t.getMessage());
    }

    public static String clean(String text, int max) {
        if (text == null) return "";
        String s = text.length() > 8000 ? text.substring(0, 8000) : text;
        s = JWT.matcher(s).replaceAll("<token>");
        s = BEARER.matcher(s).replaceAll("Bearer <token>");
        s = GOOGLE_SECRET.matcher(s).replaceAll("<token>");
        s = NAMED_SECRET.matcher(s).replaceAll("$1$2<hidden>");
        s = ROW_VALUES.matcher(s).replaceAll("<row values removed>");
        s = EMAIL.matcher(s).replaceAll("<email>");
        s = URL_QUERY.matcher(s).replaceAll("$1");
        s = PUBLIC_LINK.matcher(s).replaceAll("$1<token>");
        s = ID.matcher(s).replaceAll("<id>");
        s = DOUBLE_QUOTED.matcher(s).replaceAll("\"<value>\"");
        s = SINGLE_QUOTED.matcher(s).replaceAll("'<value>'");
        s = LONG_TOKEN.matcher(s).replaceAll("<token>");
        s = LONG_NUMBER.matcher(s).replaceAll("<number>");
        s = s.strip();
        return s.length() > max ? s.substring(0, max) : s;
    }

    /** The first line only: the rest of a client library's message is usually the response body. */
    public static String firstLine(String text, int max) {
        if (text == null) return "";
        String t = text.strip();
        int nl = t.indexOf('\n');
        return clean(nl < 0 ? t : t.substring(0, nl), max);
    }
}

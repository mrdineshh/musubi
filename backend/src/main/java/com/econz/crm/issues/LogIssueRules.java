package com.econz.crm.issues;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * Decides which log lines are problems worth keeping, and describes them without private data.
 *
 * <p>Every ERROR counts. A WARNING counts when it comes from an integration or background area and says that something
 * failed, because those failures are often handled quietly. Things that are expected, or that only the person can
 * settle (reconnecting Google), are left out.</p>
 */
public final class LogIssueRules {

    private LogIssueRules() {}

    private static final String APP = "com.econz.crm.";

    private static final Pattern QUIET_AREA = Pattern.compile(
            "^com\\.econz\\.crm\\.(assistant|communication|meeting|email|googleauth|campaign|contract|jobs|outbox|notification|realtime|pubsub|worker|event)\\..*");

    private static final Pattern FAILURE = Pattern.compile("(?i)\\b(fail|failed|fails|failure|could not|unable|error|exception|not sent|non-fatal)\\b");

    private static final Pattern EXPECTED = Pattern.compile("(?i)"
            // only the person can settle these, and the app already asks them to
            + "needs renewing|needs? to be renewed|must reconnect|reauth|reconnect|permission missing|missing scopes|account mismatch|"
            // refusals working as intended
            + "rejected push|invalid token|spoofing|daily token budget|does not belong|"
            // the browser went away
            + "broken pipe|connection reset by peer|clientabort|asyncrequestnotusable|"
            // a database rule answered with "409 conflict"; recorded where it is not handled
            + "violates (foreign key|unique) constraint|duplicate key value|"
            // recorded by name by the job runner itself
            + "job '\\{\\}' failed");

    /** A status word such as FAILED or REAUTH_REQUIRED. */
    private static final Pattern STATUS_WORD = Pattern.compile("[A-Z][A-Z0-9_]{1,39}");

    /** The template with its placeholders filled only with what cannot be private. */
    static String safeMessage(String template, Object[] args) {
        if (template == null) return "";
        StringBuilder out = new StringBuilder();
        int from = 0;
        for (int i = 0; args != null && i < args.length; i++) {
            int at = template.indexOf("{}", from);
            if (at < 0) break;
            Object a = args[i];
            String shown = a instanceof Number || a instanceof Boolean || a instanceof Enum<?> ? a.toString()
                    : a instanceof UUID ? "<id>"
                    : a != null && STATUS_WORD.matcher(a.toString()).matches() ? a.toString()
                    : IssueSanitizer.knownPartsOnly(a == null ? null : a.toString());
            out.append(template, from, at).append(shown);
            from = at + 2;
        }
        return out.append(template.substring(from)).toString();
    }

    /**
     * @param template the message as written in the code, with its {} placeholders
     * @param args     what fills the placeholders
     * @param message  the finished message: only examined, never kept
     */
    public static IssueEvent classify(String logger, boolean error, String template, Object[] args, String message,
                                      Throwable thrown, String route, UUID userId) {
        if (logger == null || logger.startsWith(APP + "issues")) return null;
        if (!error && !(QUIET_AREA.matcher(logger).matches() && message != null && FAILURE.matcher(message).find())) return null;
        StringBuilder everything = new StringBuilder().append(template).append('\n').append(message);
        for (Throwable t = thrown; t != null && t.getCause() != t; t = t.getCause()) {
            everything.append('\n').append(t.getClass().getName()).append(' ').append(t.getMessage());
        }
        if (EXPECTED.matcher(everything).find()) return null;

        IssueEvent.Source source = source(logger);
        String shortLogger = logger.substring(logger.lastIndexOf('.') + 1);
        // Our own templates are words written in the code. Another library's "template" can be a finished message, so
        // anything it puts in brackets (often the failing value) is dropped.
        boolean ours = logger.startsWith(APP);
        String written = template == null ? "" : ours ? template : template.replaceAll("\\[[^\\]]*\\]", "[..]");
        String title = IssueSanitizer.firstLine(written.isBlank() ? shortLogger : written, 200);
        Throwable root = thrown;
        while (root != null && root.getCause() != null && root.getCause() != root) root = root.getCause();
        if (thrown != null) title = IssueSanitizer.clean(title + " (" + root.getClass().getSimpleName() + ")", 300);

        StringBuilder detail = new StringBuilder("Logger: ").append(shortLogger)
                .append("\nMessage: ").append(IssueSanitizer.clean(ours ? safeMessage(written, args) : title, 600));
        List<String> frames = new ArrayList<>();
        for (Throwable t = thrown; t != null; t = t.getCause() == t ? null : t.getCause()) {
            detail.append('\n').append(t == thrown ? "Exception: " : "Caused by: ").append(t.getClass().getName())
                    .append(": ").append(IssueSanitizer.exceptionMessage(t));
            appendFrames(detail, t.getStackTrace(), frames);
        }
        // Two problems are different when they come from another logger, exception or place in our code.
        String groupKey = shortLogger + (thrown == null ? "" : "|" + root.getClass().getName() + "|" + (frames.isEmpty() ? "" : frames.get(0)));
        return new IssueEvent(source, error ? IssueEvent.Kind.ERROR : IssueEvent.Kind.WARNING, title,
                route != null ? route : shortLogger, IssueSanitizer.clean(detail.toString(), 6000), groupKey,
                error ? 1 : 0, userId);
    }

    /** A background job that stopped with an error, named. */
    public static IssueEvent jobFailure(String job, Throwable thrown) {
        IssueEvent from = classify(APP + "jobs.JobRegistry", true, "Job failed: " + job, null, "Job failed: " + job, thrown, "job " + job, null);
        // a job is reported whatever the reason, including ones left out for ordinary log lines
        if (from == null) {
            return new IssueEvent(IssueEvent.Source.JOB, IssueEvent.Kind.JOB_FAILED, "Job failed: " + job, "job " + job,
                    thrown.getClass().getName() + ": " + IssueSanitizer.exceptionMessage(thrown),
                    thrown.getClass().getName(), 2, null);
        }
        return new IssueEvent(IssueEvent.Source.JOB, IssueEvent.Kind.JOB_FAILED, from.title(), from.location(), from.detail(),
                from.groupKey(), 2, null);
    }

    /** Where it broke: the first lines, and every line of our own code (class, method and line number only). */
    private static void appendFrames(StringBuilder detail, StackTraceElement[] stack, List<String> ours) {
        int shown = 0;
        for (int i = 0; i < stack.length && shown < 12; i++) {
            StackTraceElement f = stack[i];
            boolean app = f.getClassName().startsWith(APP) && !f.getClassName().contains("$$");
            if (app) ours.add(f.getClassName() + "." + f.getMethodName());
            if (app || i < 3) {
                detail.append("\n  at ").append(f.getClassName()).append('.').append(f.getMethodName())
                        .append('(').append(f.getFileName()).append(':').append(f.getLineNumber()).append(')');
                shown++;
            }
        }
    }

    static IssueEvent.Source source(String logger) {
        if (logger.startsWith(APP + "assistant")) return IssueEvent.Source.AI;
        if (logger.startsWith(APP + "communication") || logger.startsWith(APP + "meeting")
                || logger.startsWith(APP + "email") || logger.startsWith(APP + "googleauth")) return IssueEvent.Source.GOOGLE;
        if (logger.startsWith(APP + "jobs") || logger.startsWith(APP + "outbox")) return IssueEvent.Source.JOB;
        return IssueEvent.Source.SERVER;
    }
}

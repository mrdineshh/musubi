package com.econz.crm.issues;

import com.econz.crm.auth.CurrentUser;
import com.econz.crm.user.User;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Where the web app sends the problems it notices: a page that crashed, a request that never got an answer, a very slow
 * one. Open to every signed-in person (view-only too), limited per person, and cleaned of private data before saving.
 */
@RestController
@RequestMapping("/api/v1/client-issues")
public class ClientIssueController {

    public record ClientIssue(String kind, String message, String stack, String page, List<String> clicks) {}

    private static final int PER_WINDOW = 30;
    private static final long WINDOW_MS = 10 * 60_000;
    /** An element, never its text: "button#btn-save.primary". */
    private static final Pattern CLICK = Pattern.compile("[a-z][a-z0-9-]{0,40}(#[A-Za-z_][A-Za-z0-9_-]{0,60})?(\\.[A-Za-z_][A-Za-z0-9_-]{0,60}){0,3}");

    /** "at name (https://host/chunk.js:1:2)" or Firefox's "name@https://host/chunk.js:1:2". */
    private static final Pattern STACK_PLACE = Pattern.compile("(at [^\\n]{0,200}:\\d+:\\d+\\)?|[\\w.$<>/-]{0,120}@https?://\\S{1,200}:\\d+:\\d+)");
    private static final Pattern TOOK = Pattern.compile("Took \\d{1,5} seconds");
    private static final Pattern REQUEST = Pattern.compile(
            "(No answer from the server|Server unavailable \\(50[234]\\)|Slow in the browser): (GET|POST|PUT|PATCH|DELETE) (\\S{1,200})");
    /** Errors the JavaScript engine words itself, about the code. */
    private static final Pattern ENGINE_ERROR = Pattern.compile("(TypeError|ReferenceError|RangeError): .*");
    private static final Pattern ANGULAR_CODE = Pattern.compile("\\bNG0?\\d{3,4}\\b");
    private static final Pattern ERROR_NAME = Pattern.compile("^([A-Za-z]{0,40}(?:Error|Exception))\\b");

    private final IssueRecorder recorder;
    private final Map<UUID, long[]> windows = new ConcurrentHashMap<>();

    public ClientIssueController(IssueRecorder recorder) {
        this.recorder = recorder;
    }

    @PostMapping
    public ResponseEntity<Void> report(@CurrentUser User user, @RequestBody ClientIssue body) {
        if (allowed(user.getId())) {
            IssueEvent event = toEvent(body, user.getId());
            if (event != null) recorder.record(event);
        }
        return ResponseEntity.noContent().build();
    }

    private boolean allowed(UUID user) {
        long now = System.currentTimeMillis();
        long[] w = windows.compute(user, (id, old) ->
                old == null || now - old[0] > WINDOW_MS ? new long[] {now, 1} : new long[] {old[0], old[1] + 1});
        return w[1] <= PER_WINDOW;
    }

    /** The message as it may be kept, or null when the report is not one the web app sends. */
    static String safeMessage(IssueEvent.Kind kind, String raw) {
        if (raw == null || raw.isBlank()) return null;
        String first = raw.strip().split("\\R", 2)[0];
        if (kind == IssueEvent.Kind.OUTDATED_PAGE) return "A page file could not be loaded (usually an open tab after a new release)";
        if (kind == IssueEvent.Kind.REQUEST_FAILED || kind == IssueEvent.Kind.SLOW_REQUEST) {
            Matcher m = REQUEST.matcher(first);
            if (!m.matches()) return null;
            return m.group(1) + ": " + m.group(2) + " " + RequestInfo.mask(m.group(3).split("[?#]", 2)[0]);
        }
        Matcher angular = ANGULAR_CODE.matcher(first);
        if (angular.find()) return "Angular error " + angular.group();
        if (ENGINE_ERROR.matcher(first).matches()) return IssueSanitizer.clean(first, 200);
        Matcher name = ERROR_NAME.matcher(first);
        String type = name.find() ? name.group(1) : "Error";
        return type + ": " + IssueSanitizer.knownPartsOnly(first.substring(Math.min(first.length(), type.length() + 1)));
    }

    static IssueEvent toEvent(ClientIssue body, UUID user) {
        if (body == null || body.kind() == null) return null;
        IssueEvent.Kind kind = switch (body.kind()) {
            case "CRASH" -> IssueEvent.Kind.CRASH;
            case "REQUEST_FAILED" -> IssueEvent.Kind.REQUEST_FAILED;
            case "SLOW_REQUEST" -> IssueEvent.Kind.SLOW_REQUEST;
            case "OUTDATED_PAGE" -> IssueEvent.Kind.OUTDATED_PAGE;
            default -> null;
        };
        if (kind == null) return null;
        String message = safeMessage(kind, body.message());
        if (message == null) return null;
        String page = body.page() == null ? "" : body.page().split("[?#]", 2)[0];
        page = RequestInfo.mask(page.length() > 300 ? page.substring(0, 300) : page);
        if (page.startsWith("/sign/")) page = "/sign/{value}";

        StringBuilder detail = new StringBuilder("Page: ").append(page).append("\nMessage: ").append(message);
        // only the places in the code: a browser stack also starts with the message, which is not kept
        String places = body.stack() == null ? "" : body.stack().lines().map(String::strip)
                .filter(line -> STACK_PLACE.matcher(line).matches()).limit(10)
                .reduce("", (all, line) -> all + "\n  " + line);
        if (!places.isEmpty()) detail.append("\nStack:").append(IssueSanitizer.clean(places, 3000));
        Matcher took = TOOK.matcher(body.stack() == null ? "" : body.stack());
        if (kind == IssueEvent.Kind.SLOW_REQUEST && took.matches()) detail.append('\n').append(body.stack());
        if (body.clicks() != null && !body.clicks().isEmpty()) {
            detail.append("\nLast clicks:");
            body.clicks().stream().filter(c -> c != null && CLICK.matcher(c).matches()).limit(8)
                    .forEach(c -> detail.append("\n  ").append(c));
        }
        // A crash is one problem wherever it happens; a failed or slow request belongs to its address (in the message).
        String location = kind == IssueEvent.Kind.CRASH ? page : "web app";
        return new IssueEvent(IssueEvent.Source.WEB, kind, message, location, detail.toString(), "",
                kind == IssueEvent.Kind.CRASH ? 1 : 0, user);
    }
}

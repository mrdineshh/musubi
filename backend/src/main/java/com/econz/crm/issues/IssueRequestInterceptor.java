package com.econz.crm.issues;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;

import java.util.regex.Pattern;

/**
 * Notices requests that failed without logging anything, and requests that took very long. After each request, whatever
 * has been collected is written out.
 */
@Component
public class IssueRequestInterceptor implements HandlerInterceptor {

    private static final String STARTED = "musubi.requestStarted";

    /** Work that is expected to take a while. */
    private static final Pattern LONG_BY_NATURE = Pattern.compile("/(assistant|ai|internal|sync|import|webhook|pubsub|generate|preview|word|pdf|download|connect|explain)(/|-|$)");

    private final IssueRecorder recorder;
    private final RequestLoopDetector loops;

    @Value("${app.issues.slow-request-ms:10000}")
    private long slowMs = 10_000;

    public IssueRequestInterceptor(IssueRecorder recorder, RequestLoopDetector loops) {
        this.recorder = recorder;
        this.loops = loops;
    }

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
        if (request.getAttribute(STARTED) == null) request.setAttribute(STARTED, System.currentTimeMillis());
        return true;
    }

    @Override
    public void afterCompletion(HttpServletRequest request, HttpServletResponse response, Object handler, Exception ex) {
        int status = response.getStatus();
        String route = RequestInfo.route(request);
        if (status >= 500 && request.getAttribute(IssueRecorder.RECORDED) == null) {
            recorder.record(new IssueEvent(IssueEvent.Source.SERVER, IssueEvent.Kind.SERVER_ERROR,
                    "Request failed with HTTP " + status, route, "The server answered " + status + " without logging a reason.",
                    "", 1, RequestInfo.userId(request)));
        }
        if (request.getAttribute(STARTED) instanceof Long started && status < 500
                && !LONG_BY_NATURE.matcher(request.getRequestURI()).find()) {
            long took = System.currentTimeMillis() - started;
            if (took >= slowMs) {
                recorder.record(new IssueEvent(IssueEvent.Source.SERVER, IssueEvent.Kind.SLOW_REQUEST, "Slow request",
                        route, "Last time it took " + (took / 1000) + " seconds (reported from " + (slowMs / 1000) + " seconds).",
                        "", 0, RequestInfo.userId(request)));
            }
        }
        if (loops.crossesLimit(RequestInfo.userId(request), request.getMethod(), route.substring(route.indexOf(' ') + 1),
                System.currentTimeMillis())) {
            recorder.record(new IssueEvent(IssueEvent.Source.WEB, IssueEvent.Kind.REQUEST_LOOP, "A screen keeps asking for the same thing",
                    route, "One person's browser asked for this address more than " + loops.limit() + " times in a minute. "
                    + "That is usually a loop in the page, not a person clicking.", "", 1, RequestInfo.userId(request)));
        }
        recorder.flush();
    }
}

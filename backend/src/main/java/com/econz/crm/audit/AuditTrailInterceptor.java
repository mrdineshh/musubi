package com.econz.crm.audit;

import com.econz.crm.user.User;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * The complete trail of what people do through the API, beside the detailed entries the services write:
 * every request that changes something (created, updated, deleted, or refused), and every time a record is opened.
 * Only the address and the outcome are kept, never what was sent, and anything in an address that looks like a
 * secret (a signing or unsubscribe token) is masked.
 */
@Component
@RequiredArgsConstructor
public class AuditTrailInterceptor implements HandlerInterceptor {

    private static final Pattern ID = Pattern.compile("[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}");
    private static final Pattern WORD = Pattern.compile("[a-z0-9][a-z0-9-]{0,39}");
    private static final Pattern RECORD_VIEW = Pattern.compile("/api/v1/(companies|contacts|deals|contracts|campaigns|teams)/" + ID.pattern());

    private final ObjectProvider<AuditLogService> auditLogs;

    @Override
    public void afterCompletion(HttpServletRequest request, HttpServletResponse response, Object handler, Exception ex) {
        String method = request.getMethod();
        String path = request.getRequestURI();
        if (!path.startsWith("/api/") || isMachineTraffic(path)) return;
        String action = action(method, path);
        if (action == null) return;
        // The assistant records only that it answered (see AssistantService); what was asked is never written here.
        if (isAssistantQuestion(path) && response.getStatus() < 400) return;
        AuditLogService service = auditLogs.getIfAvailable();
        if (service == null) return;

        User actor = request.getAttribute("authenticatedUser") instanceof User u ? u : null;
        int status = response.getStatus();
        String safePath = mask(path);
        Map<String, Object> details = new LinkedHashMap<>();
        details.put("method", method);
        details.put("path", safePath);
        details.put("status", status);
        service.logRequest(actor, action, objectType(path), recordId(path),
                method + " " + safePath + (status >= 400 ? " was refused or failed (" + status + ")" : ""),
                details, clientIp(request), request.getHeader("User-Agent"));
    }

    /** Callbacks from Google and the job runner: they arrive constantly and are not something a person did. */
    static boolean isMachineTraffic(String path) {
        return path.contains("/webhook") || path.contains("/internal/") || path.contains("/pubsub")
                || path.equals("/api/v1/client-issues");
    }

    static boolean isAssistantQuestion(String path) {
        return path.equals("/api/v1/assistant/chat") || path.equals("/api/v1/assistant/chat/stream");
    }

    static String action(String method, String path) {
        return switch (method) {
            case "POST" -> "REQUEST_CREATE";
            case "PUT", "PATCH" -> "REQUEST_UPDATE";
            case "DELETE" -> "REQUEST_DELETE";
            case "GET" -> RECORD_VIEW.matcher(path).matches() ? "RECORD_VIEWED" : null;
            default -> null;
        };
    }

    /** /api/v1/companies/... gives COMPANIES. */
    static String objectType(String path) {
        String[] parts = path.split("/");
        String name = parts.length > 3 ? parts[3] : "api";
        if (("users".equals(name) || "admin".equals(name) || "public".equals(name)) && parts.length > 4 && WORD.matcher(parts[4]).matches()) {
            name = parts[4];
        }
        String type = name.toUpperCase().replace('-', '_');
        return type.length() > 50 ? type.substring(0, 50) : type;
    }

    static UUID recordId(String path) {
        var m = ID.matcher(path);
        return m.find() ? UUID.fromString(m.group()) : null;
    }

    static String mask(String path) {
        List<String> out = new ArrayList<>();
        for (String part : path.split("/")) {
            out.add(part.isEmpty() || WORD.matcher(part).matches() || ID.matcher(part).matches() ? part : "***");
        }
        return String.join("/", out);
    }

    private static String clientIp(HttpServletRequest request) {
        String forwarded = request.getHeader("X-Forwarded-For");
        String ip = forwarded != null && !forwarded.isBlank() ? forwarded.split(",")[0].trim() : request.getRemoteAddr();
        return ip != null && ip.length() > 45 ? ip.substring(0, 45) : ip;
    }
}

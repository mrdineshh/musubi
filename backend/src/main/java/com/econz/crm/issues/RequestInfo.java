package com.econz.crm.issues;

import com.econz.crm.user.User;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.web.servlet.HandlerMapping;

import java.util.UUID;
import java.util.regex.Pattern;

/** The address and the person of a request, in a form that is safe to keep. */
final class RequestInfo {

    private RequestInfo() {}

    private static final Pattern ID = Pattern.compile("[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}");
    private static final Pattern WORD = Pattern.compile("[a-z0-9][a-z0-9-]{0,39}");

    /** "GET /api/v1/deals/{id}": the route as declared, or else the path with ids and anything odd taken out. */
    static String route(HttpServletRequest request) {
        Object pattern = request.getAttribute(HandlerMapping.BEST_MATCHING_PATTERN_ATTRIBUTE);
        String path = pattern instanceof String s && !s.contains("*") ? s : mask(request.getRequestURI());
        return request.getMethod() + " " + (path.length() > 250 ? path.substring(0, 250) : path);
    }

    static String mask(String path) {
        StringBuilder out = new StringBuilder();
        for (String part : path.split("/")) {
            if (part.isEmpty()) continue;
            out.append('/').append(ID.matcher(part).matches() || "{id}".equals(part) ? "{id}" : WORD.matcher(part).matches() ? part : "{value}");
        }
        return out.isEmpty() ? "/" : out.toString();
    }

    static UUID userId(HttpServletRequest request) {
        return request.getAttribute("authenticatedUser") instanceof User u ? u.getId() : null;
    }
}

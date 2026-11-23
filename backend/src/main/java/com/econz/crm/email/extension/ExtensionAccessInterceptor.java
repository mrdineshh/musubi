package com.econz.crm.email.extension;

import com.econz.crm.common.response.ErrorResponse;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;

import java.nio.charset.StandardCharsets;

/**
 * The Musubi browser extension is switched on per person (permission {@code extension.use}, set under Admin > Extension
 * access). This is the real gate: the extension also hides itself, but a person who has not been selected gets a 403
 * from every endpoint that exists only for the extension, whatever they do on their side.
 *
 * <p>Endpoints used by the web app as well (companies, meetings, users/me) are not gated here: the extension adds no
 * rights beyond what the person already has in the app.</p>
 */
@Component
@RequiredArgsConstructor
@Slf4j
public class ExtensionAccessInterceptor implements HandlerInterceptor {

    public static final String PERMISSION = "extension.use";
    public static final String ERROR_CODE = "EXTENSION_NOT_ENABLED";

    /** Paths that only the extension calls (everything under /email/extension except the access check itself). */
    static final String[] GATED_PREFIXES = {
            "/api/v1/email/extension/",
            "/api/v1/integrations/google/calendar/context",
            "/api/v1/integrations/google/calendar/sync-event"
    };

    private final RbacService rbacService;
    private final ObjectMapper objectMapper;

    static boolean isGated(String path) {
        if ("/api/v1/email/extension/access".equals(path)) return false;
        for (String p : GATED_PREFIXES) {
            if (path.startsWith(p)) return true;
        }
        return false;
    }

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) throws Exception {
        if ("OPTIONS".equalsIgnoreCase(request.getMethod()) || !isGated(request.getRequestURI())) {
            return true;
        }
        Object user = request.getAttribute("authenticatedUser");
        if (user instanceof User u && rbacService.hasPermission(u, PERMISSION)) {
            return true;
        }
        // No user at all is the authentication filter's business (401); a signed-in user without the switch gets 403.
        if (!(user instanceof User)) {
            return true;
        }
        log.info("Extension request refused (not enabled): {}", ((User) user).getEmail());
        response.setStatus(HttpServletResponse.SC_FORBIDDEN);
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        response.setCharacterEncoding(StandardCharsets.UTF_8.name());
        response.getWriter().write(objectMapper.writeValueAsString(
                ErrorResponse.of(ERROR_CODE, "The Musubi extension is not enabled for your account.")));
        return false;
    }
}

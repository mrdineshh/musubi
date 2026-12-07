package com.econz.crm.auth;

import com.econz.crm.common.exception.UnauthorizedException;
import com.econz.crm.user.User;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.lang.NonNull;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.List;
import java.util.Map;

@Component
@RequiredArgsConstructor
@Slf4j
public class FirebaseAuthFilter extends OncePerRequestFilter {

    private final FirebaseAuthService firebaseAuthService;
    private final ObjectMapper objectMapper;
    private final com.econz.crm.common.config.AllowedOrigins allowedOrigins;
    private final ApiRateLimiter rateLimiter;
    private final PublicRateLimiter publicRateLimiter;
    private final TrustedProxies trustedProxies;

    @Override
    protected void doFilterInternal(@NonNull HttpServletRequest request,
                                    @NonNull HttpServletResponse response,
                                    @NonNull FilterChain chain)
            throws ServletException, IOException {

        // Decide on the path the server will actually route (decoded, ";" parameters removed, "." and ".." resolved),
        // never on the raw URI: "/api/v1/public/sign/../../v1/users" must not count as a public signing URL.
        String raw = request.getRequestURI();
        String path = request.getServletPath() + (request.getPathInfo() != null ? request.getPathInfo() : "");

        // Only enforce auth on /api/** paths
        if (!path.startsWith("/api/") && (raw == null || !raw.startsWith("/api/"))) {
            chain.doFilter(request, response);
            return;
        }

        // No legitimate client sends dot segments, path parameters or encoded slashes/dots to the API.
        if (raw != null && looksLikePathTrickery(raw)) {
            sendError(request, response, HttpServletResponse.SC_BAD_REQUEST, "BAD_REQUEST", "Invalid request path.");
            return;
        }

        // Pages and links used without a CRM account are limited per client address.
        PublicRateLimiter.Tier tier = publicTier(path);
        if (tier != null) {
            int retryAfter = publicRateLimiter.tryAcquire(clientIp(request, trustedProxies.addresses()), tier);
            if (retryAfter > 0) {
                response.setHeader("Retry-After", String.valueOf(retryAfter));
                sendError(request, response, 429, "RATE_LIMITED", "Too many requests. Please wait a moment and try again.");
                return;
            }
        }

        // Allow CORS preflight through
        if ("OPTIONS".equalsIgnoreCase(request.getMethod())) {
            chain.doFilter(request, response);
            return;
        }

        // Gmail Watch push endpoint is authenticated by Google (channel_id + token), not Firebase
        if ("/api/v1/gmail/webhook".equals(path)) {
            chain.doFilter(request, response);
            return;
        }

        // Pub/Sub push deliveries and Cloud Scheduler triggers: authenticated by a Google OIDC token in the controller
        if (path != null && path.startsWith("/api/v1/internal/")) {
            chain.doFilter(request, response);
            return;
        }

        // Campaign links (unsubscribe, open pixel, click redirect): opened from an email by someone with no CRM session;
        // the per-send token is the credential
        if (path != null && path.startsWith("/api/v1/public/campaign/")) {
            chain.doFilter(request, response);
            return;
        }

        // The customer's signing page (opened from an emailed link, no CRM account): the link token, the emailed code and
        // the signing session are the credentials, all checked in the signing service
        if (path != null && (path.equals("/api/v1/public/sign") || path.startsWith("/api/v1/public/sign/"))) {
            chain.doFilter(request, response);
            return;
        }

        // Google Calendar push notification endpoint — validated by channel_id + token in controller
        if ("/api/v1/integrations/google/calendar/webhook".equals(path)) {
            chain.doFilter(request, response);
            return;
        }

        // Google redirects the browser here after consent - no CRM bearer token is present.
        // Authenticity comes from the signed, short-lived OAuth "state" parameter (see GoogleOAuthService).
        if ("/api/v1/integrations/google/oauth/callback".equals(path)) {
            chain.doFilter(request, response);
            return;
        }

        String authHeader = request.getHeader("Authorization");
        if (authHeader == null || !authHeader.startsWith("Bearer ")) {
            sendError(request, response, HttpServletResponse.SC_UNAUTHORIZED, "UNAUTHORIZED",
                    "Missing or invalid Authorization header. Use: Authorization: Bearer <Firebase ID Token>");
            return;
        }

        String token = authHeader.substring(7).trim();

        try {
            User user = firebaseAuthService.verifyAndGetUser(token);

            // Deactivated accounts are blocked from everything. Checked here so that no endpoint can be forgotten.
            if (!user.isActive()) {
                log.warn("Blocked deactivated user {}", user.getEmail());
                sendError(request, response, HttpServletResponse.SC_FORBIDDEN, "ACCOUNT_DEACTIVATED",
                        "Your account has been deactivated. Please contact an administrator.");
                return;
            }

            int retryAfter = rateLimiter.tryAcquire(user.getId());
            if (retryAfter > 0) {
                log.warn("Rate limit exceeded for user {}", user.getEmail());
                response.setHeader("Retry-After", String.valueOf(retryAfter));
                sendError(request, response, 429, "RATE_LIMITED", "Too many requests. Please slow down and try again shortly.");
                return;
            }

            request.setAttribute("authenticatedUser", user);

            // No role yet: reading only. Checked here so that no endpoint can be forgotten.
            if (user.getRole() == null && !isReadRequest(request.getMethod(), path)) {
                sendError(request, response, HttpServletResponse.SC_FORBIDDEN, "VIEW_ONLY",
                        "You have view-only access until an administrator assigns your role.");
                return;
            }
            chain.doFilter(request, response);
        } catch (UnauthorizedException ex) {
            sendError(request, response, HttpServletResponse.SC_UNAUTHORIZED, "UNAUTHORIZED", ex.getMessage());
        }
    }

    /** GET and HEAD, the report screens (their filters go by POST but change nothing), and the app reporting its own faults. */
    static boolean isReadRequest(String method, String path) {
        if ("GET".equalsIgnoreCase(method) || "HEAD".equalsIgnoreCase(method)) return true;
        return "POST".equalsIgnoreCase(method)
                && (path.equals("/api/v1/reports/execute") || path.equals("/api/v1/reports/drilldown") || path.equals("/api/v1/report-builder/run")
                || path.equals("/api/v1/client-issues"));
    }

    static boolean looksLikePathTrickery(String rawUri) {
        String u = rawUri.toLowerCase(java.util.Locale.ROOT);
        return u.contains("/../") || u.endsWith("/..") || u.contains("/./") || u.contains(";")
                || u.contains("%2e") || u.contains("%2f") || u.contains("%5c") || u.contains("\\");
    }

    /** Which public tier a path belongs to, or null for everything else (signed-in API, Google-verified pushes). */
    static PublicRateLimiter.Tier publicTier(String path) {
        if (path.startsWith("/api/v1/public/campaign/t/")) return PublicRateLimiter.Tier.TRACKING;
        if (path.equals("/api/v1/public/sign") || path.startsWith("/api/v1/public/sign/")
                || path.startsWith("/api/v1/public/campaign/")
                || path.equals("/api/v1/integrations/google/oauth/callback")) {
            return PublicRateLimiter.Tier.STRICT;
        }
        return null;
    }

    /** Cloud Run appends the real client address as the LAST X-Forwarded-For entry; earlier ones can be forged. */
    static String clientIp(HttpServletRequest request) {
        return clientIp(request, java.util.Set.of());
    }

    /**
     * The same, for a request that may have come through our own load balancer: its address (and only that) is
     * stepped over from the end, so the entry before it, the one the load balancer saw, is the client.
     */
    static String clientIp(HttpServletRequest request, java.util.Set<String> trustedProxies) {
        String xff = request.getHeader("X-Forwarded-For");
        if (xff != null && !xff.isBlank()) {
            String[] parts = xff.split(",");
            int i = parts.length - 1;
            while (i > 0 && trustedProxies.contains(parts[i].trim())) i--;
            String client = parts[i].trim();
            if (!client.isEmpty()) return client;
        }
        return request.getRemoteAddr();
    }

    private void sendError(HttpServletRequest request, HttpServletResponse response, int status, String code, String message)
            throws IOException {
        String origin = request.getHeader("Origin");
        // Only echo the Origin back when it is on the allow-list; never reflect arbitrary origins with credentials.
        if (origin != null && allowedOrigins.isAllowed(origin)) {
            response.setHeader("Access-Control-Allow-Origin", origin);
            response.setHeader("Access-Control-Allow-Credentials", "true");
            response.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type, Accept, Origin, X-Requested-With");
            response.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
        }
        response.setStatus(status);
        response.setContentType("application/json;charset=UTF-8");
        String body = objectMapper.writeValueAsString(Map.of(
            "error", Map.of(
                "code", code,
                "message", message,
                "details", List.of()
            )
        ));
        response.getWriter().write(body);
    }
}
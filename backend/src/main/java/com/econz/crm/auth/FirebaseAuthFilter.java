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

    @Override
    protected void doFilterInternal(@NonNull HttpServletRequest request,
                                    @NonNull HttpServletResponse response,
                                    @NonNull FilterChain chain)
            throws ServletException, IOException {

        String path = request.getRequestURI();

        // Only enforce auth on /api/** paths
        if (!path.startsWith("/api/")) {
            chain.doFilter(request, response);
            return;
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

            // Block deactivated accounts immediately
            if (!user.isActive()) {
                log.warn("Blocked deactivated user: {}", user.getEmail());
                sendError(request, response, HttpServletResponse.SC_FORBIDDEN, "FORBIDDEN",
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
            chain.doFilter(request, response);
        } catch (UnauthorizedException ex) {
            sendError(request, response, HttpServletResponse.SC_UNAUTHORIZED, "UNAUTHORIZED", ex.getMessage());
        }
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
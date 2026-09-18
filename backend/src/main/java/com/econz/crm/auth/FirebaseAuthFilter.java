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

        // Gmail Watch push endpoint is authenticated by Cloud Run OIDC
        // (crm-gmail-pubsub-invoker service account) — not Firebase.
        // Cloud Run validates the OIDC token before the request reaches this filter.
        if ("/api/v1/gmail/webhook".equals(path)) {
            chain.doFilter(request, response);
            return;
        }

        String authHeader = request.getHeader("Authorization");
        if (authHeader == null || !authHeader.startsWith("Bearer ")) {
            sendError(response, HttpServletResponse.SC_UNAUTHORIZED, "UNAUTHORIZED",
                    "Missing or invalid Authorization header. Use: Authorization: Bearer <Firebase ID Token>");
            return;
        }

        String token = authHeader.substring(7).trim();

        try {
            User user = firebaseAuthService.verifyAndGetUser(token);

            // Block deactivated accounts immediately
            if (!user.isActive()) {
                log.warn("Blocked deactivated user: {}", user.getEmail());
                sendError(response, HttpServletResponse.SC_FORBIDDEN, "FORBIDDEN",
                        "Your account has been deactivated. Please contact an administrator.");
                return;
            }

            request.setAttribute("authenticatedUser", user);
            chain.doFilter(request, response);
        } catch (UnauthorizedException ex) {
            sendError(response, HttpServletResponse.SC_UNAUTHORIZED, "UNAUTHORIZED", ex.getMessage());
        }
    }

    private void sendError(HttpServletResponse response, int status, String code, String message)
            throws IOException {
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

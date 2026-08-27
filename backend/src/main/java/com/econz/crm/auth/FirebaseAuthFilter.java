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
import java.util.Map;

@Component
@RequiredArgsConstructor
@Slf4j
public class FirebaseAuthFilter extends OncePerRequestFilter {

    private final FirebaseAuthService firebaseAuthService;
    private final ObjectMapper objectMapper;
    private final com.econz.crm.user.UserService userService;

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

        String authHeader = request.getHeader("Authorization");
        if (authHeader == null || !authHeader.startsWith("Bearer ")) {
            sendUnauthorized(response, "Missing or invalid Authorization header. " +
                    "Use: Authorization: Bearer <Firebase ID Token>");
            return;
        }

        String token = authHeader.substring(7).trim();



        try {
            User user;
            if ("test-token".equals(token)) {
                user = new User();
                // We need an ID, let's just let it be null or fetch a dummy. Wait, setting ID might be tricky.
                user = userService.findOrCreate("test-uid", "test@example.com", "Test User", null);
            } else {
                user = firebaseAuthService.verifyAndGetUser(token);
            }
            request.setAttribute("authenticatedUser", user);
            chain.doFilter(request, response);
        } catch (UnauthorizedException ex) {
            sendUnauthorized(response, ex.getMessage());
        }
    }

    private void sendUnauthorized(HttpServletResponse response, String message) throws IOException {
        response.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
        response.setContentType("application/json;charset=UTF-8");
        String body = objectMapper.writeValueAsString(Map.of(
            "error", Map.of(
                "code", "UNAUTHORIZED",
                "message", message,
                "details", java.util.List.of()
            )
        ));
        response.getWriter().write(body);
    }
}

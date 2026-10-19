package com.econz.crm.common.config;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.util.Arrays;
import java.util.List;
import java.util.Locale;

/**
 * The browser origins that may call the API (CORS).
 *
 * Configured with {@code cors.allowed-origins} (env {@code CORS_ALLOWED_ORIGINS}), a comma-separated list of exact
 * origins such as {@code https://crm.example.com}. Matching is exact: no wildcards, so another site (for example any
 * other *.run.app app) cannot call the API from a browser.
 *
 * The Chrome extension does not need an entry: its service worker has host permissions for the API and is not
 * subject to CORS.
 */
@Component
public class AllowedOrigins {

    private final List<String> origins;

    public AllowedOrigins(@Value("${cors.allowed-origins:http://localhost:4200,http://127.0.0.1:4200}") String configured) {
        this.origins = Arrays.stream(configured.split(","))
                .map(AllowedOrigins::normalize)
                .filter(s -> !s.isEmpty())
                .distinct()
                .toList();
    }

    /** The configured origins, normalised (lower-case, no trailing slash). */
    public List<String> asList() {
        return origins;
    }

    /** True when {@code origin} (the value of an Origin request header) is one of the configured origins. */
    public boolean isAllowed(String origin) {
        return origin != null && origins.contains(normalize(origin));
    }

    private static String normalize(String s) {
        String t = s == null ? "" : s.trim().toLowerCase(Locale.ROOT);
        while (t.endsWith("/")) {
            t = t.substring(0, t.length() - 1);
        }
        return t;
    }
}

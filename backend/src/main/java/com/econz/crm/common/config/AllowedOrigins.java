package com.econz.crm.common.config;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;

/**
 * The browser origins that may call the API (CORS).
 *
 * <ul>
 *   <li><b>Websites</b>: {@code cors.allowed-origins} (env {@code CORS_ALLOWED_ORIGINS}), a comma-separated list of
 *       exact origins such as {@code https://crm.example.com}. Matching is exact - no wildcards - so another site
 *       (for example any other *.run.app app) cannot call the API from a browser.</li>
 *   <li><b>The Econz Chrome extension</b>: its requests carry a {@code chrome-extension://<id>} origin, and Spring
 *       rejects every request whose Origin is not allowed, even when the browser itself would not enforce CORS.
 *       By default any extension origin is accepted: the API authenticates with a bearer token (no cookies), so an
 *       extension can do nothing without a signed-in user's token. To pin it to specific extension IDs set
 *       {@code cors.allowed-extension-ids} (env {@code CORS_ALLOWED_EXTENSION_IDS}, comma-separated).</li>
 * </ul>
 */
@Component
public class AllowedOrigins {

    private static final String EXTENSION_SCHEME = "chrome-extension://";

    private final List<String> sites;
    private final List<String> extensionIds;

    public AllowedOrigins(
            @Value("${cors.allowed-origins:http://localhost:4200,http://127.0.0.1:4200}") String configuredSites,
            @Value("${cors.allowed-extension-ids:}") String configuredExtensionIds) {
        this.sites = split(configuredSites);
        this.extensionIds = split(configuredExtensionIds);
    }

    /** Origin patterns for Spring's CorsConfiguration (exact websites + the extension origin(s)). */
    public List<String> asPatterns() {
        List<String> all = new ArrayList<>(sites);
        if (extensionIds.isEmpty()) {
            all.add(EXTENSION_SCHEME + "*");
        } else {
            extensionIds.forEach(id -> all.add(EXTENSION_SCHEME + id));
        }
        return all;
    }

    /** The configured website origins, normalised (lower-case, no trailing slash). */
    public List<String> sites() {
        return sites;
    }

    /** True when {@code origin} (the value of an Origin request header) may call the API. */
    public boolean isAllowed(String origin) {
        if (origin == null || origin.isBlank()) return false;
        String o = normalize(origin);
        if (sites.contains(o)) return true;
        if (o.startsWith(EXTENSION_SCHEME)) {
            String id = o.substring(EXTENSION_SCHEME.length());
            return !id.isEmpty() && (extensionIds.isEmpty() || extensionIds.contains(id));
        }
        return false;
    }

    private static List<String> split(String csv) {
        return Arrays.stream(csv == null ? new String[0] : csv.split(","))
                .map(AllowedOrigins::normalize)
                .filter(s -> !s.isEmpty())
                .distinct()
                .toList();
    }

    private static String normalize(String s) {
        String t = s == null ? "" : s.trim().toLowerCase(Locale.ROOT);
        while (t.endsWith("/")) {
            t = t.substring(0, t.length() - 1);
        }
        return t;
    }
}

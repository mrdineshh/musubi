package com.econz.crm.googleauth;

import com.google.api.client.googleapis.json.GoogleJsonResponseException;

import java.util.Set;

/** Classifies Google API failures so callers only ask the user to reconnect when that can actually help. */
public final class GoogleApiErrors {

    private static final Set<String> QUOTA_REASONS = Set.of(
            "rateLimitExceeded", "userRateLimitExceeded", "quotaExceeded", "dailyLimitExceeded",
            "backendError", "internalError");

    private GoogleApiErrors() {}

    /**
     * True if the failure means the credentials are not accepted (HTTP 401, or a 403 that is not a rate/quota limit).
     * Quota and rate-limit 403s are temporary and must be retried, not reported as "reconnect Google".
     */
    public static boolean isAuthError(Throwable t) {
        while (t != null) {
            if (t instanceof GoogleJsonResponseException g) {
                int code = g.getStatusCode();
                if (code == 401) return true;
                if (code == 403) return !isQuotaReason(g);
            }
            t = t.getCause();
        }
        return false;
    }

    private static boolean isQuotaReason(GoogleJsonResponseException g) {
        if (g.getDetails() == null || g.getDetails().getErrors() == null) return false;
        return g.getDetails().getErrors().stream()
                .anyMatch(e -> e.getReason() != null && QUOTA_REASONS.contains(e.getReason()));
    }
}

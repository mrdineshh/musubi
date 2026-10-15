package com.econz.crm.googleauth;

import com.google.api.client.googleapis.json.GoogleJsonError;
import com.google.api.client.googleapis.json.GoogleJsonResponseException;
import com.google.api.client.http.HttpHeaders;
import com.google.api.client.http.HttpResponseException;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class GoogleApiErrorsTest {

    private static GoogleJsonResponseException ex(int status, String reason) {
        GoogleJsonError err = new GoogleJsonError();
        if (reason != null) {
            GoogleJsonError.ErrorInfo info = new GoogleJsonError.ErrorInfo();
            info.setReason(reason);
            err.setErrors(List.of(info));
        }
        return new GoogleJsonResponseException(new HttpResponseException.Builder(status, "x", new HttpHeaders()), err);
    }

    @Test
    @DisplayName("401 is an auth error")
    void unauthorized() {
        assertTrue(GoogleApiErrors.isAuthError(ex(401, null)));
    }

    @Test
    @DisplayName("403 without a quota reason (revoked / insufficient permission) is an auth error")
    void forbidden() {
        assertTrue(GoogleApiErrors.isAuthError(ex(403, "insufficientPermissions")));
        assertTrue(GoogleApiErrors.isAuthError(ex(403, null)));
    }

    @Test
    @DisplayName("403 rate-limit / quota errors are temporary and must NOT ask the user to reconnect")
    void quotaIsNotAuth() {
        assertFalse(GoogleApiErrors.isAuthError(ex(403, "rateLimitExceeded")));
        assertFalse(GoogleApiErrors.isAuthError(ex(403, "userRateLimitExceeded")));
        assertFalse(GoogleApiErrors.isAuthError(ex(403, "quotaExceeded")));
    }

    @Test
    @DisplayName("other statuses and wrapped causes")
    void others() {
        assertFalse(GoogleApiErrors.isAuthError(ex(500, null)));
        assertFalse(GoogleApiErrors.isAuthError(new RuntimeException("x")));
        assertTrue(GoogleApiErrors.isAuthError(new RuntimeException("wrapped", ex(401, null))));
        assertFalse(GoogleApiErrors.isAuthError(null));
    }
}

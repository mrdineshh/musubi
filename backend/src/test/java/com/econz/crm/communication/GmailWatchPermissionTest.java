package com.econz.crm.communication;

import com.google.api.client.googleapis.json.GoogleJsonError;
import com.google.api.client.googleapis.json.GoogleJsonResponseException;
import com.google.api.client.http.HttpHeaders;
import com.google.api.client.http.HttpResponseException;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** A missing Gmail permission asks the person to reconnect; other refusals stay errors. */
class GmailWatchPermissionTest {

    private static GoogleJsonResponseException refusal(int status, String reason) {
        GoogleJsonError.ErrorInfo info = new GoogleJsonError.ErrorInfo();
        info.setReason(reason);
        GoogleJsonError details = new GoogleJsonError();
        details.setErrors(List.of(info));
        return new GoogleJsonResponseException(
                new HttpResponseException.Builder(status, "Forbidden", new HttpHeaders()), details);
    }

    @Test
    void onlyAMissingPermissionCounts() {
        assertTrue(GmailWatchController.missingPermission(refusal(403, "insufficientPermissions")));
        assertFalse(GmailWatchController.missingPermission(refusal(403, "rateLimitExceeded")));
        assertFalse(GmailWatchController.missingPermission(refusal(500, "insufficientPermissions")));
        assertFalse(GmailWatchController.missingPermission(
                new GoogleJsonResponseException(new HttpResponseException.Builder(403, "Forbidden", new HttpHeaders()), null)));
    }
}

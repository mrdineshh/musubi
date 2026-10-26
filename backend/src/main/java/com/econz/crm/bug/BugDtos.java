package com.econz.crm.bug;

import java.time.LocalDateTime;
import java.util.UUID;

/** Request and response shapes of the bug reporting API. */
public final class BugDtos {

    private BugDtos() {}

    /** @param screenshot optional image as a data URL (data:image/png;base64,...) */
    public record ReportRequest(String description, String pageUrl, String screenshot) {}

    public record StatusRequest(BugStatus status, String note) {}

    public record BugView(
            UUID id,
            String description,
            String pageUrl,
            BugStatus status,
            UUID reporterId,
            String reporterName,
            String reporterEmail,
            boolean hasScreenshot,
            String userAgent,
            LocalDateTime createdAt,
            String resolvedByName,
            LocalDateTime resolvedAt,
            String resolutionNote) {}

    public record Summary(long open, long completed, long total) {}

    public record Screenshot(String contentType, byte[] data) {}
}

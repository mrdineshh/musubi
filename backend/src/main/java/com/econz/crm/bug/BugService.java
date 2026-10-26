package com.econz.crm.bug;

import com.econz.crm.audit.AuditLogService;
import com.econz.crm.bug.BugDtos.BugView;
import com.econz.crm.bug.BugDtos.ReportRequest;
import com.econz.crm.bug.BugDtos.Screenshot;
import com.econz.crm.bug.BugDtos.Summary;
import com.econz.crm.common.exception.ResourceNotFoundException;
import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.Base64;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

/**
 * Bug reports: anyone signed in can file one (with an optional screenshot); people with bug.manage read them and mark
 * them completed. Screenshots are stored in the database after checking that the bytes really are the image type
 * claimed, so a stored file can never be anything but a picture.
 */
@Service
@RequiredArgsConstructor
public class BugService {

    static final int MAX_DESCRIPTION = 4000;
    static final int MAX_SCREENSHOT_BYTES = 2 * 1024 * 1024;
    static final int MAX_REPORTS_PER_HOUR = 10;
    private static final int MAX_NOTE = 1000;
    private static final Map<String, String> TYPES = Map.of(
            "image/jpeg", "jpeg", "image/png", "png", "image/webp", "webp", "image/gif", "gif");

    private final BugReportRepository reports;
    private final BugReportScreenshotRepository screenshots;
    private final AuditLogService auditLog;

    @Transactional
    public BugView report(User user, ReportRequest req, String userAgent) {
        String description = req == null || req.description() == null ? "" : req.description().trim();
        if (description.isEmpty()) throw new IllegalArgumentException("Describe the issue so the team can look into it.");
        if (description.length() > MAX_DESCRIPTION) {
            throw new IllegalArgumentException("The description is too long (up to " + MAX_DESCRIPTION + " characters).");
        }
        if (reports.countByReporterIdAndCreatedAtAfter(user.getId(), LocalDateTime.now(ZoneOffset.UTC).minusHours(1)) >= MAX_REPORTS_PER_HOUR) {
            throw new IllegalArgumentException("You have sent several reports in the last hour. Please try again later.");
        }
        Screenshot image = req.screenshot() == null || req.screenshot().isBlank() ? null : decode(req.screenshot());

        BugReport b = new BugReport();
        b.setReporterId(user.getId());
        b.setReporterName(user.getDisplayName());
        b.setReporterEmail(user.getEmail());
        b.setDescription(description);
        b.setPageUrl(cut(req.pageUrl(), 1000));
        b.setUserAgent(cut(userAgent, 500));
        b.setHasScreenshot(image != null);
        BugReport saved = reports.save(b);
        if (image != null) screenshots.save(new BugReportScreenshot(saved.getId(), image.contentType(), image.data()));

        auditLog.log(user, "BUG_REPORTED", "BUG", saved.getId(),
                "Reported a bug" + (saved.getPageUrl() == null ? "" : " on " + saved.getPageUrl()), null, null, null);
        return view(saved);
    }

    @Transactional(readOnly = true)
    public Page<BugView> list(BugStatus status, String search, Pageable pageable) {
        String q = search == null || search.isBlank() ? null : search.trim();
        return reports.search(status, q, pageable).map(BugService::view);
    }

    @Transactional(readOnly = true)
    public Summary summary() {
        long open = reports.countByStatus(BugStatus.OPEN);
        long done = reports.countByStatus(BugStatus.COMPLETED);
        return new Summary(open, done, open + done);
    }

    @Transactional(readOnly = true)
    public Screenshot screenshot(UUID id) {
        BugReportScreenshot s = screenshots.findById(id).orElseThrow(() -> ResourceNotFoundException.of("Screenshot", "id", id));
        return new Screenshot(s.getContentType(), s.getData());
    }

    @Transactional
    public BugView setStatus(UUID id, BugStatus status, String note, User user) {
        if (status == null) throw new IllegalArgumentException("Choose a status.");
        BugReport b = find(id);
        BugStatus before = b.getStatus();
        b.setStatus(status);
        if (status == BugStatus.COMPLETED) {
            b.setResolvedBy(user.getId());
            b.setResolvedByName(user.getDisplayName());
            b.setResolvedAt(LocalDateTime.now(ZoneOffset.UTC));
            b.setResolutionNote(cut(note, MAX_NOTE));
        } else {
            b.setResolvedBy(null);
            b.setResolvedByName(null);
            b.setResolvedAt(null);
            b.setResolutionNote(null);
        }
        BugReport saved = reports.save(b);
        if (before != status) {
            auditLog.log(user, "BUG_STATUS_CHANGED", "BUG", id, "Bug marked " + status, before, status, null);
        }
        return view(saved);
    }

    @Transactional
    public void delete(UUID id, User user) {
        BugReport b = find(id);
        reports.delete(b);
        auditLog.log(user, "BUG_DELETED", "BUG", id, "Deleted a bug report", null, null, null);
    }

    private BugReport find(UUID id) {
        return reports.findById(id).orElseThrow(() -> ResourceNotFoundException.of("Bug report", "id", id));
    }

    static BugView view(BugReport b) {
        return new BugView(b.getId(), b.getDescription(), b.getPageUrl(), b.getStatus(), b.getReporterId(), b.getReporterName(),
                b.getReporterEmail(), b.isHasScreenshot(), b.getUserAgent(), b.getCreatedAt(), b.getResolvedByName(),
                b.getResolvedAt(), b.getResolutionNote());
    }

    /** Accepts data:image/(jpeg|png|webp|gif);base64,... and checks size and the real file signature. */
    static Screenshot decode(String dataUrl) {
        String s = dataUrl.trim();
        int comma = s.indexOf(',');
        if (!s.startsWith("data:") || comma < 0 || !s.substring(0, comma).toLowerCase(Locale.ROOT).endsWith(";base64")) {
            throw new IllegalArgumentException("The screenshot could not be read. Use a JPEG, PNG, WebP or GIF image.");
        }
        String type = s.substring(5, comma - ";base64".length()).trim().toLowerCase(Locale.ROOT);
        if (type.equals("image/jpg")) type = "image/jpeg";
        if (!TYPES.containsKey(type)) {
            throw new IllegalArgumentException("The screenshot must be a JPEG, PNG, WebP or GIF image.");
        }
        // Reject before decoding: base64 is about 4/3 the size of the bytes.
        if (s.length() - comma > MAX_SCREENSHOT_BYTES * 4L / 3 + 16) {
            throw new IllegalArgumentException("The screenshot is too large (up to 2 MB).");
        }
        byte[] bytes;
        try {
            bytes = Base64.getDecoder().decode(s.substring(comma + 1));
        } catch (IllegalArgumentException e) {
            throw new IllegalArgumentException("The screenshot could not be read. Use a JPEG, PNG, WebP or GIF image.");
        }
        if (bytes.length == 0 || bytes.length > MAX_SCREENSHOT_BYTES) {
            throw new IllegalArgumentException("The screenshot is too large (up to 2 MB).");
        }
        if (!matchesSignature(type, bytes)) {
            throw new IllegalArgumentException("The file is not a real " + TYPES.get(type).toUpperCase(Locale.ROOT) + " image.");
        }
        return new Screenshot(type, bytes);
    }

    private static boolean matchesSignature(String type, byte[] b) {
        return switch (type) {
            case "image/png" -> b.length > 8 && (b[0] & 0xFF) == 0x89 && b[1] == 'P' && b[2] == 'N' && b[3] == 'G';
            case "image/jpeg" -> b.length > 3 && (b[0] & 0xFF) == 0xFF && (b[1] & 0xFF) == 0xD8 && (b[2] & 0xFF) == 0xFF;
            case "image/gif" -> b.length > 6 && b[0] == 'G' && b[1] == 'I' && b[2] == 'F' && b[3] == '8';
            case "image/webp" -> b.length > 12 && b[0] == 'R' && b[1] == 'I' && b[2] == 'F' && b[3] == 'F'
                    && b[8] == 'W' && b[9] == 'E' && b[10] == 'B' && b[11] == 'P';
            default -> false;
        };
    }

    private static String cut(String s, int max) {
        if (s == null) return null;
        String t = s.trim();
        if (t.isEmpty()) return null;
        return t.length() <= max ? t : t.substring(0, max);
    }
}

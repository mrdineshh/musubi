package com.econz.crm.bug;

import com.econz.crm.audit.AuditLogService;
import com.econz.crm.bug.BugDtos.BugView;
import com.econz.crm.bug.BugDtos.ReportRequest;
import com.econz.crm.common.exception.ResourceNotFoundException;
import com.econz.crm.user.User;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.util.Base64;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class BugServiceTest {

    private BugReportRepository reports;
    private BugReportScreenshotRepository screenshots;
    private AuditLogService audit;
    private BugService service;
    private final User user = User.builder().id(UUID.randomUUID()).name("Asha Rao").email("asha@x.com").build();

    /** The first bytes of a real PNG: enough for the signature check. */
    private static final byte[] PNG = {(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0};

    private static String dataUrl(String type, byte[] bytes) {
        return "data:" + type + ";base64," + Base64.getEncoder().encodeToString(bytes);
    }

    @BeforeEach
    void setUp() {
        reports = mock(BugReportRepository.class);
        screenshots = mock(BugReportScreenshotRepository.class);
        audit = mock(AuditLogService.class);
        service = new BugService(reports, screenshots, audit);
        when(reports.save(any(BugReport.class))).thenAnswer(i -> {
            BugReport b = i.getArgument(0);
            if (b.getId() == null) b.setId(UUID.randomUUID());
            return b;
        });
    }

    @Test
    void aReportIsStoredOpenWithTheReporterAndThePage() {
        BugView v = service.report(user, new ReportRequest("  The save button does nothing  ", "/deals/123", null), "Mozilla/5.0");
        assertEquals(BugStatus.OPEN, v.status());
        assertEquals("The save button does nothing", v.description());
        assertEquals("Asha Rao", v.reporterName());
        assertEquals("asha@x.com", v.reporterEmail());
        assertEquals("/deals/123", v.pageUrl());
        assertFalse(v.hasScreenshot());
        verify(screenshots, never()).save(any());
        verify(audit).log(eq(user), eq("BUG_REPORTED"), eq("BUG"), any(), anyString(), any(), any(), any());
    }

    @Test
    void aDescriptionIsRequiredAndBounded() {
        assertThrows(IllegalArgumentException.class, () -> service.report(user, new ReportRequest("   ", "/x", null), null));
        assertThrows(IllegalArgumentException.class, () -> service.report(user, new ReportRequest(null, "/x", null), null));
        assertThrows(IllegalArgumentException.class,
                () -> service.report(user, new ReportRequest("x".repeat(BugService.MAX_DESCRIPTION + 1), "/x", null), null));
    }

    @Test
    void aValidScreenshotIsStoredWithItsType() {
        BugView v = service.report(user, new ReportRequest("Broken layout", "/x", dataUrl("image/png", PNG)), null);
        assertTrue(v.hasScreenshot());
        ArgumentCaptor<BugReportScreenshot> saved = ArgumentCaptor.forClass(BugReportScreenshot.class);
        verify(screenshots).save(saved.capture());
        assertEquals("image/png", saved.getValue().getContentType());
        assertArrayEquals(PNG, saved.getValue().getData());
    }

    @Test
    void onlyRealImagesAreAccepted() {
        // Declared as PNG but not a PNG (for example a script renamed to .png).
        assertThrows(IllegalArgumentException.class,
                () -> BugService.decode(dataUrl("image/png", "<script>alert(1)</script>".getBytes())));
        // An image type the feature does not allow.
        assertThrows(IllegalArgumentException.class, () -> BugService.decode(dataUrl("image/svg+xml", PNG)));
        assertThrows(IllegalArgumentException.class, () -> BugService.decode(dataUrl("text/html", PNG)));
        // Not a data URL, or not base64.
        assertThrows(IllegalArgumentException.class, () -> BugService.decode("https://example.com/a.png"));
        assertThrows(IllegalArgumentException.class, () -> BugService.decode("data:image/png;base64,@@@"));
        // jpg is accepted as jpeg.
        byte[] jpeg = {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, (byte) 0xE0, 0, 0};
        assertEquals("image/jpeg", BugService.decode(dataUrl("image/jpg", jpeg)).contentType());
    }

    @Test
    void aScreenshotOverTwoMegabytesIsRejected() {
        byte[] big = new byte[BugService.MAX_SCREENSHOT_BYTES + 1];
        System.arraycopy(PNG, 0, big, 0, PNG.length);
        assertThrows(IllegalArgumentException.class, () -> BugService.decode(dataUrl("image/png", big)));
    }

    @Test
    void tooManyReportsInAnHourAreRefused() {
        when(reports.countByReporterIdAndCreatedAtAfter(eq(user.getId()), any())).thenReturn((long) BugService.MAX_REPORTS_PER_HOUR);
        assertThrows(IllegalArgumentException.class, () -> service.report(user, new ReportRequest("Another one", "/x", null), null));
        verify(reports, never()).save(any());
    }

    @Test
    void markingCompletedRecordsWhoAndWhenAndReopeningClearsIt() {
        BugReport b = new BugReport();
        b.setId(UUID.randomUUID());
        b.setDescription("d");
        when(reports.findById(b.getId())).thenReturn(Optional.of(b));
        User dev = User.builder().id(UUID.randomUUID()).name("Dev").email("dev@x.com").build();

        BugView done = service.setStatus(b.getId(), BugStatus.COMPLETED, "  Fixed in release 12  ", dev);
        assertEquals(BugStatus.COMPLETED, done.status());
        assertEquals("Dev", done.resolvedByName());
        assertNotNull(done.resolvedAt());
        assertEquals("Fixed in release 12", done.resolutionNote());
        verify(audit).log(eq(dev), eq("BUG_STATUS_CHANGED"), eq("BUG"), eq(b.getId()), anyString(), any(), any(), any());

        BugView reopened = service.setStatus(b.getId(), BugStatus.OPEN, null, dev);
        assertEquals(BugStatus.OPEN, reopened.status());
        assertNull(reopened.resolvedByName());
        assertNull(reopened.resolvedAt());
        assertNull(reopened.resolutionNote());
    }

    @Test
    void anUnknownReportIsNotFound() {
        UUID id = UUID.randomUUID();
        when(reports.findById(id)).thenReturn(Optional.empty());
        assertThrows(ResourceNotFoundException.class, () -> service.setStatus(id, BugStatus.COMPLETED, null, user));
        assertThrows(ResourceNotFoundException.class, () -> service.delete(id, user));
    }

    @Test
    void summaryCountsOpenAndCompleted() {
        when(reports.countByStatus(BugStatus.OPEN)).thenReturn(3L);
        when(reports.countByStatus(BugStatus.COMPLETED)).thenReturn(7L);
        BugDtos.Summary s = service.summary();
        assertEquals(3, s.open());
        assertEquals(7, s.completed());
        assertEquals(10, s.total());
    }
}

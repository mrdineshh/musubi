package com.econz.crm.campaign;

import com.econz.crm.campaign.CampaignDtos.AttachmentUpload;
import com.econz.crm.campaign.CampaignDtos.AttachmentView;
import com.econz.crm.common.exception.ForbiddenException;
import com.econz.crm.common.exception.ResourceNotFoundException;
import com.econz.crm.communication.dto.EmailAttachmentDto;
import com.econz.crm.user.User;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.util.Base64;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

/** Files attached to a campaign email: what is accepted, what is refused and why, and what a send carries. */
class CampaignAttachmentTest {

    private CampaignService campaigns;
    private CampaignEmailRepository emails;
    private CampaignEmailAttachmentRepository attachments;
    private CampaignAttachmentService service;
    private final User owner = User.builder().id(UUID.randomUUID()).name("Owner").email("o@x.com").build();
    private final UUID campaignId = UUID.randomUUID();
    private final UUID emailId = UUID.randomUUID();

    @BeforeEach
    void setUp() {
        campaigns = mock(CampaignService.class);
        emails = mock(CampaignEmailRepository.class);
        attachments = mock(CampaignEmailAttachmentRepository.class);
        service = new CampaignAttachmentService(campaigns, emails, attachments);
        when(emails.findByIdAndCampaignId(emailId, campaignId)).thenReturn(Optional.of(new CampaignEmail()));
        when(attachments.countByCampaignEmailId(emailId)).thenReturn(0L);
        when(attachments.totalBytes(emailId)).thenReturn(0L);
        when(attachments.save(any(CampaignEmailAttachment.class))).thenAnswer(i -> {
            CampaignEmailAttachment a = i.getArgument(0);
            a.setId(UUID.randomUUID());
            return a;
        });
    }

    private static String b64(int bytes) {
        return Base64.getEncoder().encodeToString(new byte[bytes]);
    }

    private static String b64(String text) {
        return Base64.getEncoder().encodeToString(text.getBytes());
    }

    private AttachmentView add(String name, String type, String data) {
        return service.add(campaignId, emailId, new AttachmentUpload(name, type, data), owner);
    }

    // ─── Adding ────────────────────────────────────────────────────────────────

    @Test
    void aFileIsStoredWithItsNameTypeAndSize() {
        AttachmentView v = add("Brochure.pdf", "application/pdf", b64("%PDF-1.4 hello"));

        assertEquals("Brochure.pdf", v.fileName());
        assertEquals("application/pdf", v.contentType());
        assertEquals("%PDF-1.4 hello".length(), v.sizeBytes());
        ArgumentCaptor<CampaignEmailAttachment> saved = ArgumentCaptor.forClass(CampaignEmailAttachment.class);
        verify(attachments).save(saved.capture());
        assertEquals(emailId, saved.getValue().getCampaignEmailId());
        assertArrayEquals("%PDF-1.4 hello".getBytes(), saved.getValue().getData());
        assertEquals(owner.getId(), saved.getValue().getCreatedBy());
    }

    @Test
    void aDataUrlPrefixIsTolerated() {
        AttachmentView v = add("a.txt", "text/plain", "data:text/plain;base64," + b64("hi"));
        assertEquals(2, v.sizeBytes());
    }

    @Test
    void theFileNameIsMadeSafe() {
        assertEquals("secret.pdf", CampaignAttachmentService.cleanName("C:\\Users\\me\\Documents\\secret.pdf"));
        assertEquals("passwd", CampaignAttachmentService.cleanName("../../etc/passwd"));
        assertEquals("a_b_c.txt", CampaignAttachmentService.cleanName("a\"b<c.txt"));
        assertEquals("one two.txt", CampaignAttachmentService.cleanName("one\r\n\ttwo.txt"));
        assertEquals("attachment", CampaignAttachmentService.cleanName("  "));
        assertEquals("attachment", CampaignAttachmentService.cleanName(".."));
        assertEquals("attachment", CampaignAttachmentService.cleanName(null));
        String longName = "x".repeat(300) + ".pdf";
        String cleaned = CampaignAttachmentService.cleanName(longName);
        assertEquals(CampaignAttachmentService.MAX_NAME_CHARS, cleaned.length());
        assertTrue(cleaned.endsWith(".pdf"), "the extension survives shortening");
    }

    @Test
    void theTypeComesFromTheBrowserWhenItIsSensibleAndFromTheExtensionWhenNot() {
        assertEquals("image/png", CampaignAttachmentService.contentType("IMAGE/PNG; charset=binary", "x.png"));
        assertEquals("application/pdf", CampaignAttachmentService.contentType("", "offer.PDF"));
        assertEquals("application/pdf", CampaignAttachmentService.contentType("not a type", "offer.pdf"));
        assertEquals("application/octet-stream", CampaignAttachmentService.contentType(null, "data.xyz"));
        assertEquals("application/octet-stream", CampaignAttachmentService.contentType("a/b\r\nX-Evil: 1", "data"));
    }

    // ─── Refusing ──────────────────────────────────────────────────────────────

    @Test
    void theKindsOfFileGmailBlocksAreRefusedWithAReason() {
        for (String name : List.of("setup.exe", "run.BAT", "macro.js", "install.msi", "x.scr", "script.ps1", "a.vbs", "tool.jar", "disk.iso")) {
            IllegalArgumentException e = assertThrows(IllegalArgumentException.class,
                    () -> add(name, "application/octet-stream", b64("x")), name);
            assertTrue(e.getMessage().contains("Gmail does not accept"), e.getMessage());
        }
        verify(attachments, never()).save(any());
        assertDoesNotThrow(() -> add("report.xlsx", null, b64("x")));
    }

    @Test
    void anEmptyOrUnreadableFileIsRefused() {
        assertThrows(IllegalArgumentException.class, () -> add("a.txt", "text/plain", ""));
        assertThrows(IllegalArgumentException.class, () -> add("a.txt", "text/plain", null));
        assertThrows(IllegalArgumentException.class, () -> add("a.txt", "text/plain", "not base64 !!!"));
        assertThrows(IllegalArgumentException.class, () -> service.add(campaignId, emailId, null, owner));
        verify(attachments, never()).save(any());
    }

    @Test
    void aFileOverTheSizeLimitIsRefused() {
        int over = (int) CampaignAttachmentService.MAX_FILE_BYTES + 1;
        IllegalArgumentException e = assertThrows(IllegalArgumentException.class, () -> add("big.pdf", "application/pdf", b64(over)));
        assertTrue(e.getMessage().contains("larger than 10 MB"), e.getMessage());
        assertDoesNotThrow(() -> add("max.pdf", "application/pdf", b64((int) CampaignAttachmentService.MAX_FILE_BYTES)));
    }

    @Test
    void anEmailCarriesAtMostTenFilesAndFifteenMegabytes() {
        when(attachments.countByCampaignEmailId(emailId)).thenReturn((long) CampaignAttachmentService.MAX_FILES);
        IllegalArgumentException many = assertThrows(IllegalArgumentException.class, () -> add("a.pdf", "application/pdf", b64("x")));
        assertTrue(many.getMessage().contains("at most 10 files"));

        when(attachments.countByCampaignEmailId(emailId)).thenReturn(2L);
        when(attachments.totalBytes(emailId)).thenReturn(CampaignAttachmentService.MAX_TOTAL_BYTES - 5);
        IllegalArgumentException total = assertThrows(IllegalArgumentException.class, () -> add("a.pdf", "application/pdf", b64(6)));
        assertTrue(total.getMessage().contains("15 MB"));
        assertDoesNotThrow(() -> add("a.pdf", "application/pdf", b64(5)));
    }

    @Test
    void onlyAnEditableCampaignOfTheOwnerMayChangeItsFiles() {
        when(campaigns.findForEdit(campaignId, owner)).thenThrow(new ForbiddenException("Only the owner."));
        assertThrows(ForbiddenException.class, () -> add("a.pdf", "application/pdf", b64("x")));
        assertThrows(ForbiddenException.class, () -> service.remove(campaignId, emailId, UUID.randomUUID(), owner));
        verify(attachments, never()).save(any());
        verify(attachments, never()).deleteOne(any(), any());
    }

    @Test
    void anEmailOfAnotherCampaignIsNotFound() {
        UUID foreign = UUID.randomUUID();
        when(emails.findByIdAndCampaignId(foreign, campaignId)).thenReturn(Optional.empty());
        assertThrows(ResourceNotFoundException.class,
                () -> service.add(campaignId, foreign, new AttachmentUpload("a.pdf", "application/pdf", b64("x")), owner));
        assertThrows(ResourceNotFoundException.class, () -> service.remove(campaignId, foreign, UUID.randomUUID(), owner));
    }

    // ─── Removing and sending ──────────────────────────────────────────────────

    @Test
    void removingDeletesOnlyThatFileOfThatEmailAndRepeatingItIsHarmless() {
        UUID file = UUID.randomUUID();
        service.remove(campaignId, emailId, file, owner);
        service.remove(campaignId, emailId, file, owner);
        verify(attachments, times(2)).deleteOne(file, emailId);
    }

    @Test
    void whatASendCarriesIsTheFilesAsBase64InTheOrderTheyWereAdded() {
        CampaignEmailAttachment a = new CampaignEmailAttachment();
        a.setFileName("one.txt");
        a.setContentType("text/plain");
        a.setData("hello".getBytes());
        a.setSizeBytes(5);
        CampaignEmailAttachment b = new CampaignEmailAttachment();
        b.setFileName("two.pdf");
        b.setContentType("application/pdf");
        b.setData(new byte[]{1, 2, 3});
        b.setSizeBytes(3);
        when(attachments.findByCampaignEmailIdOrderByCreatedAtAscIdAsc(emailId)).thenReturn(List.of(a, b));

        List<EmailAttachmentDto> out = service.forSending(emailId);

        assertEquals(2, out.size());
        assertEquals("one.txt", out.get(0).getFilename());
        assertEquals("text/plain", out.get(0).getContentType());
        assertEquals(b64("hello"), out.get(0).getDataBase64());
        assertEquals(5L, out.get(0).getSize());
        assertEquals("two.pdf", out.get(1).getFilename());
        assertEquals(Base64.getEncoder().encodeToString(new byte[]{1, 2, 3}), out.get(1).getDataBase64());
    }

    @Test
    void anEmailWithNoFilesSendsNone() {
        when(attachments.findByCampaignEmailIdOrderByCreatedAtAscIdAsc(eq(emailId))).thenReturn(List.of());
        assertTrue(service.forSending(emailId).isEmpty());
    }
}

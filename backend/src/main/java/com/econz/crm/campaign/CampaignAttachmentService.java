package com.econz.crm.campaign;

import com.econz.crm.campaign.CampaignDtos.AttachmentUpload;
import com.econz.crm.campaign.CampaignDtos.AttachmentView;
import com.econz.crm.common.exception.ResourceNotFoundException;
import com.econz.crm.communication.dto.EmailAttachmentDto;
import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;
import java.util.regex.Pattern;

/**
 * Files attached to a campaign email. Every send of the email carries them.
 *
 * The limits keep a send inside what Gmail accepts (25 MB for the whole message, and base64 makes files a third
 * bigger) and what a server instance can hold while sending: 10 files, 10 MB each, 15 MB together. The kinds of file
 * Gmail refuses outright (programs, scripts, installers) are refused here too, with a reason, instead of failing at
 * send time for every recipient.
 */
@Service
@RequiredArgsConstructor
public class CampaignAttachmentService {

    static final int MAX_FILES = 10;
    static final long MAX_FILE_BYTES = 10L * 1024 * 1024;
    static final long MAX_TOTAL_BYTES = 15L * 1024 * 1024;
    static final int MAX_NAME_CHARS = 150;

    /** The extensions Gmail blocks on sight; it also looks inside archives, which cannot be checked here. */
    static final Set<String> BLOCKED = Set.of(
            "ade", "adp", "apk", "appx", "appxbundle", "bat", "cab", "chm", "cmd", "com", "cpl", "dll", "dmg", "ex",
            "ex_", "exe", "hta", "ins", "isp", "iso", "jar", "js", "jse", "lib", "lnk", "mde", "msc", "msi", "msix",
            "msixbundle", "msp", "mst", "nsh", "pif", "ps1", "scr", "sct", "shb", "sys", "vb", "vbe", "vbs", "vxd",
            "wsc", "wsf", "wsh");

    private static final Map<String, String> TYPES = Map.ofEntries(
            Map.entry("pdf", "application/pdf"), Map.entry("png", "image/png"), Map.entry("jpg", "image/jpeg"),
            Map.entry("jpeg", "image/jpeg"), Map.entry("gif", "image/gif"), Map.entry("webp", "image/webp"),
            Map.entry("txt", "text/plain"), Map.entry("csv", "text/csv"), Map.entry("zip", "application/zip"),
            Map.entry("doc", "application/msword"),
            Map.entry("docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
            Map.entry("xls", "application/vnd.ms-excel"),
            Map.entry("xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"),
            Map.entry("ppt", "application/vnd.ms-powerpoint"),
            Map.entry("pptx", "application/vnd.openxmlformats-officedocument.presentationml.presentation"),
            Map.entry("ics", "text/calendar"), Map.entry("mp3", "audio/mpeg"), Map.entry("mp4", "video/mp4"));

    private static final Pattern MEDIA_TYPE = Pattern.compile("^[a-z0-9][a-z0-9!#$&^_.+-]*/[a-z0-9][a-z0-9!#$&^_.+-]*$");

    private final CampaignService campaigns;
    private final CampaignEmailRepository emails;
    private final CampaignEmailAttachmentRepository attachments;

    // ─── Add and remove ────────────────────────────────────────────────────────

    @Transactional
    public AttachmentView add(UUID campaignId, UUID emailId, AttachmentUpload upload, User user) {
        campaigns.findForEdit(campaignId, user);
        requireEmail(campaignId, emailId);
        if (upload == null) throw new IllegalArgumentException("Choose a file to attach.");

        String name = cleanName(upload.fileName());
        String blocked = blockedReason(name);
        if (blocked != null) throw new IllegalArgumentException(blocked);
        byte[] bytes = decode(upload.dataBase64(), name);
        if (bytes.length == 0) throw new IllegalArgumentException("\"" + name + "\" is empty.");
        if (bytes.length > MAX_FILE_BYTES) {
            throw new IllegalArgumentException("\"" + name + "\" is larger than " + megabytes(MAX_FILE_BYTES) + " MB.");
        }
        if (attachments.countByCampaignEmailId(emailId) >= MAX_FILES) {
            throw new IllegalArgumentException("An email can carry at most " + MAX_FILES + " files.");
        }
        if (attachments.totalBytes(emailId) + bytes.length > MAX_TOTAL_BYTES) {
            throw new IllegalArgumentException("The files of an email can total at most " + megabytes(MAX_TOTAL_BYTES)
                    + " MB, so Gmail will accept the message. Remove a file first.");
        }

        CampaignEmailAttachment a = new CampaignEmailAttachment();
        a.setCampaignEmailId(emailId);
        a.setFileName(name);
        a.setContentType(contentType(upload.contentType(), name));
        a.setSizeBytes(bytes.length);
        a.setData(bytes);
        a.setCreatedBy(user.getId());
        CampaignEmailAttachment saved = attachments.save(a);
        return new AttachmentView(saved.getId(), saved.getFileName(), saved.getContentType(), saved.getSizeBytes());
    }

    /** Removing a file that is already gone (a double click, a second tab) is not an error. */
    @Transactional
    public void remove(UUID campaignId, UUID emailId, UUID attachmentId, User user) {
        campaigns.findForEdit(campaignId, user);
        requireEmail(campaignId, emailId);
        attachments.deleteOne(attachmentId, emailId);
    }

    // ─── Reading ───────────────────────────────────────────────────────────────

    /** The files of an email as the mail sender wants them, bytes included. */
    @Transactional(readOnly = true)
    public List<EmailAttachmentDto> forSending(UUID emailId) {
        List<EmailAttachmentDto> out = new ArrayList<>();
        for (CampaignEmailAttachment a : attachments.findByCampaignEmailIdOrderByCreatedAtAscIdAsc(emailId)) {
            out.add(EmailAttachmentDto.builder()
                    .filename(a.getFileName())
                    .contentType(a.getContentType())
                    .dataBase64(Base64.getEncoder().encodeToString(a.getData()))
                    .size(a.getSizeBytes())
                    .build());
        }
        return out;
    }

    private void requireEmail(UUID campaignId, UUID emailId) {
        emails.findByIdAndCampaignId(emailId, campaignId)
                .orElseThrow(() -> ResourceNotFoundException.of("Campaign email", "id", emailId));
    }

    // ─── Rules ─────────────────────────────────────────────────────────────────

    /** A file name safe to put in a message: no folders, no control characters, not too long, never empty. */
    static String cleanName(String raw) {
        String n = raw == null ? "" : raw;
        n = n.substring(Math.max(n.lastIndexOf('/'), n.lastIndexOf('\\')) + 1);
        n = n.replaceAll("\\p{Cntrl}", " ").replaceAll("[\"<>|:*?]", "_").replaceAll("\\s+", " ").trim();
        if (n.isEmpty() || n.equals(".") || n.equals("..")) return "attachment";
        if (n.length() > MAX_NAME_CHARS) {
            int dot = n.lastIndexOf('.');
            String ext = dot > 0 && n.length() - dot <= 12 ? n.substring(dot) : "";
            n = n.substring(0, MAX_NAME_CHARS - ext.length()) + ext;
        }
        return n;
    }

    /** Why Gmail would refuse this kind of file, or null when it is fine. */
    static String blockedReason(String fileName) {
        String ext = extension(fileName);
        if (BLOCKED.contains(ext)) {
            return "Gmail does not accept ." + ext + " files (programs and scripts), so recipients would never get this "
                    + "email. A zip does not help, because Gmail looks inside archives. Share it as a link instead.";
        }
        return null;
    }

    static String extension(String fileName) {
        int dot = fileName.lastIndexOf('.');
        return dot < 0 ? "" : fileName.substring(dot + 1).toLowerCase(Locale.ROOT);
    }

    /** The type the browser reported when it is well formed, otherwise one worked out from the extension. */
    static String contentType(String reported, String fileName) {
        String t = reported == null ? "" : reported.trim().toLowerCase(Locale.ROOT);
        int semi = t.indexOf(';');
        if (semi >= 0) t = t.substring(0, semi).trim();
        if (t.length() <= 100 && MEDIA_TYPE.matcher(t).matches()) return t;
        return TYPES.getOrDefault(extension(fileName), "application/octet-stream");
    }

    static byte[] decode(String dataBase64, String name) {
        String raw = dataBase64 == null ? "" : dataBase64.trim();
        int comma = raw.indexOf(',');
        if (raw.startsWith("data:") && comma > 0) raw = raw.substring(comma + 1);
        raw = raw.replaceAll("\\s+", "");
        if (raw.isEmpty()) throw new IllegalArgumentException("\"" + name + "\" is empty.");
        try {
            return Base64.getDecoder().decode(raw);
        } catch (IllegalArgumentException e) {
            throw new IllegalArgumentException("\"" + name + "\" could not be read. Choose the file again.");
        }
    }

    private static String megabytes(long bytes) {
        return String.valueOf(bytes / (1024 * 1024));
    }
}

package com.econz.crm.communication;

import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Pulls images embedded as data: URLs out of an email's HTML so they can be sent as inline MIME parts
 * ({@code <img src="cid:...">}). Gmail, Outlook and most clients do not display data: images in received mail,
 * so a pasted screenshot would otherwise arrive as an empty box.
 */
record InlineImages(String html, List<Image> images) {

    record Image(String cid, String contentType, byte[] bytes, String fileName) {}

    /** src="data:image/png;base64,...." (single or double quotes). */
    private static final Pattern DATA_IMG = Pattern.compile(
            "src\\s*=\\s*([\"'])data:(image/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=\\s]+)\\1");

    /** At most this many inline images, and this many bytes in all; any beyond stay as they are. */
    private static final int MAX_IMAGES = 20;
    private static final long MAX_TOTAL_BYTES = 15L * 1024 * 1024;

    static InlineImages extract(String html) {
        if (html == null || !html.contains("data:image")) return new InlineImages(html, List.of());
        Matcher m = DATA_IMG.matcher(html);
        StringBuilder out = new StringBuilder();
        List<Image> images = new ArrayList<>();
        long total = 0;
        while (m.find()) {
            String replacement = m.group(0);
            if (images.size() < MAX_IMAGES) {
                try {
                    byte[] bytes = Base64.getMimeDecoder().decode(m.group(3));
                    if (bytes.length > 0 && total + bytes.length <= MAX_TOTAL_BYTES) {
                        total += bytes.length;
                        String type = m.group(2).toLowerCase();
                        int n = images.size() + 1;
                        String cid = "img" + n + "." + UUID.randomUUID() + "@econz-crm";
                        String ext = type.substring(type.indexOf('/') + 1).replace("jpeg", "jpg").replace("svg+xml", "svg");
                        images.add(new Image(cid, type, bytes, "image" + n + "." + ext));
                        replacement = "src=" + m.group(1) + "cid:" + cid + m.group(1);
                    }
                } catch (IllegalArgumentException ignored) {
                    // not valid base64: leave the image as it was
                }
            }
            m.appendReplacement(out, Matcher.quoteReplacement(replacement));
        }
        m.appendTail(out);
        return new InlineImages(out.toString(), images);
    }
}

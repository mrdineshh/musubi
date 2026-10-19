package com.econz.crm.communication;

import com.google.api.services.gmail.model.MessagePart;
import com.google.api.services.gmail.model.MessagePartBody;
import org.junit.jupiter.api.Test;

import java.lang.reflect.Method;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

/** An attached .htm / .txt file has a text MIME type but is an attachment, not the message body. */
class AttachedTextFileTest {

    private static MessagePart part(String mime, String filename, String attachmentId) {
        MessagePart p = new MessagePart().setMimeType(mime).setFilename(filename == null ? "" : filename);
        p.setBody(new MessagePartBody().setSize(120).setAttachmentId(attachmentId));
        return p;
    }

    private static String meta(MessagePart root) throws Exception {
        Method m = GmailService.class.getDeclaredMethod("buildAttachmentMetadataJson", MessagePart.class);
        m.setAccessible(true);
        return (String) m.invoke(null, root);
    }

    @Test
    void attachedHtmlAndTextFilesAreListed() throws Exception {
        MessagePart root = part("multipart/mixed", null, null)
                .setParts(List.of(part("text/plain", null, null),
                        part("text/html", "campaigns.htm", "ATT1"),
                        part("text/plain", "notes.txt", "ATT2")));
        String json = meta(root);
        assertNotNull(json);
        assertTrue(json.contains("campaigns.htm"));
        assertTrue(json.contains("notes.txt"));
    }

    @Test
    void messageBodyPartsAreNotListed() throws Exception {
        MessagePart root = part("multipart/alternative", null, null)
                .setParts(List.of(part("text/plain", null, null), part("text/html", null, null)));
        assertNull(meta(root));
    }
}

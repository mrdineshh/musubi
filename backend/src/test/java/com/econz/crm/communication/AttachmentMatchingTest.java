package com.econz.crm.communication;

import com.google.api.services.gmail.model.MessagePart;
import com.google.api.services.gmail.model.MessagePartBody;
import com.google.api.services.gmail.model.MessagePartHeader;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

/** Gmail attachment ids differ per mailbox, so the same attachment is found in another mailbox's copy by name/size/content-id. */
class AttachmentMatchingTest {

    private static MessagePart file(String name, int size, String attId, String contentId) {
        MessagePart p = new MessagePart().setFilename(name).setMimeType("application/pdf")
                .setBody(new MessagePartBody().setSize(size).setAttachmentId(attId));
        if (contentId != null) p.setHeaders(List.of(new MessagePartHeader().setName("Content-ID").setValue("<" + contentId + ">")));
        return p;
    }

    private static MessagePart root(MessagePart... parts) {
        return new MessagePart().setMimeType("multipart/mixed").setParts(List.of(parts));
    }

    @Test
    @DisplayName("matches by file name and size even though the attachment id is different")
    void byNameAndSize() {
        MessagePart a = file("quote.pdf", 1000, "mailboxB-1", null);
        MessagePart b = file("quote.pdf", 2000, "mailboxB-2", null);
        MessagePart found = GmailService.findPartByDescriptor(root(a, b), Map.of("name", "quote.pdf", "size", "2000"));
        assertSame(b, found);
    }

    @Test
    @DisplayName("content-id wins over the file name")
    void byContentId() {
        MessagePart a = file("image.png", 10, "x1", "cid-1");
        MessagePart b = file("image.png", 10, "x2", "cid-2");
        assertSame(b, GmailService.findPartByDescriptor(root(a, b),
                Map.of("name", "image.png", "size", "10", "contentId", "<cid-2>")));
    }

    @Test
    @DisplayName("falls back to the file name when sizes differ, and returns null when nothing matches")
    void fallbackAndMiss() {
        MessagePart a = file("terms.pdf", 123, "y1", null);
        assertSame(a, GmailService.findPartByDescriptor(root(a), Map.of("name", "terms.pdf", "size", "999")));
        assertNull(GmailService.findPartByDescriptor(root(a), Map.of("name", "other.pdf", "size", "123")));
    }
}

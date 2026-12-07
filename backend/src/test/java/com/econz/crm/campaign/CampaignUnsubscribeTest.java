package com.econz.crm.campaign;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.http.ResponseEntity;

import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/** The unsubscribe link works from the kept link record, also after its campaign was deleted. */
class CampaignUnsubscribeTest {

    private CampaignUnsubscribeLinkRepository links;
    private CampaignSendRepository sends;
    private EmailSuppressionRepository suppressions;
    private CampaignOptOutRecorder optOuts;
    private CampaignUnsubscribeController controller;

    @BeforeEach
    void setUp() {
        links = mock(CampaignUnsubscribeLinkRepository.class);
        sends = mock(CampaignSendRepository.class);
        suppressions = mock(EmailSuppressionRepository.class);
        optOuts = mock(CampaignOptOutRecorder.class);
        controller = new CampaignUnsubscribeController(links, sends, suppressions, optOuts);
    }

    @Test
    @DisplayName("a link whose campaign was deleted still shows the page and unsubscribes")
    void deletedCampaignLinkStillWorks() {
        when(links.findById("tok")).thenReturn(Optional.of(new CampaignUnsubscribeLink("tok", "asha@example.com", null, "Diwali offer")));

        ResponseEntity<String> page = controller.confirm("tok");
        assertEquals(200, page.getStatusCode().value());
        assertTrue(page.getBody().contains("a***@example.com"));
        assertTrue(page.getBody().contains("<form method=\"post\">"));
        verifyNoInteractions(suppressions, optOuts);   // opening the link changes nothing

        ResponseEntity<String> done = controller.unsubscribe("tok");
        assertEquals(200, done.getStatusCode().value());
        ArgumentCaptor<EmailSuppression> saved = ArgumentCaptor.forClass(EmailSuppression.class);
        verify(suppressions).save(saved.capture());
        assertEquals("asha@example.com", saved.getValue().getEmail());
        assertEquals(EmailSuppression.Reason.UNSUBSCRIBED, saved.getValue().getReason());
        assertNull(saved.getValue().getCampaignId());
        verify(optOuts).unsubscribed("asha@example.com", null, "Diwali offer");
        verify(sends).skipQueuedFor("asha@example.com");
    }

    @Test
    @DisplayName("a live campaign's link records the campaign; a second click does not record twice")
    void liveCampaignLink() {
        UUID campaignId = UUID.randomUUID();
        when(links.findById("tok")).thenReturn(Optional.of(new CampaignUnsubscribeLink("tok", "b@example.com", campaignId, "Launch")));
        controller.unsubscribe("tok");
        verify(optOuts).unsubscribed("b@example.com", campaignId, "Launch");

        when(suppressions.existsById("b@example.com")).thenReturn(true);
        controller.unsubscribe("tok");
        verify(suppressions, times(1)).save(any());
        verify(optOuts, times(1)).unsubscribed(anyString(), any(), anyString());
    }

    @Test
    @DisplayName("an unknown code is still 'Link not found'")
    void unknownToken() {
        when(links.findById(anyString())).thenReturn(Optional.empty());
        assertEquals(404, controller.confirm("nope").getStatusCode().value());
        assertEquals(404, controller.unsubscribe("nope").getStatusCode().value());
        verifyNoInteractions(suppressions, optOuts);
    }

    @Test
    @DisplayName("the test email's link says it is a test and changes nothing")
    void testPreviewLink() {
        for (ResponseEntity<String> r : new ResponseEntity[] {
                controller.confirm(CampaignUnsubscribeController.TEST_PREVIEW_TOKEN),
                controller.unsubscribe(CampaignUnsubscribeController.TEST_PREVIEW_TOKEN) }) {
            assertEquals(200, r.getStatusCode().value());
            assertTrue(r.getBody().contains("This is a test email"));
        }
        verifyNoInteractions(links, suppressions, optOuts, sends);
    }
}

package com.econz.crm.campaign;

import com.econz.crm.communication.InboundEmailIngested;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

/** Open and click tracking endpoints, reply attribution and the engagement rates. */
class CampaignTrackingTest {

    private CampaignSendRepository sends;
    private CampaignLinkRepository links;
    private CampaignEventRepository events;
    private CampaignTrackingController controller;
    private CampaignReplyRecorder replies;

    private Campaign campaign;
    private CampaignEmail email;
    private CampaignEmail otherEmail;
    private CampaignSend send;

    @BeforeEach
    void setUp() {
        sends = mock(CampaignSendRepository.class);
        links = mock(CampaignLinkRepository.class);
        events = mock(CampaignEventRepository.class);
        controller = new CampaignTrackingController(sends, links, events,
                new com.econz.crm.common.config.AllowedOrigins("https://crm.example.com", ""));
        replies = new CampaignReplyRecorder(sends, events);

        campaign = new Campaign();
        campaign.setId(UUID.randomUUID());
        email = new CampaignEmail();
        email.setId(UUID.randomUUID());
        otherEmail = new CampaignEmail();
        otherEmail.setId(UUID.randomUUID());

        send = new CampaignSend();
        send.setId(UUID.randomUUID());
        send.setCampaign(campaign);
        send.setCampaignEmail(email);
        send.setStatus(CampaignSend.Status.SENT);
        send.setToAddress("a@example.com");
        send.setUnsubscribeToken("tok");
        when(sends.findByUnsubscribeToken("tok")).thenReturn(Optional.of(send));
    }

    private CampaignLink link(CampaignEmail owner, String url) {
        CampaignLink l = new CampaignLink();
        l.setId(UUID.randomUUID());
        l.setCampaignEmail(owner);
        l.setUrl(url);
        when(links.findWithEmailById(l.getId())).thenReturn(Optional.of(l));
        return l;
    }

    // ─── Open pixel ────────────────────────────────────────────────────────────

    @Test
    void openRecordsAnEventAndReturnsAGif() {
        ResponseEntity<byte[]> res = controller.open("tok", null);

        assertEquals(HttpStatus.OK, res.getStatusCode());
        assertEquals("image/gif", res.getHeaders().getContentType().toString());
        assertTrue(res.getBody().length > 0);
        ArgumentCaptor<CampaignEvent> saved = ArgumentCaptor.forClass(CampaignEvent.class);
        verify(events).save(saved.capture());
        assertEquals(CampaignEvent.Type.OPEN, saved.getValue().getType());
        assertEquals(send, saved.getValue().getSend());
    }

    @Test
    void openWithAnUnknownTokenStillReturnsTheImageAndRecordsNothing() {
        ResponseEntity<byte[]> res = controller.open("nope", null);

        assertEquals(HttpStatus.OK, res.getStatusCode());
        verify(events, never()).save(any());
    }

    @Test
    void aPageOfTheCrmShowingTheEmailIsNotTheRecipientOpeningIt() {
        controller.open("tok", "https://crm.example.com/contacts/123");
        verify(events, never()).save(any());

        controller.open("tok", "https://mail.google.com/");
        verify(events, times(1)).save(any());
    }

    @Test
    void aClickFromTheCrmStillRedirectsButIsNotCounted() {
        CampaignLink l = link(email, "https://example.com/");
        assertEquals(HttpStatus.FOUND, controller.click("tok", l.getId(), "https://crm.example.com/").getStatusCode());
        verify(events, never()).save(any());
    }

    @Test
    void openIsIgnoredForAMessageThatWasNeverSent() {
        send.setStatus(CampaignSend.Status.QUEUED);
        controller.open("tok", null);
        verify(events, never()).save(any());
    }

    @Test
    void hitsRightAfterSendingAreAutomatedAndNotCounted() {
        send.setSentAt(java.time.LocalDateTime.now(java.time.ZoneOffset.UTC).minusSeconds(3));
        CampaignLink l = link(email, "https://acme.com/");

        assertEquals(HttpStatus.OK, controller.open("tok", null).getStatusCode());
        assertEquals(HttpStatus.FOUND, controller.click("tok", l.getId(), null).getStatusCode(), "the redirect still works");

        verify(events, never()).save(any());
    }

    @Test
    void hitsAfterTheAutomatedWindowCountAndRepeatsAreCollapsed() {
        send.setSentAt(java.time.LocalDateTime.now(java.time.ZoneOffset.UTC).minusSeconds(60));

        controller.open("tok", null);
        verify(events, times(1)).save(any());

        when(events.existsBySendIdAndTypeAndOccurredAtAfter(eq(send.getId()), eq(CampaignEvent.Type.OPEN), any())).thenReturn(true);
        controller.open("tok", null);
        verify(events, times(1)).save(any());
    }

    // ─── Click redirect ────────────────────────────────────────────────────────

    @Test
    void clickRecordsAndRedirectsToTheStoredUrl() {
        CampaignLink l = link(email, "https://acme.com/pricing?a=1");

        ResponseEntity<Void> res = controller.click("tok", l.getId(), null);

        assertEquals(HttpStatus.FOUND, res.getStatusCode());
        assertEquals("https://acme.com/pricing?a=1", res.getHeaders().getFirst("Location"));
        ArgumentCaptor<CampaignEvent> saved = ArgumentCaptor.forClass(CampaignEvent.class);
        verify(events).save(saved.capture());
        assertEquals(CampaignEvent.Type.CLICK, saved.getValue().getType());
        assertEquals(l, saved.getValue().getLink());
    }

    @Test
    void clickCannotRedirectToALinkOfAnotherEmail() {
        CampaignLink foreign = link(otherEmail, "https://evil.example/");

        ResponseEntity<Void> res = controller.click("tok", foreign.getId(), null);

        assertEquals(HttpStatus.NOT_FOUND, res.getStatusCode());
        assertNull(res.getHeaders().getFirst("Location"));
        verify(events, never()).save(any());
    }

    @Test
    void clickWithUnknownTokenOrLinkIsNotFound() {
        CampaignLink l = link(email, "https://acme.com/");
        assertEquals(HttpStatus.NOT_FOUND, controller.click("nope", l.getId(), null).getStatusCode());
        assertEquals(HttpStatus.NOT_FOUND, controller.click("tok", UUID.randomUUID(), null).getStatusCode());
    }

    // ─── Replies ───────────────────────────────────────────────────────────────

    @Test
    void replyFromTheRecipientOnTheSameConversationIsRecordedOnce() {
        when(sends.findSentByThreadAndAddress("thread-1", "a@example.com")).thenReturn(List.of(send));
        when(events.existsBySendIdAndType(send.getId(), CampaignEvent.Type.REPLY)).thenReturn(false, true);

        replies.record(new InboundEmailIngested("thread-1", "Asha <A@Example.com>"));
        replies.record(new InboundEmailIngested("thread-1", "Asha <A@Example.com>"));

        ArgumentCaptor<CampaignEvent> saved = ArgumentCaptor.forClass(CampaignEvent.class);
        verify(events, times(1)).save(saved.capture());
        assertEquals(CampaignEvent.Type.REPLY, saved.getValue().getType());
    }

    @Test
    void messagesThatAreNotRepliesToACampaignAreIgnored() {
        replies.record(new InboundEmailIngested("other-thread", "a@example.com"));
        replies.record(new InboundEmailIngested(null, "a@example.com"));
        replies.record(new InboundEmailIngested("thread-1", "not an address"));
        verify(events, never()).save(any());
    }

    @Test
    void aFailureWhileRecordingNeverReachesTheCaller() {
        when(sends.findSentByThreadAndAddress(any(), any())).thenThrow(new RuntimeException("db down"));
        assertDoesNotThrow(() -> replies.onInboundEmail(new InboundEmailIngested("thread-1", "a@example.com")));
    }

    // ─── Engagement ────────────────────────────────────────────────────────────

    @Test
    void engagementCountsRecipientsNotEvents() {
        CampaignEngagementService service = new CampaignEngagementService(
                sends, events, mock(CampaignContactRepository.class), mock(CampaignEmailRepository.class),
                mock(EmailSuppressionRepository.class), mock(CampaignStepEntryRepository.class));
        UUID id = campaign.getId();
        when(sends.statusCountsByCampaign(any())).thenReturn(List.<Object[]>of(
                new Object[]{id, CampaignSend.Status.SENT, 8L}, new Object[]{id, CampaignSend.Status.QUEUED, 5L}));
        when(events.uniqueByCampaign(any())).thenReturn(List.<Object[]>of(
                new Object[]{id, CampaignEvent.Type.CLICK, 2L}, new Object[]{id, CampaignEvent.Type.REPLY, 1L}));
        when(events.openedByCampaign(any(), any())).thenReturn(List.<Object[]>of(new Object[]{id, 4L}));

        CampaignEngagementService.Engagement e = service.forCampaigns(List.of(id)).get(id);

        assertEquals(8, e.sent());
        assertEquals(4, e.opened());
        assertEquals(2, e.clicked());
        assertEquals(1, e.replied());
        assertEquals(0.5, CampaignEngagementService.rate(e.opened(), e.sent()));
        assertNull(CampaignEngagementService.rate(1, 0));
    }
}

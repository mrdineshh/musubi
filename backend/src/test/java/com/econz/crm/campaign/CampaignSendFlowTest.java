package com.econz.crm.campaign;

import com.econz.crm.access.RecordAccessService;
import com.econz.crm.activity.dto.ActivityResponse;
import com.econz.crm.common.exception.ForbiddenException;
import com.econz.crm.common.service.HtmlSanitizerService;
import com.econz.crm.communication.GmailService;
import com.econz.crm.communication.dto.SendEmailRequest;
import com.econz.crm.communication.dto.SendEmailResponse;
import com.econz.crm.contact.Contact;
import com.econz.crm.googleauth.GoogleTokenService;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.SimpleTransactionStatus;

import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/** Queueing, the daily allowance, rendering and the send job. Gmail itself is mocked. */
class CampaignSendFlowTest {

    private CampaignProperties props;
    private CampaignRepository campaigns;
    private CampaignEmailRepository emails;
    private CampaignContactRepository links;
    private CampaignSendRepository sends;
    private EmailSuppressionRepository suppressions;
    private RecordAccessService access;
    private RbacService rbac;
    private GoogleTokenService tokens;
    private GmailService gmail;
    private CampaignLinkService linkService;
    private CampaignAttachmentService attachmentService;
    private CampaignSendPolicy policy;
    private CampaignSendService service;
    private CampaignSendWorker worker;

    private final User owner = User.builder().id(UUID.randomUUID()).name("Owner").email("owner@gmail.com").build();
    private final User other = User.builder().id(UUID.randomUUID()).name("Other").email("other@acme.com").build();
    private Campaign campaign;
    private CampaignEmail email;

    @BeforeEach
    void setUp() {
        props = new CampaignProperties();
        props.setSendingEnabled(true);
        props.setPublicBaseUrl("https://api.example.com/");
        campaigns = mock(CampaignRepository.class);
        emails = mock(CampaignEmailRepository.class);
        links = mock(CampaignContactRepository.class);
        sends = mock(CampaignSendRepository.class);
        suppressions = mock(EmailSuppressionRepository.class);
        access = mock(RecordAccessService.class);
        rbac = mock(RbacService.class);
        tokens = mock(GoogleTokenService.class);
        gmail = mock(GmailService.class);
        linkService = mock(CampaignLinkService.class);
        attachmentService = mock(CampaignAttachmentService.class);
        when(attachmentService.forSending(any())).thenReturn(List.of());
        when(linkService.idFor(any(), any())).thenReturn(UUID.fromString("00000000-0000-0000-0000-0000000000aa"));
        policy = new CampaignSendPolicy(props, sends);
        service = new CampaignSendService(props, campaigns, emails, links, sends, suppressions, policy, access, rbac, tokens);

        PlatformTransactionManager tm = mock(PlatformTransactionManager.class);
        when(tm.getTransaction(any())).thenReturn(new SimpleTransactionStatus());
        worker = new CampaignSendWorker(props, sends, suppressions, policy, new CampaignEmailRenderer(),
                linkService, new HtmlSanitizerService(), gmail, tm, attachmentService);

        campaign = new Campaign();
        campaign.setId(UUID.randomUUID());
        campaign.setName("Launch");
        campaign.setOwner(owner);
        campaign.setStatus(CampaignStatus.ACTIVE);
        when(campaigns.findById(campaign.getId())).thenReturn(Optional.of(campaign));

        email = new CampaignEmail();
        email.setId(UUID.randomUUID());
        email.setCampaign(campaign);
        email.setName("Welcome");
        email.setSubject("Hi {{firstName}}");
        email.setBodyHtml("<p>Hello {{firstName}} from {{companyName}}</p>");
        when(emails.findByIdAndCampaignId(email.getId(), campaign.getId())).thenReturn(Optional.of(email));

        when(rbac.canRunCampaigns(any())).thenReturn(true);
        when(tokens.hasServerConnection(any())).thenReturn(true);
        when(access.canViewContact(any(), any())).thenReturn(true);
        when(sends.findByCampaignEmailId(email.getId())).thenReturn(List.of());
        when(suppressions.findSuppressed(any())).thenReturn(List.of());
    }

    private Contact contact(String first, String address) {
        Contact c = new Contact();
        c.setId(UUID.randomUUID());
        c.setFirstName(first);
        c.setEmail(address);
        return c;
    }

    private void audience(Contact... contacts) {
        List<CampaignContact> list = new ArrayList<>();
        for (Contact c : contacts) {
            CampaignContact l = new CampaignContact();
            l.setCampaign(campaign);
            l.setContact(c);
            list.add(l);
        }
        when(links.findAllByCampaignId(campaign.getId())).thenReturn(list);
    }

    // ─── Allowance ─────────────────────────────────────────────────────────────

    @Test
    void dailyLimitFollowsGmailAccountType() {
        assertEquals(500, policy.dailyLimit(owner));
        assertEquals(500, policy.dailyLimit(User.builder().email("X@GoogleMail.com").build()));
        assertEquals(2000, policy.dailyLimit(other));
    }

    @Test
    void remainingAllowanceNeverGoesNegative() {
        when(sends.countSentSince(eq(owner.getId()), any())).thenReturn(520L);
        assertEquals(0, policy.allowance(owner).remaining());
        when(sends.countSentSince(eq(owner.getId()), any())).thenReturn(120L);
        assertEquals(380, policy.allowance(owner).remaining());
    }

    // ─── Queueing ──────────────────────────────────────────────────────────────

    @Test
    void queueRefusesWhenSendingIsDisabledOrCampaignNotActive() {
        props.setSendingEnabled(false);
        assertThrows(IllegalArgumentException.class, () -> service.queue(campaign.getId(), email.getId(), owner));

        props.setSendingEnabled(true);
        campaign.setStatus(CampaignStatus.PAUSED);
        assertThrows(IllegalArgumentException.class, () -> service.queue(campaign.getId(), email.getId(), owner));
    }

    @Test
    void onlyTheCampaignOwnerCanStartTheSend() {
        when(rbac.hasPermission(other, "campaign.manage")).thenReturn(true);
        // A manager may open the campaign, but the email sends from the owner's Gmail.
        assertThrows(ForbiddenException.class, () -> service.queue(campaign.getId(), email.getId(), other));
    }

    @Test
    void anEmailsOwnSenderNoLongerChangesWhoSends() {
        // An email used to have a sender of its own; now the campaign owner sends every email of the campaign.
        email.setSender(other);
        audience(contact("Asha", "asha@example.com"));

        service.queue(campaign.getId(), email.getId(), owner);

        ArgumentCaptor<CampaignSend> saved = ArgumentCaptor.forClass(CampaignSend.class);
        verify(sends).save(saved.capture());
        assertEquals(owner, saved.getValue().getSender());
        assertThrows(ForbiddenException.class, () -> service.queue(campaign.getId(), email.getId(), other));
    }

    @Test
    void senderMustHaveConnectedGoogle() {
        when(tokens.hasServerConnection(owner)).thenReturn(false);
        assertThrows(IllegalArgumentException.class, () -> service.queue(campaign.getId(), email.getId(), owner));
    }

    @Test
    void queueCreatesOneRowPerNewAddressAndSkipsSuppressedAndInvisible() {
        Contact fresh = contact("Asha", "Asha@Example.com");
        Contact unsubscribed = contact("Bo", "bo@example.com");
        Contact hidden = contact("Cy", "cy@example.com");
        Contact noEmail = contact("Di", " ");
        audience(fresh, unsubscribed, hidden, noEmail);
        when(suppressions.findSuppressed(any())).thenReturn(List.of("bo@example.com"));
        when(access.canViewContact(owner, hidden)).thenReturn(false);

        CampaignSendService.QueueResult r = service.queue(campaign.getId(), email.getId(), owner);

        assertEquals(1, r.queued());
        assertEquals(1, r.suppressed());
        assertEquals(2, r.skipped());
        ArgumentCaptor<CampaignSend> saved = ArgumentCaptor.forClass(CampaignSend.class);
        verify(sends, times(1)).save(saved.capture());
        assertEquals("asha@example.com", saved.getValue().getToAddress());
        assertEquals(owner, saved.getValue().getSender());
        assertEquals(CampaignSend.Status.QUEUED, saved.getValue().getStatus());
        assertTrue(saved.getValue().getUnsubscribeToken().length() >= 30);
    }

    @Test
    void queueNeverDuplicatesAndRequeuesOnlyFailedRows() {
        Contact sent = contact("A", "a@example.com");
        Contact failed = contact("B", "b@example.com");
        Contact waiting = contact("C", "c@example.com");
        audience(sent, failed, waiting);
        when(sends.findByCampaignEmailId(email.getId())).thenReturn(List.of(
                row("a@example.com", CampaignSend.Status.SENT),
                row("b@example.com", CampaignSend.Status.FAILED),
                row("c@example.com", CampaignSend.Status.QUEUED)));

        CampaignSendService.QueueResult r = service.queue(campaign.getId(), email.getId(), owner);

        assertEquals(0, r.queued());
        assertEquals(1, r.retried());
        assertEquals(2, r.alreadyQueuedOrSent());
        verify(sends, never()).save(any());
    }

    private CampaignSend row(String address, CampaignSend.Status status) {
        CampaignSend s = new CampaignSend();
        s.setId(UUID.randomUUID());
        s.setCampaign(campaign);
        s.setCampaignEmail(email);
        s.setSender(owner);
        s.setToAddress(address);
        s.setStatus(status);
        s.setUnsubscribeToken("token-" + address);
        return s;
    }

    // ─── Rendering ─────────────────────────────────────────────────────────────

    private static CampaignEmailRenderer.Tracking tracking() {
        return new CampaignEmailRenderer.Tracking("https://x/u/t", "https://x/t/o/t", url -> "https://x/t/c/t?to=" + url.length());
    }

    @Test
    void rendererRoutesWebLinksThroughTrackingAndAddsThePixel() {
        email.setBodyHtml("<p><a href=\"https://acme.com/pricing\">Pricing</a> <a href=\"mailto:a@b.com\">Mail</a>"
                + " <a href=\"#top\">Top</a></p>");
        CampaignEmailRenderer.Rendered r = new CampaignEmailRenderer()
                .render(email, contact("A", "a@example.com"), owner, tracking(), "");

        assertTrue(r.html().contains("href=\"https://x/t/c/t?to=" + "https://acme.com/pricing".length() + "\""));
        assertTrue(r.html().contains("href=\"mailto:a@b.com\""));
        assertTrue(r.html().contains("href=\"#top\""));
        assertTrue(r.html().contains("href=\"https://x/u/t\""), "the unsubscribe link is not tracked");
        assertTrue(r.html().endsWith("<img src=\"https://x/t/o/t\" width=\"1\" height=\"1\" alt=\"\">"));
    }

    @Test
    void rendererFillsMergeFieldsEscapesHtmlAndAddsUnsubscribe() {
        Contact c = contact("<b>Asha</b>", "a@example.com");
        CampaignEmailRenderer.Rendered r = new CampaignEmailRenderer()
                .render(email, c, owner, tracking(), "Hello {{firstName}} {{unknown}}!");

        assertEquals("Hi <b>Asha</b>", r.subject());
        assertTrue(r.html().contains("Hello &lt;b&gt;Asha&lt;/b&gt; from "));
        assertTrue(r.html().contains("href=\"https://x/u/t\""));
        assertTrue(r.text().startsWith("Hello <b>Asha</b> !"));
        assertTrue(r.text().contains("https://x/u/t"));
    }

    @Test
    void rendererFallsBackToThereWithoutAFirstName() {
        CampaignEmailRenderer.Rendered r = new CampaignEmailRenderer()
                .render(email, contact(null, "a@example.com"), owner, tracking(), "");
        assertEquals("Hi there", r.subject());
    }

    // ─── Send job ──────────────────────────────────────────────────────────────

    private CampaignSend queued(String address) {
        CampaignSend s = row(address, CampaignSend.Status.SENDING);
        s.setContact(contact("Asha", address));
        s.setId(UUID.randomUUID());
        when(sends.findDetailedById(s.getId())).thenReturn(Optional.of(s));
        when(sends.findById(s.getId())).thenReturn(Optional.of(s));
        return s;
    }

    private void claim(CampaignSend... rows) {
        when(sends.lockQueued(anyInt())).thenReturn(Arrays.stream(rows).map(CampaignSend::getId).toList());
    }

    private SendEmailResponse sentResponse() {
        ActivityResponse activity = new ActivityResponse();
        activity.setId(UUID.randomUUID());
        activity.setGmailThreadId("thread-1");
        return SendEmailResponse.builder().gmailMessageId("g-1").activity(activity).build();
    }

    @Test
    void workerDoesNothingWhileSendingIsDisabled() {
        props.setSendingEnabled(false);
        worker.processQueue();
        verifyNoInteractions(sends, gmail);
    }

    @Test
    void workerSendsAndRecordsTheResult() {
        CampaignSend s = queued("a@example.com");
        claim(s);
        when(sends.countSentSince(any(), any())).thenReturn(0L);
        SendEmailResponse response = sentResponse();
        when(gmail.sendEmail(any(), eq(owner))).thenReturn(response);

        worker.processQueue();

        assertEquals(CampaignSend.Status.SENT, s.getStatus());
        assertEquals("g-1", s.getGmailMessageId());
        assertEquals(response.getActivity().getId(), s.getActivityId());
        assertNotNull(s.getSentAt());
        ArgumentCaptor<SendEmailRequest> req = ArgumentCaptor.forClass(SendEmailRequest.class);
        verify(gmail).sendEmail(req.capture(), eq(owner));
        assertEquals("a@example.com", req.getValue().getTo());
        assertEquals("<https://api.example.com/api/v1/public/campaign/unsubscribe/token-a@example.com>",
                req.getValue().getExtraHeaders().get("List-Unsubscribe"));
        assertTrue(req.getValue().getBodyHtml().contains("/api/v1/public/campaign/t/o/token-a@example.com"));
        assertTrue(req.getValue().getRecordBodyHtml() != null && !req.getValue().getRecordBodyHtml().contains("/t/o/"),
                "the copy kept in the CRM has no tracking pixel");
        assertEquals("thread-1", s.getGmailThreadId());
        assertEquals("List-Unsubscribe=One-Click", req.getValue().getExtraHeaders().get("List-Unsubscribe-Post"));
        assertEquals(s.getContact().getId(), req.getValue().getAssociations().get(0).getRecordId());
    }

    @Test
    void workerSkipsAnAddressThatUnsubscribedAfterQueueing() {
        CampaignSend s = queued("a@example.com");
        claim(s);
        when(suppressions.existsById("a@example.com")).thenReturn(true);

        worker.processQueue();

        assertEquals(CampaignSend.Status.SKIPPED, s.getStatus());
        verifyNoInteractions(gmail);
    }

    @Test
    void workerHoldsTheQueueOnceTheDailyLimitIsReached() {
        CampaignSend first = queued("a@example.com");
        CampaignSend second = queued("b@example.com");
        claim(first, second);
        when(sends.countSentSince(any(), any())).thenReturn(500L);

        worker.processQueue();

        assertEquals(CampaignSend.Status.QUEUED, first.getStatus());
        assertEquals(CampaignSend.Status.QUEUED, second.getStatus());
        verifyNoInteractions(gmail);
    }

    @Test
    void aBrokenGoogleConnectionKeepsTheEmailQueuedInsteadOfFailingIt() {
        CampaignSend first = queued("a@example.com");
        CampaignSend second = queued("b@example.com");
        claim(first, second);
        when(sends.countSentSince(any(), any())).thenReturn(0L);
        when(gmail.sendEmail(any(), any())).thenThrow(
                new com.econz.crm.googleauth.GoogleReauthRequiredException("Google connection expired or was revoked."));

        worker.processQueue();

        assertEquals(CampaignSend.Status.QUEUED, first.getStatus());
        assertEquals(CampaignSend.Status.QUEUED, second.getStatus());
        assertEquals(0, first.getAttempts());
        verify(gmail, times(1)).sendEmail(any(), any());
    }

    @Test
    void sendingStatusTellsWhenGoogleNeedsReconnecting() {
        when(tokens.hasServerConnection(owner)).thenReturn(false);
        CampaignSendService.SendingStatus s = service.status(owner);
        assertFalse(s.googleConnected());
        assertNotNull(s.googleProblem());

        when(tokens.hasServerConnection(owner)).thenReturn(true);
        s = service.status(owner);
        assertTrue(s.googleConnected());
        assertNull(s.googleProblem());
    }

    @Test
    void workerLeavesPausedCampaignsQueued() {
        CampaignSend s = queued("a@example.com");
        campaign.setStatus(CampaignStatus.PAUSED);
        claim(s);

        worker.processQueue();

        assertEquals(CampaignSend.Status.QUEUED, s.getStatus());
        verifyNoInteractions(gmail);
    }

    @Test
    void workerMarksAFailedSendAndDoesNotRetryIt() {
        CampaignSend s = queued("a@example.com");
        claim(s);
        when(sends.countSentSince(any(), any())).thenReturn(0L);
        when(gmail.sendEmail(any(), any())).thenThrow(new RuntimeException("Quota exceeded"));

        worker.processQueue();

        assertEquals(CampaignSend.Status.FAILED, s.getStatus());
        assertEquals("Quota exceeded", s.getError());
        assertEquals(1, s.getAttempts());
        verify(gmail, times(1)).sendEmail(any(), any());
    }

    // ─── Files attached to the email ───────────────────────────────────────────

    @Test
    void everySendCarriesTheFilesOfItsEmailAndTheyAreReadOnlyOncePerRun() {
        com.econz.crm.communication.dto.EmailAttachmentDto file = com.econz.crm.communication.dto.EmailAttachmentDto.builder()
                .filename("offer.pdf").contentType("application/pdf").dataBase64("AAAA").size(3L).build();
        when(attachmentService.forSending(email.getId())).thenReturn(List.of(file));
        CampaignSend first = queued("a@example.com");
        CampaignSend second = queued("b@example.com");
        claim(first, second);
        when(sends.countSentSince(any(), any())).thenReturn(0L);
        when(gmail.sendEmail(any(), eq(owner))).thenReturn(sentResponse());

        worker.processQueue();

        ArgumentCaptor<SendEmailRequest> req = ArgumentCaptor.forClass(SendEmailRequest.class);
        verify(gmail, times(2)).sendEmail(req.capture(), eq(owner));
        for (SendEmailRequest r : req.getAllValues()) {
            assertEquals(1, r.getAttachments().size());
            assertEquals("offer.pdf", r.getAttachments().get(0).getFilename());
        }
        verify(attachmentService, times(1)).forSending(email.getId());
    }

    @Test
    void anUploadedPersonGetsTheFilesToo() {
        com.econz.crm.communication.dto.EmailAttachmentDto file = com.econz.crm.communication.dto.EmailAttachmentDto.builder()
                .filename("offer.pdf").contentType("application/pdf").dataBase64("AAAA").size(3L).build();
        when(attachmentService.forSending(email.getId())).thenReturn(List.of(file));
        CampaignSend s = row("guest@example.com", CampaignSend.Status.SENDING);
        s.setImportedRecipient(true);
        s.setId(UUID.randomUUID());
        when(sends.findDetailedById(s.getId())).thenReturn(Optional.of(s));
        when(sends.findById(s.getId())).thenReturn(Optional.of(s));
        claim(s);
        when(sends.countSentSince(any(), any())).thenReturn(0L);
        when(gmail.sendUnloggedWithThread(any(), eq(owner))).thenReturn(new GmailService.UnloggedSend("g", "t"));

        worker.processQueue();

        ArgumentCaptor<SendEmailRequest> req = ArgumentCaptor.forClass(SendEmailRequest.class);
        verify(gmail).sendUnloggedWithThread(req.capture(), eq(owner));
        assertEquals(1, req.getValue().getAttachments().size());
    }

    // ─── People from an uploaded list ──────────────────────────────────────────

    private CampaignContact uploaded(String first, String last, String address) {
        CampaignContact l = new CampaignContact();
        l.setCampaign(campaign);
        l.setEmail(address);
        l.setFirstName(first);
        l.setLastName(last);
        return l;
    }

    @Test
    void queueIncludesUploadedPeopleAndKeepsTheirName() {
        CampaignContact asha = uploaded("Asha", "Rao", "asha@example.com");
        CampaignContact blocked = uploaded("Bo", "Li", "bo@example.com");
        when(links.findAllByCampaignId(campaign.getId())).thenReturn(List.of(asha, blocked));
        when(suppressions.findSuppressed(any())).thenReturn(List.of("bo@example.com"));
        // Nothing about the CRM's visibility applies: they are not CRM contacts.
        when(access.canViewContact(any(), any())).thenReturn(false);

        CampaignSendService.QueueResult r = service.queue(campaign.getId(), email.getId(), owner);

        assertEquals(1, r.queued());
        assertEquals(1, r.suppressed());
        ArgumentCaptor<CampaignSend> saved = ArgumentCaptor.forClass(CampaignSend.class);
        verify(sends).save(saved.capture());
        CampaignSend s = saved.getValue();
        assertNull(s.getContact());
        assertTrue(s.isImportedRecipient());
        assertEquals("asha@example.com", s.getToAddress());
        assertEquals("Asha", s.getRecipientFirstName());
        assertEquals("Rao", s.getRecipientLastName());
    }

    @Test
    void anUploadedPersonIsEmailedWithoutAnythingLoggedInTheCrm() {
        CampaignSend s = row("asha@example.com", CampaignSend.Status.SENDING);
        s.setImportedRecipient(true);
        s.setRecipientFirstName("Asha");
        s.setRecipientLastName("Rao");
        s.setId(UUID.randomUUID());
        when(sends.findDetailedById(s.getId())).thenReturn(Optional.of(s));
        when(sends.findById(s.getId())).thenReturn(Optional.of(s));
        claim(s);
        when(sends.countSentSince(any(), any())).thenReturn(0L);
        when(gmail.sendUnloggedWithThread(any(), eq(owner))).thenReturn(new GmailService.UnloggedSend("g-9", "thread-9"));

        worker.processQueue();

        assertEquals(CampaignSend.Status.SENT, s.getStatus());
        assertEquals("g-9", s.getGmailMessageId());
        assertEquals("thread-9", s.getGmailThreadId(), "kept so the person's reply can be matched");
        assertNull(s.getActivityId());
        verify(gmail, never()).sendEmail(any(), any());
        ArgumentCaptor<SendEmailRequest> req = ArgumentCaptor.forClass(SendEmailRequest.class);
        verify(gmail).sendUnloggedWithThread(req.capture(), eq(owner));
        assertEquals("Hi Asha", req.getValue().getSubject(), "the merge fields use the uploaded name");
        assertTrue(req.getValue().getAssociations().isEmpty());
        assertEquals("List-Unsubscribe-Post", req.getValue().getExtraHeaders().keySet().stream()
                .filter(k -> k.endsWith("Post")).findFirst().orElse(null));
    }

    @Test
    void aSendWhoseContactWasDeletedIsStillSkippedButAnUploadedPersonIsNot() {
        CampaignSend orphan = row("gone@example.com", CampaignSend.Status.SENDING);
        orphan.setId(UUID.randomUUID());
        when(sends.findDetailedById(orphan.getId())).thenReturn(Optional.of(orphan));
        when(sends.findById(orphan.getId())).thenReturn(Optional.of(orphan));
        claim(orphan);
        when(sends.countSentSince(any(), any())).thenReturn(0L);

        worker.processQueue();

        assertEquals(CampaignSend.Status.SKIPPED, orphan.getStatus());
        verifyNoInteractions(gmail);
    }

    @Test
    void unsubscribeAddressIsMasked() {
        assertEquals("a***@example.com", CampaignUnsubscribeController.mask("Asha@example.com"));
        assertEquals("your address", CampaignUnsubscribeController.mask("nonsense"));
    }
    @Test
    void workerHoldsMessagesOfADeactivatedSender() {
        CampaignSend s = queued("a@example.com");
        owner.setActive(false);
        try {
            claim(s);
            worker.processQueue();
        } finally {
            owner.setActive(true);
        }

        assertEquals(CampaignSend.Status.QUEUED, s.getStatus());
        verify(gmail, never()).sendEmail(any(), any());
    }

    @Test
    void campaignEmailsAreMarkedWithTheirCampaign() {
        CampaignSend s = queued("a@example.com");
        claim(s);
        when(sends.countSentSince(any(), any())).thenReturn(0L);
        when(gmail.sendEmail(any(), eq(owner))).thenReturn(sentResponse());

        worker.processQueue();

        ArgumentCaptor<SendEmailRequest> req = ArgumentCaptor.forClass(SendEmailRequest.class);
        verify(gmail).sendEmail(req.capture(), eq(owner));
        assertEquals(campaign.getId(), req.getValue().getCampaignId());
    }
}

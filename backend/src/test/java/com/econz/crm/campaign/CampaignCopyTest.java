package com.econz.crm.campaign;

import com.econz.crm.access.RecordAccessService;
import com.econz.crm.campaign.CampaignDtos.*;
import com.econz.crm.common.exception.ResourceNotFoundException;
import com.econz.crm.contact.Contact;
import com.econz.crm.user.User;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.Mockito.*;

/** Making a campaign from the people of an email's results, and copying a whole campaign. */
class CampaignCopyTest {

    private CampaignRepository campaigns;
    private CampaignEmailRepository emails;
    private CampaignSendRepository sends;
    private CampaignContactRepository members;
    private EmailSuppressionRepository suppressions;
    private CampaignEngagementService engagement;
    private CampaignService campaignService;
    private CampaignEmailAttachmentRepository attachments;
    private RecordAccessService access;
    private CampaignFollowUpService followUp;
    private CampaignCloneService cloner;

    private final User user = User.builder().id(UUID.randomUUID()).name("Pardhesh").email("p@x.com").build();
    private Campaign source;
    private CampaignEmail email;
    private Campaign created;

    @BeforeEach
    void setUp() {
        campaigns = mock(CampaignRepository.class);
        emails = mock(CampaignEmailRepository.class);
        sends = mock(CampaignSendRepository.class);
        members = mock(CampaignContactRepository.class);
        suppressions = mock(EmailSuppressionRepository.class);
        engagement = mock(CampaignEngagementService.class);
        campaignService = mock(CampaignService.class);
        attachments = mock(CampaignEmailAttachmentRepository.class);
        access = mock(RecordAccessService.class);
        followUp = new CampaignFollowUpService(campaigns, emails, sends, members, suppressions, engagement, campaignService, access);
        cloner = new CampaignCloneService(campaigns, emails, attachments, members, campaignService, access);

        source = new Campaign();
        source.setId(UUID.randomUUID());
        source.setName("Q4 Nurture");
        source.setDescription("Nurture leads");
        source.setGoal("20 demos");
        source.setOwner(user);
        when(campaigns.findById(source.getId())).thenReturn(Optional.of(source));

        email = new CampaignEmail();
        email.setId(UUID.randomUUID());
        email.setCampaign(source);
        email.setName("Welcome");
        when(emails.findByIdAndCampaignId(email.getId(), source.getId())).thenReturn(Optional.of(email));

        created = new Campaign();
        created.setId(UUID.randomUUID());
        created.setName("New one");
        created.setOwner(user);
        when(campaignService.create(any(CampaignRequest.class), any(User.class))).thenAnswer(i -> {
            CampaignRequest r = i.getArgument(0);
            created.setName(r.name());
            return new CampaignView(created.getId(), r.name(), r.description(), r.goal(), CampaignStatus.DRAFT, user.getId(),
                    "Pardhesh", null, null, null, 0, 0, null, null, null, true, true, null, null, 0, 0, false);
        });
        when(campaigns.findById(created.getId())).thenReturn(Optional.of(created));
        when(suppressions.findSuppressed(anyCollection())).thenReturn(List.of());
        when(access.canViewContact(any(), any())).thenReturn(true);
        when(engagement.perSend(email.getId())).thenReturn(Map.of());
    }

    // ─── From an email's results ───────────────────────────────────────────────

    private Contact contact(String first, String address) {
        Contact c = new Contact();
        c.setId(UUID.randomUUID());
        c.setFirstName(first);
        c.setEmail(address);
        return c;
    }

    private CampaignSend send(String address, CampaignSend.Status status, Contact contact) {
        CampaignSend s = new CampaignSend();
        s.setId(UUID.randomUUID());
        s.setCampaign(source);
        s.setCampaignEmail(email);
        s.setToAddress(address);
        s.setStatus(status);
        s.setContact(contact);
        return s;
    }

    private CampaignSend uploaded(String address, String first, String last) {
        CampaignSend s = send(address, CampaignSend.Status.SENT, null);
        s.setImportedRecipient(true);
        s.setRecipientFirstName(first);
        s.setRecipientLastName(last);
        return s;
    }

    private void stats(CampaignSend s, boolean opened, boolean clicked, boolean replied, Map<UUID, CampaignEngagementService.SendStats> into) {
        into.put(s.getId(), new CampaignEngagementService.SendStats(null, opened, clicked, replied, List.of()));
    }

    @Test
    void theGroupBecomesTheAudienceOfANewCampaignAsTheyAre() {
        CampaignSend asha = send("asha@x.com", CampaignSend.Status.SENT, contact("Asha", "asha@x.com"));
        CampaignSend bo = send("bo@x.com", CampaignSend.Status.SENT, contact("Bo", "bo@x.com"));
        CampaignSend guest = uploaded("guest@x.com", "Gu", "Est");
        CampaignSend silent = send("silent@x.com", CampaignSend.Status.SENT, contact("Si", "silent@x.com"));
        Map<UUID, CampaignEngagementService.SendStats> st = new HashMap<>();
        stats(asha, true, false, false, st);
        stats(bo, true, true, false, st);
        stats(guest, true, false, false, st);
        when(engagement.perSend(email.getId())).thenReturn(st);
        when(sends.findDetailedByCampaignEmailId(email.getId())).thenReturn(List.of(asha, bo, guest, silent));

        CreatedCampaignResult r = followUp.createFromEmail(source.getId(), email.getId(),
                new CreateFromEmailRequest("  Openers  ", "OPENED", null), user);

        assertEquals(3, r.added(), "the three who opened, not the one who did not");
        assertEquals(created.getId(), r.campaignId());
        ArgumentCaptor<CampaignContact> saved = ArgumentCaptor.forClass(CampaignContact.class);
        verify(members, times(3)).save(saved.capture());
        List<CampaignContact> rows = saved.getAllValues();
        assertEquals(asha.getContact(), rows.get(0).getContact());
        assertEquals(bo.getContact(), rows.get(1).getContact());
        CampaignContact up = rows.get(2);
        assertNull(up.getContact(), "an uploaded person stays an uploaded person");
        assertEquals("guest@x.com", up.getEmail());
        assertEquals("Gu", up.getFirstName());
        assertEquals("Est", up.getLastName());
        assertTrue(rows.stream().allMatch(m -> m.getCampaign() == created && m.getAddedBy() == user));

        ArgumentCaptor<CampaignRequest> req = ArgumentCaptor.forClass(CampaignRequest.class);
        verify(campaignService).create(req.capture(), org.mockito.ArgumentMatchers.eq(user));
        assertEquals("Openers", req.getValue().name());
        assertTrue(req.getValue().description().contains("Welcome") && req.getValue().description().contains("Q4 Nurture"));
        assertNull(req.getValue().ownerId(), "the new campaign is the user's own");
    }

    @Test
    void peopleTheUserUntickedAreLeftOutByAddress() {
        CampaignSend a = send("a@x.com", CampaignSend.Status.SENT, contact("A", "a@x.com"));
        CampaignSend b = send("b@x.com", CampaignSend.Status.SENT, contact("B", "b@x.com"));
        when(sends.findDetailedByCampaignEmailId(email.getId())).thenReturn(List.of(a, b));

        CreatedCampaignResult r = followUp.createFromEmail(source.getId(), email.getId(),
                new CreateFromEmailRequest("Everyone", "EVERYONE", List.of(" A@X.com ")), user);

        assertEquals(1, r.added());
        ArgumentCaptor<CampaignContact> saved = ArgumentCaptor.forClass(CampaignContact.class);
        verify(members).save(saved.capture());
        assertEquals(b.getContact(), saved.getValue().getContact());
    }

    @Test
    void anyoneWhoUnsubscribedIsNeverAddedAndIsCounted() {
        CampaignSend ok = send("ok@x.com", CampaignSend.Status.SENT, contact("Ok", "ok@x.com"));
        CampaignSend gone = send("gone@x.com", CampaignSend.Status.SENT, contact("Gone", "gone@x.com"));
        when(sends.findDetailedByCampaignEmailId(email.getId())).thenReturn(List.of(ok, gone));
        when(suppressions.findSuppressed(anyCollection())).thenReturn(List.of("gone@x.com"));

        CreatedCampaignResult r = followUp.createFromEmail(source.getId(), email.getId(),
                new CreateFromEmailRequest("All", "EVERYONE", null), user);

        assertEquals(1, r.added());
        assertEquals(1, r.skippedUnsubscribed());
    }

    @Test
    void aContactTheUserCannotSeeIsNotAddedButAnUploadedPersonIs() {
        Contact hidden = contact("Hid", "hid@x.com");
        CampaignSend h = send("hid@x.com", CampaignSend.Status.SENT, hidden);
        CampaignSend u = uploaded("up@x.com", "Up", "");
        CampaignSend deleted = send("del@x.com", CampaignSend.Status.SENT, null);
        when(sends.findDetailedByCampaignEmailId(email.getId())).thenReturn(List.of(h, u, deleted));
        when(access.canViewContact(user, hidden)).thenReturn(false);

        CreatedCampaignResult r = followUp.createFromEmail(source.getId(), email.getId(),
                new CreateFromEmailRequest("Rest", "EVERYONE", null), user);

        assertEquals(1, r.added());
        assertEquals(2, r.skippedNoAccess(), "a contact they cannot see, and one that no longer exists");
    }

    @Test
    void anAddressIsAddedOnceEvenIfItWasSentTwice() {
        CampaignSend one = send("same@x.com", CampaignSend.Status.SENT, contact("S", "same@x.com"));
        CampaignSend two = send("Same@X.com", CampaignSend.Status.SENT, contact("S2", "Same@X.com"));
        when(sends.findDetailedByCampaignEmailId(email.getId())).thenReturn(List.of(one, two));

        assertEquals(1, followUp.createFromEmail(source.getId(), email.getId(),
                new CreateFromEmailRequest("Once", "EVERYONE", null), user).added());
    }

    @Test
    void notSentPeopleCanBeRetargeted() {
        CampaignSend failed = send("f@x.com", CampaignSend.Status.FAILED, contact("F", "f@x.com"));
        CampaignSend sent = send("s@x.com", CampaignSend.Status.SENT, contact("S", "s@x.com"));
        when(sends.findDetailedByCampaignEmailId(email.getId())).thenReturn(List.of(failed, sent));

        CreatedCampaignResult r = followUp.createFromEmail(source.getId(), email.getId(),
                new CreateFromEmailRequest("Retry", "NOT_SENT", null), user);

        assertEquals(1, r.added());
    }

    @Test
    void nobodyToAddMeansNoCampaignIsCreated() {
        CampaignSend gone = send("gone@x.com", CampaignSend.Status.SENT, contact("Gone", "gone@x.com"));
        when(sends.findDetailedByCampaignEmailId(email.getId())).thenReturn(List.of(gone));
        when(suppressions.findSuppressed(anyCollection())).thenReturn(List.of("gone@x.com"));

        IllegalArgumentException e = assertThrows(IllegalArgumentException.class, () -> followUp.createFromEmail(
                source.getId(), email.getId(), new CreateFromEmailRequest("X", "UNSUBSCRIBED", null), user));
        assertTrue(e.getMessage().contains("unsubscribed"));

        when(sends.findDetailedByCampaignEmailId(email.getId())).thenReturn(List.of());
        assertThrows(IllegalArgumentException.class, () -> followUp.createFromEmail(
                source.getId(), email.getId(), new CreateFromEmailRequest("X", "OPENED", null), user));
        verify(campaignService, never()).create(any(), any());
        verify(members, never()).save(any());
    }

    @Test
    void aNameIsRequiredAndTheEmailMustBelongToTheCampaign() {
        assertThrows(IllegalArgumentException.class, () -> followUp.createFromEmail(
                source.getId(), email.getId(), new CreateFromEmailRequest("  ", "EVERYONE", null), user));
        assertThrows(IllegalArgumentException.class, () -> followUp.createFromEmail(
                source.getId(), email.getId(), new CreateFromEmailRequest("N", "EVERYBODY", null), user));
        assertThrows(ResourceNotFoundException.class, () -> followUp.createFromEmail(
                source.getId(), UUID.randomUUID(), new CreateFromEmailRequest("N", "EVERYONE", null), user));
        assertThrows(ResourceNotFoundException.class, () -> followUp.createFromEmail(
                UUID.randomUUID(), email.getId(), new CreateFromEmailRequest("N", "EVERYONE", null), user));
    }

    @Test
    void theGroupsFollowTheRulesOfThePage() {
        assertTrue(EmailSegment.OPENED.matches("SENT", false, false, true, false), "a reply counts as an open");
        assertFalse(EmailSegment.OPENED.matches("FAILED", true, false, false, false));
        assertTrue(EmailSegment.NOT_OPENED.matches("SENT", false, false, false, false));
        assertFalse(EmailSegment.NOT_OPENED.matches("SENT", false, false, true, false));
        assertTrue(EmailSegment.NOT_SENT.matches("QUEUED", false, false, false, false));
        assertTrue(EmailSegment.UNSUBSCRIBED.matches("SENT", false, false, false, true));
        assertEquals(EmailSegment.EVERYONE, EmailSegment.parse(" "));
        assertEquals(EmailSegment.NOT_OPENED, EmailSegment.parse("not_opened"));
        assertThrows(IllegalArgumentException.class, () -> EmailSegment.parse("nobody"));
    }

    // ─── Copying a campaign ────────────────────────────────────────────────────

    private CampaignEmail sourceEmail(String name, int position, String body) {
        CampaignEmail e = new CampaignEmail();
        e.setId(UUID.randomUUID());
        e.setCampaign(source);
        e.setName(name);
        e.setSubject("Subject of " + name);
        e.setSender(user);
        e.setContentType(CampaignEmail.ContentType.HTML);
        e.setBodyHtml(body);
        e.setPosition(position);
        return e;
    }

    private void emailsSaveAsNew() {
        when(emails.save(any(CampaignEmail.class))).thenAnswer(i -> {
            CampaignEmail e = i.getArgument(0);
            if (e.getId() == null) e.setId(UUID.randomUUID());
            return e;
        });
    }

    @Test
    void aCopyKeepsTheEmailsTheirFilesTheJourneyAndTheAudience() {
        emailsSaveAsNew();
        CampaignEmail first = sourceEmail("Welcome", 0, "<p>one</p>");
        CampaignEmail second = sourceEmail("Reminder", 1, "<p>two</p>");
        when(emails.findByCampaignIdOrderByPositionAscCreatedAtAsc(source.getId())).thenReturn(List.of(first, second));
        CampaignEmailAttachment file = new CampaignEmailAttachment();
        file.setFileName("offer.pdf");
        file.setContentType("application/pdf");
        file.setSizeBytes(3);
        file.setData(new byte[]{1, 2, 3});
        when(attachments.findByCampaignEmailIdOrderByCreatedAtAscIdAsc(first.getId())).thenReturn(List.of(file));
        when(attachments.findByCampaignEmailIdOrderByCreatedAtAscIdAsc(second.getId())).thenReturn(List.of());

        JourneyDefinition j = new JourneyDefinition();
        j.setStopOnReply(false);
        JourneyDefinition.Step s1 = step(JourneyDefinition.StepType.SEND_EMAIL, first.getId());
        JourneyDefinition.Step wait = step(JourneyDefinition.StepType.WAIT, null);
        wait.setWaitMinutes(120);
        JourneyDefinition.Step cond = step(JourneyDefinition.StepType.CONDITION, null);
        cond.setCheck(JourneyDefinition.Check.NOT_OPENED);
        cond.setOnMatch(JourneyDefinition.Target.of(JourneyDefinition.Action.CONTINUE, null));
        cond.setOnNoMatch(JourneyDefinition.Target.of(JourneyDefinition.Action.GOTO, 4));
        JourneyDefinition.Step s2 = step(JourneyDefinition.StepType.SEND_EMAIL, second.getId());
        JourneyDefinition.Step end = step(JourneyDefinition.StepType.END, null);
        j.setSteps(new ArrayList<>(List.of(s1, wait, cond, s2, end)));
        source.setJourney(j);

        Contact asha = contact("Asha", "asha@x.com");
        CampaignContact m1 = new CampaignContact();
        m1.setContact(asha);
        CampaignContact m2 = new CampaignContact();
        m2.setEmail("guest@x.com");
        m2.setFirstName("Gu");
        when(members.findAllByCampaignId(source.getId())).thenReturn(List.of(m1, m2));

        CloneResult r = cloner.clone(source.getId(), new CloneRequest("  Q4 Nurture (copy) ", null, null), user);

        assertEquals(created.getId(), r.campaignId());
        assertEquals(2, r.emails());
        assertEquals(2, r.audience());
        ArgumentCaptor<CampaignRequest> req = ArgumentCaptor.forClass(CampaignRequest.class);
        verify(campaignService).create(req.capture(), org.mockito.ArgumentMatchers.eq(user));
        assertEquals("Q4 Nurture (copy)", req.getValue().name());
        assertEquals("Nurture leads", req.getValue().description());
        assertEquals("20 demos", req.getValue().goal());
        assertNull(req.getValue().startDate(), "dates are for the new run, so they are not copied");

        ArgumentCaptor<CampaignEmail> savedEmails = ArgumentCaptor.forClass(CampaignEmail.class);
        verify(emails, times(2)).save(savedEmails.capture());
        CampaignEmail c1 = savedEmails.getAllValues().get(0);
        assertSame(created, c1.getCampaign());
        assertEquals("Welcome", c1.getName());
        assertEquals("<p>one</p>", c1.getBodyHtml());
        assertEquals(CampaignEmail.ContentType.HTML, c1.getContentType());
        assertSame(user, c1.getSender());
        assertEquals(0, c1.getPosition());
        assertEquals(1, savedEmails.getAllValues().get(1).getPosition());

        ArgumentCaptor<CampaignEmailAttachment> savedFiles = ArgumentCaptor.forClass(CampaignEmailAttachment.class);
        verify(attachments).save(savedFiles.capture());
        assertEquals(c1.getId(), savedFiles.getValue().getCampaignEmailId(), "the file went to the copy of its email");
        assertEquals("offer.pdf", savedFiles.getValue().getFileName());
        assertArrayEquals(new byte[]{1, 2, 3}, savedFiles.getValue().getData());

        JourneyDefinition copy = created.getJourney();
        assertNotNull(copy);
        assertNotSame(j, copy);
        assertFalse(copy.isStopOnReply());
        assertEquals(5, copy.getSteps().size());
        assertEquals(c1.getId(), copy.getSteps().get(0).getEmailId(), "steps point at the copies, not the originals");
        assertEquals(savedEmails.getAllValues().get(1).getId(), copy.getSteps().get(3).getEmailId());
        assertEquals(120, copy.getSteps().get(1).getWaitMinutes());
        assertEquals(JourneyDefinition.Check.NOT_OPENED, copy.getSteps().get(2).getCheck());
        assertEquals(JourneyDefinition.Action.GOTO, copy.getSteps().get(2).getOnNoMatch().getAction());
        assertEquals(4, copy.getSteps().get(2).getOnNoMatch().getStep());
        assertNotSame(cond.getOnNoMatch(), copy.getSteps().get(2).getOnNoMatch());
        verify(campaigns).save(created);

        ArgumentCaptor<CampaignContact> savedMembers = ArgumentCaptor.forClass(CampaignContact.class);
        verify(members, times(2)).save(savedMembers.capture());
        assertSame(asha, savedMembers.getAllValues().get(0).getContact());
        assertNull(savedMembers.getAllValues().get(1).getContact());
        assertEquals("guest@x.com", savedMembers.getAllValues().get(1).getEmail());
        assertEquals("Gu", savedMembers.getAllValues().get(1).getFirstName());
        assertTrue(savedMembers.getAllValues().stream().allMatch(m ->
                m.getCampaign() == created && m.getJourneyStatus() == CampaignContact.JourneyStatus.PENDING && m.getAddedBy() == user),
                "nobody starts the journey");
    }

    private static JourneyDefinition.Step step(JourneyDefinition.StepType type, UUID emailId) {
        JourneyDefinition.Step s = new JourneyDefinition.Step();
        s.setType(type);
        s.setEmailId(emailId);
        return s;
    }

    @Test
    void theAudienceAndTheEmailsCanBeLeftBehind() {
        CampaignEmail first = sourceEmail("Welcome", 0, "<p>one</p>");
        when(emails.findByCampaignIdOrderByPositionAscCreatedAtAsc(source.getId())).thenReturn(List.of(first));
        JourneyDefinition j = new JourneyDefinition();
        j.setSteps(new ArrayList<>(List.of(step(JourneyDefinition.StepType.SEND_EMAIL, first.getId()))));
        source.setJourney(j);
        CampaignContact m = new CampaignContact();
        m.setContact(contact("A", "a@x.com"));
        when(members.findAllByCampaignId(source.getId())).thenReturn(List.of(m));

        CloneResult r = cloner.clone(source.getId(), new CloneRequest("Empty shell", false, false), user);

        assertEquals(0, r.emails());
        assertEquals(0, r.audience());
        verify(emails, never()).save(any());
        verify(members, never()).save(any());
        assertNull(created.getJourney(), "a journey is nothing without its emails");
    }

    @Test
    void contactsTheCopierCannotSeeAreNotCopied() {
        when(emails.findByCampaignIdOrderByPositionAscCreatedAtAsc(source.getId())).thenReturn(List.of());
        Contact hidden = contact("Hid", "hid@x.com");
        Contact visible = contact("Vis", "vis@x.com");
        CampaignContact mh = new CampaignContact();
        mh.setContact(hidden);
        CampaignContact mv = new CampaignContact();
        mv.setContact(visible);
        when(members.findAllByCampaignId(source.getId())).thenReturn(List.of(mh, mv));
        when(access.canViewContact(user, hidden)).thenReturn(false);

        CloneResult r = cloner.clone(source.getId(), new CloneRequest("Copy", true, true), user);

        assertEquals(1, r.audience());
        assertEquals(1, r.skippedNoAccess());
        ArgumentCaptor<CampaignContact> saved = ArgumentCaptor.forClass(CampaignContact.class);
        verify(members).save(saved.capture());
        assertSame(visible, saved.getValue().getContact());
    }

    @Test
    void aCampaignWithoutAJourneyCopiesWithout() {
        emailsSaveAsNew();
        when(emails.findByCampaignIdOrderByPositionAscCreatedAtAsc(source.getId())).thenReturn(List.of(sourceEmail("A", 0, "<p>x</p>")));
        when(attachments.findByCampaignEmailIdOrderByCreatedAtAscIdAsc(any())).thenReturn(List.of());
        when(members.findAllByCampaignId(source.getId())).thenReturn(List.of());

        cloner.clone(source.getId(), new CloneRequest("Plain", true, true), user);

        assertNull(created.getJourney());
        verify(campaigns, never()).save(any());
    }

    @Test
    void aNameIsRequiredAndTheCampaignMustExist() {
        assertThrows(IllegalArgumentException.class, () -> cloner.clone(source.getId(), new CloneRequest(" ", true, true), user));
        assertThrows(IllegalArgumentException.class, () -> cloner.clone(source.getId(), null, user));
        assertThrows(ResourceNotFoundException.class, () -> cloner.clone(UUID.randomUUID(), new CloneRequest("N", true, true), user));
        verify(campaignService, never()).create(any(), any());
    }
}

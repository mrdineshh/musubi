package com.econz.crm.campaign;

import com.econz.crm.access.RecordAccessService;
import com.econz.crm.campaign.CampaignDtos.*;
import com.econz.crm.common.exception.ForbiddenException;
import com.econz.crm.common.service.HtmlSanitizerService;
import com.econz.crm.contact.Contact;
import com.econz.crm.contact.ContactRepository;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import com.econz.crm.user.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.ArgumentMatchers.anyIterable;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

class CampaignServiceTest {

    private CampaignRepository campaigns;
    private CampaignContactRepository links;
    private CampaignEmailRepository emails;
    private ContactRepository contacts;
    private UserRepository users;
    private RecordAccessService access;
    private RbacService rbac;
    private HtmlSanitizerService sanitizer;
    private CampaignProperties props;
    private CampaignSendRepository sends;
    private EmailSuppressionRepository suppressions;
    private CampaignEmailAttachmentRepository attachmentRepository;
    private CampaignService service;

    private final User owner = User.builder().id(UUID.randomUUID()).name("Owner").email("o@x.com").build();
    private final User other = User.builder().id(UUID.randomUUID()).name("Other").email("t@x.com").build();

    @BeforeEach
    void setUp() {
        campaigns = mock(CampaignRepository.class);
        links = mock(CampaignContactRepository.class);
        emails = mock(CampaignEmailRepository.class);
        contacts = mock(ContactRepository.class);
        users = mock(UserRepository.class);
        access = mock(RecordAccessService.class);
        rbac = mock(RbacService.class);
        when(rbac.canRunCampaigns(any())).thenReturn(true);
        sanitizer = mock(HtmlSanitizerService.class);
        when(sanitizer.sanitize(any())).thenAnswer(i -> i.getArgument(0));
        when(campaigns.save(any(Campaign.class))).thenAnswer(i -> {
            Campaign c = i.getArgument(0);
            if (c.getId() == null) c.setId(UUID.randomUUID());
            return c;
        });
        when(emails.save(any(CampaignEmail.class))).thenAnswer(i -> i.getArgument(0));
        props = new CampaignProperties();
        sends = mock(CampaignSendRepository.class);
        suppressions = mock(EmailSuppressionRepository.class);
        attachmentRepository = mock(CampaignEmailAttachmentRepository.class);
        when(attachmentRepository.infoByEmailIds(any())).thenReturn(List.of());
        service = new CampaignService(campaigns, mock(com.econz.crm.notification.NotificationService.class), links, emails, contacts, users, access, rbac, sanitizer, props, sends, suppressions,
                mock(CampaignEngagementService.class), mock(CampaignJourneyService.class), new MarketingHtmlSanitizer(),
                mock(com.econz.crm.access.VisibilityScopeHelper.class), attachmentRepository, mock(CampaignStepEntryRepository.class));
    }

    private Campaign campaign(CampaignStatus status) {
        Campaign c = new Campaign();
        c.setId(UUID.randomUUID());
        c.setName("Spring launch");
        c.setOwner(owner);
        c.setStatus(status);
        when(campaigns.findById(c.getId())).thenReturn(Optional.of(c));
        return c;
    }

    private static CampaignRequest request(String name, LocalDate start, LocalDate end) {
        return new CampaignRequest(name, " desc ", " goal ", null, start, end);
    }

    private static Contact contact(String email) {
        Contact c = new Contact();
        c.setId(UUID.randomUUID());
        c.setEmail(email);
        return c;
    }

    private CampaignContact member(Campaign c, Contact contact, String uploadedEmail) {
        CampaignContact m = new CampaignContact();
        m.setId(UUID.randomUUID());
        m.setCampaign(c);
        m.setContact(contact);
        m.setEmail(uploadedEmail);
        when(links.findByIdAndCampaignId(m.getId(), c.getId())).thenReturn(Optional.of(m));
        return m;
    }

    @Test
    void removingAnUploadedPersonCancelsWhatIsQueuedForThemAndDeletesTheRow() {
        Campaign c = campaign(CampaignStatus.DRAFT);
        CampaignContact m = member(c, null, "guest@example.com");

        service.removeMember(c.getId(), m.getId(), owner);

        verify(sends).skipQueuedForAddress(c.getId(), "guest@example.com");
        verify(links).delete(m);
    }

    @Test
    void removingACrmContactMemberUsesTheContactsAddress() {
        Campaign c = campaign(CampaignStatus.DRAFT);
        CampaignContact m = member(c, contact("Asha@Example.com"), null);

        service.removeMember(c.getId(), m.getId(), owner);

        verify(sends).skipQueuedForAddress(c.getId(), "asha@example.com");
        verify(links).delete(m);
    }

    @Test
    void removingSomeoneAlreadyRemovedIsNotAnError() {
        Campaign c = campaign(CampaignStatus.DRAFT);
        UUID gone = UUID.randomUUID();
        when(links.findByIdAndCampaignId(gone, c.getId())).thenReturn(Optional.empty());

        assertDoesNotThrow(() -> service.removeMember(c.getId(), gone, owner));

        verify(links, never()).delete(any(CampaignContact.class));
        verify(sends, never()).skipQueuedForAddress(any(), any());
    }

    @Test
    void onlyTheOwnerOfAnEditableCampaignCanRemoveMembers() {
        Campaign c = campaign(CampaignStatus.DRAFT);
        CampaignContact m = member(c, null, "guest@example.com");
        assertThrows(ForbiddenException.class, () -> service.removeMember(c.getId(), m.getId(), other));

        Campaign done = campaign(CampaignStatus.COMPLETED);
        CampaignContact m2 = member(done, null, "guest@example.com");
        assertThrows(IllegalArgumentException.class, () -> service.removeMember(done.getId(), m2.getId(), owner));
        verify(links, never()).delete(any(CampaignContact.class));
    }

    @Test
    void createDefaultsToDraftOwnedByCreator() {
        CampaignView v = service.create(request("  Launch  ", null, null), owner);
        assertEquals("Launch", v.name());
        assertEquals(CampaignStatus.DRAFT, v.status());
        assertEquals(owner.getId(), v.ownerId());
        assertEquals("desc", v.description());
    }

    @Test
    void createRejectsBlankNameAndReversedDates() {
        assertThrows(IllegalArgumentException.class, () -> service.create(request(" ", null, null), owner));
        assertThrows(IllegalArgumentException.class, () -> service.create(
                request("X", LocalDate.of(2026, 5, 2), LocalDate.of(2026, 5, 1)), owner));
    }

    @Test
    void assigningToAnotherUserNeedsManagePermission() {
        CampaignRequest req = new CampaignRequest("X", null, null, other.getId(), null, null);
        when(rbac.hasPermission(owner, "campaign.manage")).thenReturn(false);
        assertThrows(ForbiddenException.class, () -> service.create(req, owner));

        when(rbac.hasPermission(owner, "campaign.manage")).thenReturn(true);
        when(users.findById(other.getId())).thenReturn(Optional.of(other));
        assertEquals(other.getId(), service.create(req, owner).ownerId());
    }

    @Test
    void onlyTheOwnerCanUpdateEvenForCampaignManagers() {
        Campaign c = campaign(CampaignStatus.DRAFT);
        when(rbac.hasPermission(other, "campaign.manage")).thenReturn(true);
        when(rbac.hasPermission(other, "campaign.edit")).thenReturn(true);
        assertThrows(ForbiddenException.class, () -> service.update(c.getId(), request("New", null, null), other));
        assertFalse(service.get(c.getId(), other).canEdit());

        assertEquals("New", service.update(c.getId(), request("New", null, null), owner).name());
    }

    @Test
    void completedOrArchivedCampaignCannotBeEdited() {
        Campaign archived = campaign(CampaignStatus.ARCHIVED);
        assertThrows(IllegalArgumentException.class,
                () -> service.update(archived.getId(), request("New", null, null), owner));
        assertThrows(IllegalArgumentException.class,
                () -> service.createEmail(archived.getId(), new EmailRequest("E", "S", null, "<p>x</p>", null), owner));
    }

    @Test
    void cannotActivateWhileSendingIsDisabled() {
        Campaign c = campaign(CampaignStatus.DRAFT);
        assertThrows(IllegalArgumentException.class,
                () -> service.changeStatus(c.getId(), CampaignStatus.ACTIVE, owner));
        assertEquals(CampaignStatus.DRAFT, c.getStatus());
    }

    @Test
    void schedulingIsNotAvailableYet() {
        props.setSendingEnabled(true);
        Campaign c = campaign(CampaignStatus.DRAFT);
        assertThrows(IllegalArgumentException.class,
                () -> service.changeStatus(c.getId(), CampaignStatus.SCHEDULED, owner));
    }

    @Test
    void activationNeedsAnAudienceAndReadyEmails() {
        props.setSendingEnabled(true);
        Campaign c = campaign(CampaignStatus.DRAFT);

        when(links.countByCampaignId(c.getId())).thenReturn(0L);
        assertThrows(IllegalArgumentException.class, () -> service.changeStatus(c.getId(), CampaignStatus.ACTIVE, owner));

        when(links.countByCampaignId(c.getId())).thenReturn(3L);
        when(emails.findByCampaignIdOrderByPositionAscCreatedAtAsc(c.getId())).thenReturn(List.of());
        assertThrows(IllegalArgumentException.class, () -> service.changeStatus(c.getId(), CampaignStatus.ACTIVE, owner));

        CampaignEmail email = new CampaignEmail();
        email.setName("Welcome");
        email.setSubject("Hi");
        email.setBodyHtml("");
        when(emails.findByCampaignIdOrderByPositionAscCreatedAtAsc(c.getId())).thenReturn(List.of(email));
        assertThrows(IllegalArgumentException.class, () -> service.changeStatus(c.getId(), CampaignStatus.ACTIVE, owner));

        email.setBodyHtml("<p>Hello</p>");
        assertEquals(CampaignStatus.ACTIVE, service.changeStatus(c.getId(), CampaignStatus.ACTIVE, owner).status());
    }

    @Test
    void statusTransitionsFollowTheAllowedGraph() {
        Campaign draft = campaign(CampaignStatus.DRAFT);
        assertThrows(IllegalArgumentException.class,
                () -> service.changeStatus(draft.getId(), CampaignStatus.COMPLETED, owner));
        assertEquals(CampaignStatus.ARCHIVED, service.changeStatus(draft.getId(), CampaignStatus.ARCHIVED, owner).status());
        assertEquals(CampaignStatus.DRAFT, service.changeStatus(draft.getId(), CampaignStatus.DRAFT, owner).status());
    }

    @Test
    void liveCampaignMustBePausedBeforeDelete() {
        Campaign c = campaign(CampaignStatus.ACTIVE);
        assertThrows(IllegalArgumentException.class, () -> service.delete(c.getId(), owner));
        verify(campaigns, never()).delete(any());

        Campaign draft = campaign(CampaignStatus.DRAFT);
        service.delete(draft.getId(), owner);
        verify(campaigns).delete(draft);
    }

    @Test
    void addContactsSkipsDuplicatesMissingEmailAndInvisibleContacts() {
        Campaign c = campaign(CampaignStatus.DRAFT);
        Contact fine = contact("a@x.com");
        Contact already = contact("b@x.com");
        Contact noEmail = contact(" ");
        Contact hidden = contact("h@x.com");
        UUID unknown = UUID.randomUUID();
        List<UUID> ids = List.of(fine.getId(), already.getId(), noEmail.getId(), hidden.getId(), unknown);

        when(links.findExistingContactIds(eq(c.getId()), anyCollection())).thenReturn(List.of(already.getId()));
        when(contacts.findAllById(anyIterable())).thenReturn(List.of(fine, already, noEmail, hidden));
        when(access.canViewContact(owner, fine)).thenReturn(true);
        when(access.canViewContact(owner, hidden)).thenReturn(false);

        AddContactsResult r = service.addContacts(c.getId(), ids, owner);

        assertEquals(1, r.added());
        assertEquals(1, r.alreadyInCampaign());
        assertEquals(3, r.skipped()); // no email, not visible, unknown id
        verify(links, times(1)).save(any(CampaignContact.class));
    }

    @Test
    void addContactsRequiresASelection() {
        Campaign c = campaign(CampaignStatus.DRAFT);
        assertThrows(IllegalArgumentException.class, () -> service.addContacts(c.getId(), List.of(), owner));
        assertThrows(IllegalArgumentException.class, () -> service.addContacts(c.getId(), null, owner));
    }

    @Test
    void emailsAreAppendedAndSanitized() {
        Campaign c = campaign(CampaignStatus.DRAFT);
        when(emails.maxPosition(c.getId())).thenReturn(2);
        when(sanitizer.sanitize("<p>hi</p><script>x</script>")).thenReturn("<p>hi</p>");

        EmailView v = service.createEmail(c.getId(),
                new EmailRequest(" Welcome ", " Hello ", null, "<p>hi</p><script>x</script>", null), owner);

        assertEquals(3, v.position());
        assertEquals("Welcome", v.name());
        assertEquals("Hello", v.subject());
        assertEquals("<p>hi</p>", v.bodyHtml());
    }

    @Test
    void emailRequiresNameAndSubject() {
        Campaign c = campaign(CampaignStatus.DRAFT);
        assertThrows(IllegalArgumentException.class,
                () -> service.createEmail(c.getId(), new EmailRequest("", "S", null, "", null), owner));
        assertThrows(IllegalArgumentException.class,
                () -> service.createEmail(c.getId(), new EmailRequest("E", " ", null, "", null), owner));
    }

    @Test
    void anHtmlDesignIsCleanedWithoutLosingItsStylesAndMustShowSomething() {
        Campaign c = campaign(CampaignStatus.DRAFT);
        when(emails.maxPosition(c.getId())).thenReturn(-1);
        String design = "<html><head><style>@media (max-width:600px){p{color:red}}</style></head>"
                + "<body><p>Hi</p><script>steal()</script></body></html>";

        EmailView v = service.createEmail(c.getId(),
                new EmailRequest("Sale", "Hi", null, design, CampaignEmail.ContentType.HTML), owner);

        assertEquals(CampaignEmail.ContentType.HTML, v.contentType());
        assertTrue(v.bodyHtml().contains("@media (max-width:600px)"));
        assertFalse(v.bodyHtml().contains("<script"));
        assertThrows(IllegalArgumentException.class, () -> service.createEmail(c.getId(),
                new EmailRequest("Empty", "Hi", null, "<html><body></body></html>", CampaignEmail.ContentType.HTML), owner));
    }

    // ─── Scheduled start and end ───────────────────────────────────────────────

    private CampaignJourneyService journeyMock;
    private com.econz.crm.notification.NotificationService notifications;

    private CampaignService scheduling() {
        journeyMock = mock(CampaignJourneyService.class);
        notifications = mock(com.econz.crm.notification.NotificationService.class);
        return new CampaignService(campaigns, notifications, links, emails, contacts, users, access, rbac, sanitizer, props, sends, suppressions,
                mock(CampaignEngagementService.class), journeyMock, new MarketingHtmlSanitizer(),
                mock(com.econz.crm.access.VisibilityScopeHelper.class), attachmentRepository, mock(CampaignStepEntryRepository.class));
    }

    private void readyToRun(Campaign c) {
        props.setSendingEnabled(true);
        when(links.countByCampaignId(c.getId())).thenReturn(3L);
        CampaignEmail e = new CampaignEmail();
        e.setName("Welcome");
        e.setSubject("Hi");
        e.setBodyHtml("<p>Hi</p>");
        when(emails.findByCampaignIdOrderByPositionAscCreatedAtAsc(c.getId())).thenReturn(List.of(e));
    }

    @Test
    void aCampaignCannotBeScheduledWithoutAStartDateOrWithOneInThePast() {
        CampaignService svc = scheduling();
        Campaign c = campaign(CampaignStatus.DRAFT);
        assertThrows(IllegalArgumentException.class, () -> svc.changeStatus(c.getId(), CampaignStatus.SCHEDULED, owner));

        c.setStartDate(LocalDate.now(CampaignScheduleService.ZONE).minusDays(1));
        IllegalArgumentException e = assertThrows(IllegalArgumentException.class,
                () -> svc.changeStatus(c.getId(), CampaignStatus.SCHEDULED, owner));
        assertTrue(e.getMessage().contains("past"), e.getMessage());
    }

    @Test
    void aReadyCampaignCanBeScheduledAndScheduleCancelledBackToDraft() {
        CampaignService svc = scheduling();
        Campaign c = campaign(CampaignStatus.DRAFT);
        c.setStartDate(LocalDate.now(CampaignScheduleService.ZONE).plusDays(2));
        readyToRun(c);

        svc.changeStatus(c.getId(), CampaignStatus.SCHEDULED, owner);
        assertEquals(CampaignStatus.SCHEDULED, c.getStatus());
        verify(journeyMock).prepareActivation(c, owner);

        svc.changeStatus(c.getId(), CampaignStatus.DRAFT, owner);
        assertEquals(CampaignStatus.DRAFT, c.getStatus());
    }

    @Test
    void aScheduledCampaignStartsAndEnrolsContacts() {
        CampaignService svc = scheduling();
        Campaign c = campaign(CampaignStatus.SCHEDULED);
        readyToRun(c);
        when(campaigns.lockById(c.getId())).thenReturn(Optional.of(c));

        svc.startScheduled(c.getId());

        assertEquals(CampaignStatus.ACTIVE, c.getStatus());
        verify(journeyMock).prepareActivation(c, null);
        verify(journeyMock).enroll(c);
    }

    @Test
    void aScheduledCampaignThatCannotStartIsPausedAndTheOwnerIsTold() {
        CampaignService svc = scheduling();
        Campaign c = campaign(CampaignStatus.SCHEDULED);
        props.setSendingEnabled(true);
        when(links.countByCampaignId(c.getId())).thenReturn(0L); // audience was emptied after scheduling
        when(campaigns.lockById(c.getId())).thenReturn(Optional.of(c));

        svc.startScheduled(c.getId());

        assertEquals(CampaignStatus.PAUSED, c.getStatus());
        verify(journeyMock, never()).enroll(any());
        verify(notifications).notify(eq(owner), any(), any());
    }

    @Test
    void onlyScheduledCampaignsStart() {
        CampaignService svc = scheduling();
        Campaign c = campaign(CampaignStatus.PAUSED);
        when(campaigns.lockById(c.getId())).thenReturn(Optional.of(c));
        svc.startScheduled(c.getId());
        assertEquals(CampaignStatus.PAUSED, c.getStatus());
    }

    @Test
    void aCampaignWhoseEndDateHasPassedCannotBeActivatedResumedOrScheduled() {
        CampaignService svc = scheduling();
        LocalDate today = LocalDate.now(CampaignScheduleService.ZONE);
        for (CampaignStatus from : List.of(CampaignStatus.DRAFT, CampaignStatus.PAUSED, CampaignStatus.SCHEDULED)) {
            Campaign c = campaign(from);
            c.setStartDate(today.minusDays(9));
            c.setEndDate(today.minusDays(1));
            readyToRun(c);
            IllegalArgumentException e = assertThrows(IllegalArgumentException.class,
                    () -> svc.changeStatus(c.getId(), CampaignStatus.ACTIVE, owner));
            assertTrue(e.getMessage().contains("end date"), e.getMessage());
            assertEquals(from, c.getStatus());
        }
        Campaign draft = campaign(CampaignStatus.DRAFT);
        draft.setStartDate(today.minusDays(9));
        draft.setEndDate(today.minusDays(1));
        assertThrows(IllegalArgumentException.class, () -> svc.changeStatus(draft.getId(), CampaignStatus.SCHEDULED, owner));
        verify(journeyMock, never()).enroll(any());
        // it can still be put away
        svc.changeStatus(draft.getId(), CampaignStatus.ARCHIVED, owner);
        assertEquals(CampaignStatus.ARCHIVED, draft.getStatus());
    }

    @Test
    void theEndDateItselfStillAllowsActivating() {
        CampaignService svc = scheduling();
        Campaign c = campaign(CampaignStatus.DRAFT);
        c.setEndDate(LocalDate.now(CampaignScheduleService.ZONE));
        readyToRun(c);
        svc.changeStatus(c.getId(), CampaignStatus.ACTIVE, owner);
        assertEquals(CampaignStatus.ACTIVE, c.getStatus());
    }

    @Test
    void aScheduledCampaignThatIsAlreadyOverGoesBackToDraftAndSendsNothing() {
        CampaignService svc = scheduling();
        Campaign c = campaign(CampaignStatus.SCHEDULED);
        c.setEndDate(LocalDate.now(CampaignScheduleService.ZONE).minusDays(1));
        readyToRun(c);
        when(campaigns.lockById(c.getId())).thenReturn(Optional.of(c));

        svc.startScheduled(c.getId());

        assertEquals(CampaignStatus.DRAFT, c.getStatus());
        verify(journeyMock, never()).enroll(any());
        verify(notifications).notify(eq(owner), any(), any());
    }

    @Test
    void theOwnerOfADraftStartingTomorrowIsRemindedOncePerStartDate() {
        CampaignService svc = scheduling();
        LocalDate tomorrow = LocalDate.of(2026, 12, 11);
        Campaign c = campaign(CampaignStatus.DRAFT);
        c.setStartDate(tomorrow);

        svc.remindIfUnscheduled(c.getId(), tomorrow);

        var reminder = org.mockito.ArgumentCaptor.forClass(com.econz.crm.notification.NotificationService.Draft.class);
        verify(notifications).notify(eq(owner), any(), reminder.capture());
        assertTrue(reminder.getValue().message().contains("11/12/2026"), reminder.getValue().message());
        assertEquals("campaign-unscheduled-" + c.getId() + "-2026-12-11", reminder.getValue().dedupeKey());

        // not for one that was scheduled in the meantime, or whose date changed
        Campaign scheduled = campaign(CampaignStatus.SCHEDULED);
        scheduled.setStartDate(tomorrow);
        svc.remindIfUnscheduled(scheduled.getId(), tomorrow);
        c.setStartDate(tomorrow.plusDays(3));
        svc.remindIfUnscheduled(c.getId(), tomorrow);
        verify(notifications, times(1)).notify(any(), any(), any());
    }

    @Test
    void remindersGoOutOnlyShortlyAfterTheStartHourTheDayBefore() {
        CampaignService svc = mock(CampaignService.class);
        props.setSendingEnabled(true);
        CampaignScheduleService schedule = new CampaignScheduleService(campaigns, svc, props,
                mock(org.springframework.transaction.PlatformTransactionManager.class));
        Campaign c = campaign(CampaignStatus.DRAFT);
        LocalDate tomorrow = LocalDate.of(2026, 12, 11);
        when(campaigns.findByStatusAndStartDate(CampaignStatus.DRAFT, tomorrow)).thenReturn(List.of(c));
        var dayBefore = LocalDate.of(2026, 12, 10);

        schedule.runDue(dayBefore.atTime(props.getScheduleStartHour() - 1, 59).atZone(CampaignScheduleService.ZONE));
        schedule.runDue(dayBefore.atTime(props.getScheduleStartHour(), 20).atZone(CampaignScheduleService.ZONE));
        schedule.runDue(dayBefore.atTime(props.getScheduleStartHour() + 5, 0).atZone(CampaignScheduleService.ZONE));
        verify(svc, never()).remindIfUnscheduled(any(), any());

        schedule.runDue(dayBefore.atTime(props.getScheduleStartHour(), 1).atZone(CampaignScheduleService.ZONE));
        verify(svc).remindIfUnscheduled(c.getId(), tomorrow);
    }

    @Test
    void runningAndPausedCampaignsCompleteAfterTheirEndDateOnly() {
        CampaignService svc = scheduling();
        LocalDate today = LocalDate.of(2026, 12, 10);
        for (CampaignStatus st : List.of(CampaignStatus.ACTIVE, CampaignStatus.PAUSED)) {
            Campaign c = campaign(st);
            c.setEndDate(today.minusDays(1));
            when(campaigns.lockById(c.getId())).thenReturn(Optional.of(c));
            svc.endIfDue(c.getId(), today);
            assertEquals(CampaignStatus.COMPLETED, c.getStatus());
        }
        Campaign onTheDay = campaign(CampaignStatus.ACTIVE);
        onTheDay.setEndDate(today);
        when(campaigns.lockById(onTheDay.getId())).thenReturn(Optional.of(onTheDay));
        svc.endIfDue(onTheDay.getId(), today);
        assertEquals(CampaignStatus.ACTIVE, onTheDay.getStatus());

        Campaign draft = campaign(CampaignStatus.DRAFT);
        draft.setEndDate(today.minusDays(5));
        when(campaigns.lockById(draft.getId())).thenReturn(Optional.of(draft));
        svc.endIfDue(draft.getId(), today);
        assertEquals(CampaignStatus.DRAFT, draft.getStatus());
    }
}

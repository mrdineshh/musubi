package com.econz.crm.campaign;

import com.econz.crm.campaign.CampaignContact.JourneyStatus;
import com.econz.crm.campaign.JourneyDefinition.Action;
import com.econz.crm.campaign.JourneyDefinition.Check;
import com.econz.crm.campaign.JourneyDefinition.Step;
import com.econz.crm.campaign.JourneyDefinition.StepType;
import com.econz.crm.campaign.JourneyDefinition.Target;
import com.econz.crm.common.exception.ForbiddenException;
import com.econz.crm.contact.Contact;
import com.econz.crm.googleauth.GoogleTokenService;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.transaction.PlatformTransactionManager;

import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.Mockito.*;

/** Journey validation, the one-time sender approvals, and the engine walking a contact through the steps. */
class CampaignJourneyTest {

    private static final LocalDateTime NOW = LocalDateTime.of(2026, 11, 2, 9, 0);

    private CampaignContactRepository contacts;
    private CampaignRepository campaigns;
    private CampaignEmailRepository emails;
    private CampaignSendRepository sends;
    private CampaignEventRepository events;
    private EmailSuppressionRepository suppressions;
    private CampaignStepEntryRepository entries;
    private CampaignSenderApprovalRepository approvals;
    private CampaignJourneyEngine engine;

    private final User owner = User.builder().id(UUID.randomUUID()).name("Owner").email("owner@acme.com").build();
    private final User other = User.builder().id(UUID.randomUUID()).name("Other").email("other@acme.com").build();
    private Campaign campaign;
    private CampaignEmail welcome;
    private CampaignEmail reminder;
    private Contact contact;
    private CampaignContact link;

    @BeforeEach
    void setUp() {
        contacts = mock(CampaignContactRepository.class);
        campaigns = mock(CampaignRepository.class);
        emails = mock(CampaignEmailRepository.class);
        sends = mock(CampaignSendRepository.class);
        events = mock(CampaignEventRepository.class);
        suppressions = mock(EmailSuppressionRepository.class);
        entries = mock(CampaignStepEntryRepository.class);
        approvals = mock(CampaignSenderApprovalRepository.class);
        engine = new CampaignJourneyEngine(new CampaignProperties(), contacts, campaigns, emails, sends, events,
                suppressions, entries, approvals, mock(PlatformTransactionManager.class));

        campaign = new Campaign();
        campaign.setId(UUID.randomUUID());
        campaign.setOwner(owner);
        campaign.setStatus(CampaignStatus.ACTIVE);

        welcome = email("Welcome");
        reminder = email("Reminder");
        when(emails.findById(welcome.getId())).thenReturn(Optional.of(welcome));
        when(emails.findById(reminder.getId())).thenReturn(Optional.of(reminder));
        when(approvals.existsByCampaignIdAndUserId(campaign.getId(), owner.getId())).thenReturn(true);
        when(sends.save(any(CampaignSend.class))).thenAnswer(i -> {
            CampaignSend s = i.getArgument(0);
            if (s.getId() == null) s.setId(UUID.randomUUID());
            return s;
        });
        when(sends.findByCampaignEmailIdAndToAddress(any(), any())).thenReturn(Optional.empty());

        contact = new Contact();
        contact.setId(UUID.randomUUID());
        contact.setEmail("Asha@Example.com");
        link = new CampaignContact();
        link.setCampaign(campaign);
        link.setContact(contact);
        link.setJourneyStatus(JourneyStatus.ACTIVE);
    }

    private CampaignEmail email(String name) {
        CampaignEmail e = new CampaignEmail();
        e.setId(UUID.randomUUID());
        e.setCampaign(campaign);
        e.setName(name);
        e.setSubject(name);
        e.setBodyHtml("<p>" + name + "</p>");
        return e;
    }

    private static Step send(CampaignEmail e) {
        Step s = new Step();
        s.setType(StepType.SEND_EMAIL);
        s.setEmailId(e.getId());
        return s;
    }

    private static Step waitMinutes(int minutes) {
        Step s = new Step();
        s.setType(StepType.WAIT);
        s.setWaitMinutes(minutes);
        return s;
    }

    private static Step end() {
        Step s = new Step();
        s.setType(StepType.END);
        return s;
    }

    private static Step condition(Check check, Target onMatch, Target onNoMatch) {
        Step s = new Step();
        s.setType(StepType.CONDITION);
        s.setCheck(check);
        s.setOnMatch(onMatch);
        s.setOnNoMatch(onNoMatch);
        return s;
    }

    private JourneyDefinition journey(Step... steps) {
        JourneyDefinition j = new JourneyDefinition();
        j.setSteps(new ArrayList<>(Arrays.asList(steps)));
        campaign.setJourney(j);
        return j;
    }

    private CampaignSend sentSend(CampaignEmail e) {
        CampaignSend s = new CampaignSend();
        s.setId(UUID.randomUUID());
        s.setCampaignEmail(e);
        s.setStatus(CampaignSend.Status.SENT);
        when(sends.findByCampaignEmailIdAndToAddress(e.getId(), "asha@example.com")).thenReturn(Optional.of(s));
        return s;
    }

    // ─── Validation ────────────────────────────────────────────────────────────

    private Set<UUID> ids() {
        return Set.of(welcome.getId(), reminder.getId());
    }

    @Test
    void aValidJourneyPassesAndEmptyBranchesDefaultToContinue() {
        JourneyDefinition j = journey(send(welcome), waitMinutes(60), condition(Check.NOT_OPENED, null, null), send(reminder));
        JourneyValidator.validate(j, ids());
        Step c = j.getSteps().get(2);
        assertEquals(Action.CONTINUE, c.getOnMatch().getAction());
        assertEquals(Action.CONTINUE, c.getOnNoMatch().getAction());
    }

    @Test
    void invalidJourneysAreRejected() {
        assertThrows(IllegalArgumentException.class, () -> JourneyValidator.validate(new JourneyDefinition(), ids()));
        assertThrows(IllegalArgumentException.class,
                () -> JourneyValidator.validate(journey(waitMinutes(5), send(welcome)), ids()), "must start with an email");
        assertThrows(IllegalArgumentException.class,
                () -> JourneyValidator.validate(journey(send(welcome), send(welcome)), ids()), "same email twice");
        assertThrows(IllegalArgumentException.class,
                () -> JourneyValidator.validate(journey(send(email("Foreign"))), ids()), "email of another campaign");
        assertThrows(IllegalArgumentException.class,
                () -> JourneyValidator.validate(journey(send(welcome), waitMinutes(0)), ids()));
        assertThrows(IllegalArgumentException.class,
                () -> JourneyValidator.validate(journey(send(welcome), waitMinutes(JourneyValidator.MAX_WAIT_MINUTES + 1)), ids()));
        assertThrows(IllegalArgumentException.class,
                () -> JourneyValidator.validate(journey(send(welcome), condition(null, null, null)), ids()));
    }

    @Test
    void branchesCanOnlyJumpForward() {
        assertThrows(IllegalArgumentException.class, () -> JourneyValidator.validate(
                journey(send(welcome), condition(Check.OPENED, Target.of(Action.GOTO, 0), null)), ids()), "backwards");
        assertThrows(IllegalArgumentException.class, () -> JourneyValidator.validate(
                journey(send(welcome), condition(Check.OPENED, Target.of(Action.GOTO, 1), null)), ids()), "to itself");
        assertThrows(IllegalArgumentException.class, () -> JourneyValidator.validate(
                journey(send(welcome), condition(Check.OPENED, Target.of(Action.GOTO, 9), null)), ids()), "past the end");
        assertDoesNotThrow(() -> JourneyValidator.validate(
                journey(send(welcome), condition(Check.OPENED, Target.of(Action.GOTO, 2), null), send(reminder)), ids()));
    }

    // ─── Engine ────────────────────────────────────────────────────────────────

    @Test
    void theFirstEmailIsQueuedAndTheContactWaitsForItsDelivery() {
        JourneyDefinition j = journey(send(welcome), waitMinutes(60), end());

        engine.advance(link, campaign, j, NOW);

        ArgumentCapturer.verifyQueued(sends, "asha@example.com", welcome);
        assertEquals(0, link.getCurrentStep());
        assertEquals(JourneyStatus.ACTIVE, link.getJourneyStatus());
        assertEquals(NOW.plus(CampaignJourneyEngine.SEND_POLL), link.getNextRunAt());
        verify(entries).save(any(CampaignStepEntry.class));
    }

    @Test
    void onceDeliveredTheContactMovesOnAndWaitsTheConfiguredTime() {
        JourneyDefinition j = journey(send(welcome), waitMinutes(2880), end());
        CampaignSend s = sentSend(welcome);

        engine.advance(link, campaign, j, NOW);

        assertEquals(s.getId(), link.getLastSendId());
        assertEquals(2, link.getCurrentStep());
        assertEquals(NOW.plusMinutes(2880), link.getNextRunAt());
        assertEquals(JourneyStatus.ACTIVE, link.getJourneyStatus());
    }

    @Test
    void notOpenedGoesToTheReminderAndOpenedEndsTheJourney() {
        JourneyDefinition j = journey(send(welcome), waitMinutes(60),
                condition(Check.NOT_OPENED, Target.of(Action.GOTO, 3), Target.of(Action.END, null)), send(reminder));
        CampaignSend s = sentSend(welcome);
        link.setLastSendId(s.getId());
        link.setCurrentStep(2);

        // Not opened: the condition matches and the reminder is queued.
        when(events.existsBySendIdAndTypeIn(eq(s.getId()), anyCollection())).thenReturn(false);
        engine.advance(link, campaign, j, NOW);
        assertEquals(3, link.getCurrentStep());
        ArgumentCapturer.verifyQueued(sends, "asha@example.com", reminder);

        // Opened: the other branch ends the journey for this contact.
        link.setJourneyStatus(JourneyStatus.ACTIVE);
        link.setCurrentStep(2);
        when(events.existsBySendIdAndTypeIn(eq(s.getId()), anyCollection())).thenReturn(true);
        engine.advance(link, campaign, j, NOW);
        assertEquals(JourneyStatus.COMPLETED, link.getJourneyStatus());
    }

    @Test
    void clickedAndRepliedConditionsReadTheirOwnEvents() {
        JourneyDefinition j = journey(send(welcome),
                condition(Check.CLICKED, Target.of(Action.END, null), Target.of(Action.CONTINUE, null)), send(reminder));
        j.setStopOnReply(false);
        CampaignSend s = sentSend(welcome);
        link.setLastSendId(s.getId());
        link.setCurrentStep(1);
        when(events.existsBySendIdAndType(s.getId(), CampaignEvent.Type.CLICK)).thenReturn(true);

        engine.advance(link, campaign, j, NOW);

        assertEquals(JourneyStatus.COMPLETED, link.getJourneyStatus());
    }

    @Test
    void theJourneyEndsAfterTheLastStep() {
        JourneyDefinition j = journey(send(welcome));
        sentSend(welcome);

        engine.advance(link, campaign, j, NOW);

        assertEquals(JourneyStatus.COMPLETED, link.getJourneyStatus());
        assertNull(link.getNextRunAt());
    }

    @Test
    void unsubscribedContactsLeaveBeforeAnythingIsSent() {
        JourneyDefinition j = journey(send(welcome));
        when(suppressions.existsById("asha@example.com")).thenReturn(true);

        engine.advance(link, campaign, j, NOW);

        assertEquals(JourneyStatus.EXITED, link.getJourneyStatus());
        assertEquals("UNSUBSCRIBED", link.getExitReason());
        verify(sends, never()).save(any());
    }

    @Test
    void anUploadedPersonWalksTheJourneyLikeAContact() {
        JourneyDefinition j = journey(send(welcome), waitMinutes(5), send(reminder));
        CampaignContact guest = new CampaignContact();
        guest.setId(UUID.randomUUID());
        guest.setCampaign(campaign);
        guest.setEmail("Guest@Example.com");
        guest.setFirstName("Gu");
        guest.setJourneyStatus(JourneyStatus.ACTIVE);

        engine.advance(guest, campaign, j, NOW);

        ArgumentCaptor<CampaignSend> saved = ArgumentCaptor.forClass(CampaignSend.class);
        verify(sends).save(saved.capture());
        assertNull(saved.getValue().getContact());
        assertTrue(saved.getValue().isImportedRecipient());
        assertEquals("guest@example.com", saved.getValue().getToAddress());
        assertEquals("Gu", saved.getValue().getRecipientFirstName());
        ArgumentCaptor<CampaignStepEntry> entry = ArgumentCaptor.forClass(CampaignStepEntry.class);
        verify(entries).save(entry.capture());
        assertEquals(guest.getId(), entry.getValue().getMemberId(), "the funnel counts the audience member, not a contact");
    }

    @Test
    void repliesStopTheJourneyUnlessTheJourneyAsksToKeepGoing() {
        JourneyDefinition j = journey(send(welcome), waitMinutes(5), send(reminder));
        when(events.hasReplied(campaign.getId(), "asha@example.com")).thenReturn(true);

        engine.advance(link, campaign, j, NOW);
        assertEquals(JourneyStatus.EXITED, link.getJourneyStatus());
        assertEquals("REPLIED", link.getExitReason());

        link.setJourneyStatus(JourneyStatus.ACTIVE);
        link.setExitReason(null);
        j.setStopOnReply(false);
        engine.advance(link, campaign, j, NOW);
        assertEquals(JourneyStatus.ACTIVE, link.getJourneyStatus());
    }

    @Test
    void theJourneyEmailIsQueuedFromTheCampaignOwnerEvenIfTheEmailNamesAnotherSender() {
        welcome.setSender(other);
        JourneyDefinition j = journey(send(welcome));

        engine.advance(link, campaign, j, NOW);

        org.mockito.ArgumentCaptor<CampaignSend> saved = org.mockito.ArgumentCaptor.forClass(CampaignSend.class);
        verify(sends).save(saved.capture());
        assertEquals(owner, saved.getValue().getSender());
    }

    @Test
    void anOwnerWhoHasNotApprovedNeverSends() {
        JourneyDefinition j = journey(send(welcome));
        when(approvals.existsByCampaignIdAndUserId(campaign.getId(), owner.getId())).thenReturn(false);

        engine.advance(link, campaign, j, NOW);

        assertEquals("SENDER_NOT_APPROVED", link.getExitReason());
        verify(sends, never()).save(any());
    }

    @Test
    void aFailedEmailEndsTheJourneyForThatContact() {
        JourneyDefinition j = journey(send(welcome), send(reminder));
        CampaignSend s = sentSend(welcome);
        s.setStatus(CampaignSend.Status.FAILED);

        engine.advance(link, campaign, j, NOW);

        assertEquals("SEND_FAILED", link.getExitReason());
    }

    @Test
    void campaignsCompleteOnlyWhenEveryContactHasFinished() {
        journey(send(welcome));
        when(campaigns.findById(campaign.getId())).thenReturn(Optional.of(campaign));
        when(contacts.countByCampaignId(campaign.getId())).thenReturn(3L);

        when(contacts.countUnfinished(campaign.getId())).thenReturn(1L);
        engine.completeIfFinished(campaign.getId());
        assertEquals(CampaignStatus.ACTIVE, campaign.getStatus());

        when(contacts.countUnfinished(campaign.getId())).thenReturn(0L);
        engine.completeIfFinished(campaign.getId());
        assertEquals(CampaignStatus.COMPLETED, campaign.getStatus());
    }

    @Test
    void theEngineTreatsContactsAsDueSlightlyEarlySoAMinuteWaitIsAboutAMinute() {
        CampaignProperties on = new CampaignProperties();
        on.setSendingEnabled(true);
        CampaignJourneyEngine running = new CampaignJourneyEngine(on, contacts, campaigns, emails, sends, events,
                suppressions, entries, approvals, mock(PlatformTransactionManager.class));
        when(contacts.lockDue(any(), anyInt())).thenReturn(List.of());

        LocalDateTime before = LocalDateTime.now(ZoneOffset.UTC);
        running.tick();

        org.mockito.ArgumentCaptor<LocalDateTime> due = org.mockito.ArgumentCaptor.forClass(LocalDateTime.class);
        verify(contacts).lockDue(due.capture(), anyInt());
        long ahead = java.time.Duration.between(before, due.getValue()).getSeconds();
        assertTrue(ahead >= 29 && ahead <= 32, "due window should look about 30 seconds ahead but was " + ahead);
    }

    // ─── Approvals ─────────────────────────────────────────────────────────────

    private CampaignJourneyService service(RbacService rbac, GoogleTokenService tokens) {
        return new CampaignJourneyService(campaigns, emails, approvals, contacts, entries, rbac, tokens);
    }

    private void withEmails() {
        when(emails.findByCampaignIdOrderByPositionAscCreatedAtAsc(campaign.getId())).thenReturn(List.of(welcome, reminder));
        when(campaigns.findById(campaign.getId())).thenReturn(Optional.of(campaign));
        when(campaigns.save(any(Campaign.class))).thenAnswer(i -> i.getArgument(0));
    }

    @Test
    void theJourneyCanBeEditedUntilTheCampaignIsFinished() {
        withEmails();
        RbacService rbac = mock(RbacService.class);
        when(rbac.canRunCampaigns(any())).thenReturn(true);
        CampaignJourneyService svc = service(rbac, mock(GoogleTokenService.class));

        campaign.setStatus(CampaignStatus.COMPLETED);
        assertThrows(IllegalArgumentException.class, () -> svc.save(campaign.getId(), journey(send(welcome)), owner));
        campaign.setStatus(CampaignStatus.ARCHIVED);
        assertThrows(IllegalArgumentException.class, () -> svc.save(campaign.getId(), journey(send(welcome)), owner));

        campaign.setStatus(CampaignStatus.DRAFT);
        assertTrue(svc.save(campaign.getId(), journey(send(welcome)), owner).editable());
        assertThrows(ForbiddenException.class, () -> svc.save(campaign.getId(), journey(send(welcome)), other));
    }

    /** A campaign that is running with a journey, whose owner has approved, and where the given positions have been reached. */
    private CampaignJourneyService runningWith(CampaignStatus status, JourneyDefinition saved, Integer... reached) {
        withEmails();
        campaign.setStatus(status);
        campaign.setJourney(saved);
        RbacService rbac = mock(RbacService.class);
        when(rbac.canRunCampaigns(any())).thenReturn(true);
        GoogleTokenService tokens = mock(GoogleTokenService.class);
        when(tokens.hasServerConnection(any())).thenReturn(true);
        when(approvals.existsByCampaignIdAndUserId(campaign.getId(), owner.getId())).thenReturn(true);
        when(approvals.findByCampaignId(campaign.getId())).thenReturn(List.of(new CampaignSenderApproval(campaign.getId(), owner.getId())));
        when(entries.enteredSteps(campaign.getId())).thenReturn(List.of(reached));
        return service(rbac, tokens);
    }

    @Test
    void aRunningCampaignKeepsTheStepsPeopleHaveReachedAndLocksItsContactsWhileSaving() {
        JourneyDefinition saved = journey(send(welcome), waitMinutes(60), send(reminder));
        CampaignJourneyService svc = runningWith(CampaignStatus.ACTIVE, saved, 0, 1);

        // the reminder (position 2) has not been reached: it may change, and a new step may follow it
        JourneyDefinition edited = journey(send(welcome), waitMinutes(60), send(reminder), waitMinutes(120));
        campaign.setJourney(saved);
        assertDoesNotThrow(() -> svc.save(campaign.getId(), edited, owner));
        verify(contacts).lockAllOf(campaign.getId());

        // the wait (position 1) has been reached: its time cannot change
        JourneyDefinition changed = journey(send(welcome), waitMinutes(999), send(reminder));
        campaign.setJourney(saved);
        IllegalArgumentException e = assertThrows(IllegalArgumentException.class, () -> svc.save(campaign.getId(), changed, owner));
        assertTrue(e.getMessage().contains("Step 2 (Wait)"), e.getMessage());
    }

    @Test
    void aRunningCampaignWithoutAJourneyCannotGetOne() {
        withEmails();
        campaign.setStatus(CampaignStatus.ACTIVE);
        campaign.setJourney(null);
        RbacService rbac = mock(RbacService.class);
        when(rbac.canRunCampaigns(any())).thenReturn(true);
        CampaignJourneyService svc = service(rbac, mock(GoogleTokenService.class));

        JourneyDefinition attempt = journey(send(welcome));
        campaign.setJourney(null);
        IllegalArgumentException e = assertThrows(IllegalArgumentException.class, () -> svc.save(campaign.getId(), attempt, owner));
        assertTrue(e.getMessage().contains("without a journey"), e.getMessage());
    }

    @Test
    void aPausedCampaignsJourneyCanBeEditedToo() {
        JourneyDefinition saved = journey(send(welcome), waitMinutes(60), send(reminder));
        CampaignJourneyService svc = runningWith(CampaignStatus.PAUSED, saved, 0);
        JourneyDefinition edited = journey(send(welcome), waitMinutes(5), send(reminder));
        campaign.setJourney(saved);
        assertDoesNotThrow(() -> svc.save(campaign.getId(), edited, owner));
    }

    @Test
    void theJourneyViewListsTheReachedStepsAndIsEditableWhileRunning() {
        JourneyDefinition saved = journey(send(welcome), waitMinutes(60), send(reminder));
        CampaignJourneyService svc = runningWith(CampaignStatus.ACTIVE, saved, 1, 0);
        CampaignJourneyService.JourneyView v = svc.get(campaign.getId(), owner);
        assertEquals(List.of(0, 1), v.lockedSteps());
        assertTrue(v.editable());
    }

    /** Clicking Activate or Schedule is not an approval: the owner approves first, on the Journey tab. */
    @Test
    void activatingNeverApprovesForTheOwner() {
        withEmails();
        journey(send(welcome), waitMinutes(60), send(reminder));
        RbacService rbac = mock(RbacService.class);
        when(rbac.canRunCampaigns(any())).thenReturn(true);
        GoogleTokenService tokens = mock(GoogleTokenService.class);
        when(tokens.hasServerConnection(any())).thenReturn(true);
        when(approvals.findByCampaignId(campaign.getId())).thenReturn(List.of());
        CampaignJourneyService svc = service(rbac, tokens);

        IllegalArgumentException e = assertThrows(IllegalArgumentException.class, () -> svc.prepareActivation(campaign, owner));

        assertTrue(e.getMessage().startsWith("Approve sending first"), e.getMessage());
        assertTrue(svc.awaitingApproval(campaign));
        // the schedule job has nobody signed in, and does not start it either
        assertThrows(IllegalArgumentException.class, () -> svc.prepareActivation(campaign, null));
        verify(approvals, never()).save(any(CampaignSenderApproval.class));
    }

    @Test
    void anApprovedJourneyCanBeActivated() {
        CampaignJourneyService svc = runningWith(CampaignStatus.DRAFT, journey(send(welcome)));
        assertDoesNotThrow(() -> svc.prepareActivation(campaign, owner));
        assertDoesNotThrow(() -> svc.prepareActivation(campaign, null));
        assertFalse(svc.awaitingApproval(campaign));
    }

    @Test
    void aPausedJourneyCanBeSavedBeforeItIsApprovedButARunningOneCannot() {
        withEmails();
        RbacService rbac = mock(RbacService.class);
        when(rbac.canRunCampaigns(any())).thenReturn(true);
        GoogleTokenService tokens = mock(GoogleTokenService.class);
        when(tokens.hasServerConnection(any())).thenReturn(true);
        when(approvals.findByCampaignId(campaign.getId())).thenReturn(List.of());
        when(entries.enteredSteps(campaign.getId())).thenReturn(List.of());
        when(campaigns.save(campaign)).thenReturn(campaign);
        CampaignJourneyService svc = service(rbac, tokens);
        JourneyDefinition saved = journey(send(welcome));

        campaign.setStatus(CampaignStatus.PAUSED);
        assertDoesNotThrow(() -> svc.save(campaign.getId(), saved, owner));

        campaign.setStatus(CampaignStatus.ACTIVE);
        assertThrows(IllegalArgumentException.class, () -> svc.save(campaign.getId(), saved, owner));
        verify(approvals, never()).save(any(CampaignSenderApproval.class));
    }

    @Test
    void activationByAManagerWaitsForTheOwnersApproval() {
        withEmails();
        journey(send(welcome), waitMinutes(60), send(reminder));
        RbacService rbac = mock(RbacService.class);
        when(rbac.canRunCampaigns(any())).thenReturn(true);
        when(rbac.hasPermission(any(), any())).thenReturn(true);
        GoogleTokenService tokens = mock(GoogleTokenService.class);
        when(tokens.hasServerConnection(any())).thenReturn(true);
        List<CampaignSenderApproval> stored = new ArrayList<>();
        when(approvals.existsByCampaignIdAndUserId(campaign.getId(), owner.getId())).thenAnswer(i -> !stored.isEmpty());
        when(approvals.findByCampaignId(campaign.getId())).thenAnswer(i -> List.copyOf(stored));
        when(approvals.save(any(CampaignSenderApproval.class))).thenAnswer(i -> {
            stored.add(i.getArgument(0));
            return i.getArgument(0);
        });
        CampaignJourneyService svc = service(rbac, tokens);

        IllegalArgumentException e = assertThrows(IllegalArgumentException.class, () -> svc.prepareActivation(campaign, other));

        assertTrue(e.getMessage().contains("Owner"), "the owner is who must approve");
        assertFalse(e.getMessage().contains("Other"), "a manager is not asked to approve");
        verify(approvals, never()).save(any(CampaignSenderApproval.class));
    }

    @Test
    void activationIsRefusedWhenASenderHasNotConnectedGoogle() {
        withEmails();
        journey(send(welcome));
        RbacService rbac = mock(RbacService.class);
        when(rbac.canRunCampaigns(any())).thenReturn(true);
        when(rbac.hasPermission(any(), any())).thenReturn(true);
        GoogleTokenService tokens = mock(GoogleTokenService.class);
        when(tokens.hasServerConnection(any())).thenReturn(false);

        assertThrows(IllegalArgumentException.class, () -> service(rbac, tokens).prepareActivation(campaign, owner));
    }

    @Test
    void onlyASenderCanApprove() {
        withEmails();
        journey(send(welcome));
        RbacService rbac = mock(RbacService.class);
        when(rbac.canRunCampaigns(any())).thenReturn(true);
        when(rbac.hasPermission(any(), any())).thenReturn(true);
        GoogleTokenService tokens = mock(GoogleTokenService.class);
        when(tokens.hasServerConnection(any())).thenReturn(true);
        when(approvals.existsByCampaignIdAndUserId(campaign.getId(), owner.getId())).thenReturn(false);
        CampaignJourneyService svc = service(rbac, tokens);

        assertThrows(ForbiddenException.class, () -> svc.approve(campaign.getId(), other));
        svc.approve(campaign.getId(), owner);
        verify(approvals).save(any(CampaignSenderApproval.class));
    }

    @Test
    void aRunningJourneyEmailNeedsTheOwnersApproval() {
        journey(send(welcome));
        CampaignJourneyService svc = service(mock(RbacService.class), mock(GoogleTokenService.class));
        when(approvals.existsByCampaignIdAndUserId(campaign.getId(), owner.getId())).thenReturn(false);

        assertThrows(IllegalArgumentException.class, () -> svc.requireSenderStillApproved(campaign, welcome));

        when(approvals.existsByCampaignIdAndUserId(campaign.getId(), owner.getId())).thenReturn(true);
        assertDoesNotThrow(() -> svc.requireSenderStillApproved(campaign, welcome));

        campaign.setStatus(CampaignStatus.DRAFT);
        when(approvals.existsByCampaignIdAndUserId(campaign.getId(), owner.getId())).thenReturn(false);
        assertDoesNotThrow(() -> svc.requireSenderStillApproved(campaign, welcome), "drafts are not running");
    }

    /** Small helper to check which send row the engine queued. */
    private static final class ArgumentCapturer {
        static void verifyQueued(CampaignSendRepository sends, String address, CampaignEmail email) {
            org.mockito.ArgumentCaptor<CampaignSend> c = org.mockito.ArgumentCaptor.forClass(CampaignSend.class);
            verify(sends, atLeastOnce()).save(c.capture());
            CampaignSend last = c.getValue();
            assertEquals(address, last.getToAddress());
            assertEquals(email, last.getCampaignEmail());
            assertEquals(CampaignSend.Status.QUEUED, last.getStatus());
        }
    }
}

package com.econz.crm.campaign;

import com.econz.crm.access.RecordAccessService;
import com.econz.crm.campaign.JourneyDefinition.Action;
import com.econz.crm.campaign.JourneyDefinition.Check;
import com.econz.crm.campaign.JourneyDefinition.Step;
import com.econz.crm.campaign.JourneyDefinition.StepType;
import com.econz.crm.campaign.JourneyDefinition.Target;
import com.econz.crm.common.exception.ResourceNotFoundException;
import com.econz.crm.user.User;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

/** What Gemini is told about a campaign. */
class CampaignDraftContextTest {

    private final CampaignRepository campaigns = mock(CampaignRepository.class);
    private final CampaignEmailRepository emails = mock(CampaignEmailRepository.class);
    private final RecordAccessService access = mock(RecordAccessService.class);
    private final CampaignDraftContext context = new CampaignDraftContext(campaigns, emails, access);
    private final User user = User.builder().id(UUID.randomUUID()).name("Asha").build();

    private Campaign campaign;
    private CampaignEmail intro;
    private CampaignEmail follow;
    private CampaignEmail reminder;

    @BeforeEach
    void setUp() {
        campaign = new Campaign();
        campaign.setId(UUID.randomUUID());
        campaign.setName("Enterprise campaign");
        campaign.setGoal("Book demos");
        campaign.setDescription("For IT leads of large companies.");
        campaign.setStartDate(LocalDate.of(2026, 12, 1));
        campaign.setEndDate(LocalDate.of(2026, 12, 31));
        intro = email("Intro", "Meet us",
                "<html><head><style>.x{color:red}</style></head><body><p>Hello {{firstName}}, we run your cloud.</p>"
                        + "<a href=\"https://example.com/demo\">Book</a><a href=\"{{unsubscribeUrl}}\">Unsubscribe</a>"
                        + "<img src=\"data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==\"><!-- note --></body></html>");
        follow = email("Follow-up", "More detail", "<p>Here is more.</p>");
        reminder = email("Reminder", "Still interested?", "<p>A nudge.</p>");
        when(campaigns.findById(campaign.getId())).thenReturn(Optional.of(campaign));
        when(emails.findByCampaignIdOrderByPositionAscCreatedAtAsc(campaign.getId())).thenReturn(List.of(intro, follow, reminder));
        when(access.canViewCampaign(user, campaign)).thenReturn(true);
    }

    private CampaignEmail email(String name, String subject, String body) {
        CampaignEmail e = new CampaignEmail();
        e.setId(UUID.randomUUID());
        e.setName(name);
        e.setSubject(subject);
        e.setBodyHtml(body);
        return e;
    }

    private String background(UUID emailId, boolean details, boolean others, UUID style, String placement) {
        return context.background(user, new CampaignDraftContext.Request(campaign.getId(), emailId, details, others, style, placement));
    }

    @Test
    void theDetailsAndTheOtherEmailsAreDescribed() {
        String text = background(follow.getId(), true, true, null, null);

        assertTrue(text.contains("Campaign: Enterprise campaign"));
        assertTrue(text.contains("Goal: Book demos"));
        assertTrue(text.contains("Description: For IT leads of large companies."));
        assertTrue(text.contains("Dates: 1 December 2026 to 31 December 2026"));
        assertTrue(text.contains("\"Intro\", subject: Meet us"));
        assertTrue(text.contains("we run your cloud."));
        assertTrue(text.contains("Links: https://example.com/demo\n"), "the unsubscribe field is not a link to reuse");
        assertFalse(text.contains("color:red"), "styles are not text");
        assertTrue(text.contains("\"Reminder\""));
        assertFalse(text.contains("\"Follow-up\", subject"), "the email being written is not listed among the others");
    }

    @Test
    void onlyWhatTheUserChoseIsShared() {
        assertNull(background(null, false, false, null, null));

        String details = background(null, true, false, null, null);
        assertFalse(details.contains("Intro"));

        String others = background(null, false, true, null, null);
        assertFalse(others.contains("Book demos"));
        assertTrue(others.contains("Intro"));
    }

    @Test
    void aDesignIsGivenWithoutEmbeddedPicturesAndComments() {
        String text = background(null, false, false, intro.getId(), null);

        assertTrue(text.contains("Design to follow, the HTML of \"Intro\""));
        assertTrue(text.contains("<style>.x{color:red}</style>"));
        assertTrue(text.contains("data:removed"));
        assertFalse(text.contains("iVBORw0KGgo"));
        assertFalse(text.contains("<!-- note -->"));
    }

    @Test
    void anEmailOfAnotherCampaignIsNeverReadAsADesign() {
        assertNull(background(null, false, false, UUID.randomUUID(), null));
    }

    @Test
    void aCampaignTheUserCannotSeeIsNotFound() {
        when(access.canViewCampaign(user, campaign)).thenReturn(false);

        assertThrows(ResourceNotFoundException.class, () -> background(null, true, true, null, null));
    }

    // ─── Where an email sits in the journey ────────────────────────────────────

    private static Step send(CampaignEmail e) {
        Step s = new Step();
        s.setType(StepType.SEND_EMAIL);
        s.setEmailId(e.getId());
        return s;
    }

    private static Step waitMinutes(int m) {
        Step s = new Step();
        s.setType(StepType.WAIT);
        s.setWaitMinutes(m);
        return s;
    }

    private static Step check(Check check, Target yes, Target no) {
        Step s = new Step();
        s.setType(StepType.CONDITION);
        s.setCheck(check);
        s.setOnMatch(yes);
        s.setOnNoMatch(no);
        return s;
    }

    private static Step end() {
        Step s = new Step();
        s.setType(StepType.END);
        return s;
    }

    /** Intro, wait 3 days, clicked? yes: Follow-up. no: wait 2 hours, Reminder. */
    private JourneyDefinition journey() {
        JourneyDefinition j = new JourneyDefinition();
        j.setSteps(new ArrayList<>(List.of(send(intro), waitMinutes(3 * 1440),
                check(Check.CLICKED, Target.of(Action.CONTINUE, null), Target.of(Action.GOTO, 5)),
                send(follow), end(), waitMinutes(120), send(reminder), end())));
        return j;
    }

    private String place(CampaignEmail e) {
        return CampaignDraftContext.JourneyPlacement.describe(journey(), e.getId(),
                Map.of(intro.getId(), "Intro", follow.getId(), "Follow-up", reminder.getId(), "Reminder"));
    }

    @Test
    void thePlaceInTheJourneyIsSaidInWords() {
        assertEquals("the first email of the journey, sent to everyone in the audience.", place(intro));
        assertEquals("sent 3 days after \"Intro\", only to people who clicked a link in \"Intro\".", place(follow));
        // both waits on the way count: 3 days and 2 hours
        assertEquals("sent 74 hours after \"Intro\", only to people who did not click a link in \"Intro\".", place(reminder));
    }

    @Test
    void theJourneyPlaceOfTheEmailsIsIncludedAndTheDesignersNewerOneWins() {
        campaign.setJourney(journey());

        String saved = background(follow.getId(), false, true, null, null);
        assertTrue(saved.contains("In the journey: the first email of the journey"));
        assertTrue(saved.contains("Who receives the email being written, and when: sent 3 days after \"Intro\""));

        String newer = background(follow.getId(), false, false, null, "to people who replied");
        assertTrue(newer.contains("Who receives the email being written, and when: to people who replied"));
        assertFalse(newer.contains("3 days"));
    }

    @Test
    void anEmailTheJourneyDoesNotSendHasNoPlace() {
        assertNull(CampaignDraftContext.JourneyPlacement.describe(journey(), UUID.randomUUID(), Map.of()));
        assertNull(CampaignDraftContext.JourneyPlacement.describe(null, intro.getId(), Map.of()));
    }
}

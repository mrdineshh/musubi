package com.econz.crm.campaign;

import com.econz.crm.campaign.JourneyDefinition.Action;
import com.econz.crm.campaign.JourneyDefinition.Check;
import com.econz.crm.campaign.JourneyDefinition.Step;
import com.econz.crm.campaign.JourneyDefinition.StepType;
import com.econz.crm.campaign.JourneyDefinition.Target;
import com.econz.crm.campaign.JourneyTimeline.Standing;
import org.junit.jupiter.api.Test;

import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

class JourneyTimelineTest {

    private static final LocalDateTime NOW = LocalDateTime.of(2026, 12, 1, 12, 0);
    private static final long DAY = 24 * 60;

    private static Step send() {
        Step s = new Step();
        s.setType(StepType.SEND_EMAIL);
        s.setEmailId(UUID.randomUUID());
        return s;
    }

    private static Step waitDays(int days) {
        Step s = new Step();
        s.setType(StepType.WAIT);
        s.setWaitMinutes((int) (days * DAY));
        return s;
    }

    private static Step end() {
        Step s = new Step();
        s.setType(StepType.END);
        return s;
    }

    private static Step opened(Integer yes, Integer no) {
        Step s = new Step();
        s.setType(StepType.CONDITION);
        s.setCheck(Check.OPENED);
        s.setOnMatch(yes == null ? Target.of(Action.END, null) : Target.of(Action.GOTO, yes));
        s.setOnNoMatch(no == null ? Target.of(Action.END, null) : Target.of(Action.GOTO, no));
        return s;
    }

    /** Send, wait 2 days, opened? yes: send, end. no: wait 3 days, send, end. */
    private static List<Step> branching() {
        return List.of(send(), waitDays(2), opened(3, 5), send(), end(), waitDays(3), send(), end());
    }

    @Test
    void peopleWhoAreWaitingStandOnTheWaitAndMoveTheBarAsItPasses() {
        List<Step> steps = List.of(send(), waitDays(4), send(), end());

        JourneyTimeline.Result r = JourneyTimeline.of(steps, List.of(new Standing(1, NOW.plusDays(1))), 0, 0, NOW);

        assertEquals(1L, r.here().get(1));
        assertNull(r.here().get(2), "not on the step after the wait");
        assertEquals(NOW.plusDays(1), r.nextDue().get(1));
        // one step covered plus three quarters of the wait, of three steps
        assertEquals((1 + 0.75) / 3, r.percent(), 1e-9);
        assertEquals(NOW.plusDays(1), r.expectedFinishAt());
        assertEquals(4 * DAY, r.longestMinutes());
    }

    @Test
    void theFinishingDateAndProgressFollowTheLongestWayOn() {
        JourneyTimeline.Result atStart = JourneyTimeline.of(branching(), List.of(new Standing(0, NOW)), 0, 0, NOW);
        assertEquals(5 * DAY, atStart.longestMinutes(), "2 days, then 3 more on the no branch");
        assertEquals(NOW.plusDays(5), atStart.expectedFinishAt());
        assertEquals(0.0, atStart.percent(), 1e-9);

        // someone queued on the yes branch has one step left of four
        JourneyTimeline.Result onYes = JourneyTimeline.of(branching(), List.of(new Standing(3, NOW)), 0, 0, NOW);
        assertEquals(0.75, onYes.percent(), 1e-9);
        assertEquals(NOW, onYes.expectedFinishAt());
    }

    @Test
    void severalBranchesAreCountedAtOnceAndTheFirstToMoveIsShown() {
        JourneyTimeline.Result r = JourneyTimeline.of(branching(), List.of(
                new Standing(3, NOW), new Standing(5, NOW.plusDays(2)), new Standing(5, NOW.plusDays(1))), 0, 0, NOW);

        assertEquals(1L, r.here().get(3));
        assertEquals(2L, r.here().get(5));
        assertEquals(NOW.plusDays(1), r.nextDue().get(5));
        assertEquals(NOW.plusDays(2), r.expectedFinishAt());
    }

    @Test
    void finishedPeopleCountAsDoneAndPeopleNotStartedAsAtTheBeginning() {
        List<Step> steps = List.of(send(), waitDays(4), send(), end());

        JourneyTimeline.Result done = JourneyTimeline.of(steps, List.of(), 0, 3, NOW);
        assertEquals(1.0, done.percent(), 1e-9);
        assertNull(done.expectedFinishAt(), "nobody is on the way");

        JourneyTimeline.Result mixed = JourneyTimeline.of(steps, List.of(new Standing(1, NOW)), 1, 1, NOW);
        assertEquals((2.0 / 3 + 0 + 1) / 3, mixed.percent(), 1e-9);
        assertEquals(NOW.plusDays(4), mixed.expectedFinishAt(), "the one not started needs the whole journey");

        assertNull(JourneyTimeline.of(steps, List.of(), 0, 0, NOW).percent());
    }

    @Test
    void anOverdueWaitIsNotCountedAsNegativeTime() {
        List<Step> steps = List.of(send(), waitDays(1), send(), end());

        JourneyTimeline.Result r = JourneyTimeline.of(steps, List.of(new Standing(1, NOW.minusDays(3))), 0, 0, NOW);

        assertEquals(NOW, r.expectedFinishAt());
        assertEquals(2.0 / 3, r.percent(), 1e-9);
    }
}

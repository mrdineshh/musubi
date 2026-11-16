package com.econz.crm.campaign;

import com.econz.crm.campaign.JourneyDefinition.Action;
import com.econz.crm.campaign.JourneyDefinition.Check;
import com.econz.crm.campaign.JourneyDefinition.Step;
import com.econz.crm.campaign.JourneyDefinition.StepType;
import com.econz.crm.campaign.JourneyDefinition.Target;
import org.junit.jupiter.api.Test;

import java.util.*;

import static org.junit.jupiter.api.Assertions.*;

class JourneyEditTest {

    private static final UUID A = UUID.randomUUID();
    private static final UUID B = UUID.randomUUID();

    private static Step send(UUID email) {
        Step s = new Step();
        s.setType(StepType.SEND_EMAIL);
        s.setEmailId(email);
        return s;
    }

    private static Step wait(int minutes) {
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

    private static Target to(Action a, Integer step) {
        Target t = new Target();
        t.setAction(a);
        t.setStep(step);
        return t;
    }

    private static Step condition(Check c, Target yes, Target no) {
        Step s = new Step();
        s.setType(StepType.CONDITION);
        s.setCheck(c);
        s.setOnMatch(yes);
        s.setOnNoMatch(no);
        return s;
    }

    private static JourneyDefinition j(Step... steps) {
        JourneyDefinition d = new JourneyDefinition();
        d.setSteps(new ArrayList<>(Arrays.asList(steps)));
        return d;
    }

    @Test
    void anythingGoesWhenNobodyHasReachedAStep() {
        assertDoesNotThrow(() -> JourneyEdit.check(j(send(A), end()), j(wait(5)), Set.of()));
    }

    @Test
    void reachedStepsCannotChangeType() {
        IllegalArgumentException e = assertThrows(IllegalArgumentException.class,
                () -> JourneyEdit.check(j(send(A), end()), j(wait(5), end()), Set.of(0)));
        assertTrue(e.getMessage().startsWith("Step 1 (Send email)"), e.getMessage());
    }

    @Test
    void reachedEmailStepCannotSendADifferentEmailButUnreachedCan() {
        assertThrows(IllegalArgumentException.class,
                () -> JourneyEdit.check(j(send(A), send(A), end()), j(send(B), send(A), end()), Set.of(0)));
        assertDoesNotThrow(() -> JourneyEdit.check(j(send(A), send(A), end()), j(send(A), send(B), end()), Set.of(0)));
    }

    @Test
    void reachedWaitKeepsItsTime() {
        assertThrows(IllegalArgumentException.class,
                () -> JourneyEdit.check(j(wait(60), end()), j(wait(61), end()), Set.of(0)));
        assertDoesNotThrow(() -> JourneyEdit.check(j(wait(60), wait(5), end()), j(wait(60), wait(9), end()), Set.of(0)));
    }

    @Test
    void reachedStepCannotBeRemovedOrShifted() {
        assertThrows(IllegalArgumentException.class,
                () -> JourneyEdit.check(j(send(A), wait(5), end()), j(send(A)), Set.of(1)));
        assertThrows(IllegalArgumentException.class,
                () -> JourneyEdit.check(j(send(A), wait(5), end()), j(wait(1), send(A), wait(5), end()), Set.of(0)));
    }

    @Test
    void theEndOfAChainCanBeExtended() {
        assertDoesNotThrow(() -> JourneyEdit.check(j(send(A), end()), j(send(A), wait(10), send(B), end()), Set.of(0, 1)));
    }

    @Test
    void conditionKeepsItsCheckAndBranchesThatLeadToReachedSteps() {
        Step c = condition(Check.OPENED, to(Action.CONTINUE, null), to(Action.GOTO, 3));
        JourneyDefinition before = j(c, send(A), end(), send(B), end());

        Step sameCheckNewNoBranch = condition(Check.OPENED, to(Action.CONTINUE, null), to(Action.END, null));
        // the No branch leads to step 3, which nobody has reached: it may change
        assertDoesNotThrow(() -> JourneyEdit.check(before, j(sameCheckNewNoBranch, send(A), end(), send(B), end()), Set.of(0, 1)));

        // the No branch leads to step 3, which people have reached: it must stay
        assertThrows(IllegalArgumentException.class,
                () -> JourneyEdit.check(before, j(sameCheckNewNoBranch, send(A), end(), send(B), end()), Set.of(0, 3)));

        Step otherCheck = condition(Check.CLICKED, to(Action.CONTINUE, null), to(Action.GOTO, 3));
        assertThrows(IllegalArgumentException.class,
                () -> JourneyEdit.check(before, j(otherCheck, send(A), end(), send(B), end()), Set.of(0)));
    }

    @Test
    void destinationReadsBranches() {
        assertEquals(5, JourneyEdit.destination(4, null));
        assertEquals(5, JourneyEdit.destination(4, to(Action.CONTINUE, null)));
        assertNull(JourneyEdit.destination(4, to(Action.END, null)));
        assertEquals(2, JourneyEdit.destination(4, to(Action.GOTO, 2)));
    }
}

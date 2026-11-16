package com.econz.crm.campaign;

import com.econz.crm.campaign.JourneyDefinition.Action;
import com.econz.crm.campaign.JourneyDefinition.Step;
import com.econz.crm.campaign.JourneyDefinition.StepType;
import com.econz.crm.campaign.JourneyDefinition.Target;

import java.util.List;
import java.util.Objects;
import java.util.Set;

/**
 * What may change in a journey that contacts are already walking through.
 *
 * Contacts are tracked by the position (index) of the step they are on, so a step that anyone has entered must stay
 * exactly where it is and keep doing what it did. Everything nobody has reached yet can be edited, replaced, removed
 * or added to. The one exception is the closing END of a chain: contacts who finished there stay finished, and the
 * chain can be extended past it for the others.
 *
 * {@code entered} holds the positions that at least one contact has reached (the campaign's step entries). The same
 * rules are checked in the designer (journey-lock.ts) so a change is refused before it is sent.
 */
final class JourneyEdit {

    private JourneyEdit() {}

    /** @throws IllegalArgumentException with a message for the user when the change would disturb a step people have reached */
    static void check(JourneyDefinition before, JourneyDefinition after, Set<Integer> entered) {
        if (entered == null || entered.isEmpty() || before == null || before.getSteps() == null) return;
        List<Step> old = before.getSteps();
        List<Step> now = after.getSteps();
        for (int i = 0; i < old.size(); i++) {
            if (!entered.contains(i)) continue;
            Step a = old.get(i);
            String what = "Step " + (i + 1) + " (" + name(a) + ")";
            if (i >= now.size()) throw refused(what, "was reached by people, so it must stay. Removing steps before it would move it");
            Step b = now.get(i);
            if (a.getType() == StepType.END) continue; // the end of a chain may be extended
            if (b.getType() != a.getType()) {
                throw refused(what, "was reached by people, so it must stay where it is and do what it did. Adding or removing steps before it would move it");
            }
            switch (a.getType()) {
                case SEND_EMAIL -> {
                    if (!Objects.equals(a.getEmailId(), b.getEmailId())) {
                        throw refused(what, "was reached by people, so it can't send a different email");
                    }
                }
                case WAIT -> {
                    if (!Objects.equals(a.getWaitMinutes(), b.getWaitMinutes())) {
                        throw refused(what, "was reached by people, so its waiting time can't be changed");
                    }
                }
                case CONDITION -> {
                    if (a.getCheck() != b.getCheck()) {
                        throw refused(what, "was reached by people, so what it checks can't be changed");
                    }
                    requireSameBranch(what, "Yes", i, a.getOnMatch(), b.getOnMatch(), entered);
                    requireSameBranch(what, "No", i, a.getOnNoMatch(), b.getOnNoMatch(), entered);
                }
                case END -> { }
            }
        }
    }

    /** A branch that leads to a step people have reached must keep leading there; one that leads to unreached steps may change. */
    private static void requireSameBranch(String what, String branch, int at, Target a, Target b, Set<Integer> entered) {
        Integer from = destination(at, a);
        if (from != null && entered.contains(from) && !from.equals(destination(at, b))) {
            throw refused(what, "was reached by people, so where its " + branch + " branch leads can't be changed");
        }
    }

    /** The step a branch goes to; null when the contact's journey ends. */
    static Integer destination(int at, Target t) {
        if (t == null || t.getAction() == null || t.getAction() == Action.CONTINUE) return at + 1;
        if (t.getAction() == Action.END) return null;
        return t.getStep();
    }

    private static String name(Step s) {
        return switch (s.getType()) {
            case SEND_EMAIL -> "Send email";
            case WAIT -> "Wait";
            case CONDITION -> "Condition";
            case END -> "End";
        };
    }

    private static IllegalArgumentException refused(String what, String why) {
        return new IllegalArgumentException(what + " " + why + ".");
    }
}

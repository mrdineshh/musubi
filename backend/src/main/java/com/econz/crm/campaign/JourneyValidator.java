package com.econz.crm.campaign;

import com.econz.crm.campaign.JourneyDefinition.Action;
import com.econz.crm.campaign.JourneyDefinition.Step;
import com.econz.crm.campaign.JourneyDefinition.StepType;
import com.econz.crm.campaign.JourneyDefinition.Target;

import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/** Checks a journey before it is saved and fills in defaults (a condition branch left empty means "continue"). */
final class JourneyValidator {

    static final int MAX_STEPS = 100;
    static final int MAX_WAIT_MINUTES = 365 * 24 * 60;

    private JourneyValidator() {}

    /** @throws IllegalArgumentException with a message for the user when the journey cannot be used */
    static void validate(JourneyDefinition journey, Set<UUID> campaignEmailIds) {
        List<Step> steps = journey == null ? null : journey.getSteps();
        if (steps == null || steps.isEmpty()) {
            throw new IllegalArgumentException("Add at least one step to the journey.");
        }
        if (steps.size() > MAX_STEPS) {
            throw new IllegalArgumentException("A journey can have at most " + MAX_STEPS + " steps.");
        }
        if (steps.get(0) == null || steps.get(0).getType() != StepType.SEND_EMAIL) {
            throw new IllegalArgumentException("The journey must start by sending an email.");
        }

        Set<UUID> usedEmails = new HashSet<>();
        for (int i = 0; i < steps.size(); i++) {
            Step s = steps.get(i);
            String where = "Step " + (i + 1) + ": ";
            if (s == null || s.getType() == null) throw new IllegalArgumentException(where + "choose what this step does.");
            switch (s.getType()) {
                case SEND_EMAIL -> {
                    if (s.getEmailId() == null || !campaignEmailIds.contains(s.getEmailId())) {
                        throw new IllegalArgumentException(where + "choose one of this campaign's emails.");
                    }
                    if (!usedEmails.add(s.getEmailId())) {
                        throw new IllegalArgumentException(where + "this email is already sent by another step.");
                    }
                }
                case WAIT -> {
                    Integer m = s.getWaitMinutes();
                    if (m == null || m < 1 || m > MAX_WAIT_MINUTES) {
                        throw new IllegalArgumentException(where + "wait between 1 minute and 365 days.");
                    }
                }
                case CONDITION -> {
                    if (s.getCheck() == null) throw new IllegalArgumentException(where + "choose what to check.");
                    s.setOnMatch(normalize(s.getOnMatch()));
                    s.setOnNoMatch(normalize(s.getOnNoMatch()));
                    checkTarget(s.getOnMatch(), i, steps.size(), where);
                    checkTarget(s.getOnNoMatch(), i, steps.size(), where);
                }
                case END -> { }
            }
        }
    }

    private static Target normalize(Target t) {
        if (t == null || t.getAction() == null) return Target.of(Action.CONTINUE, null);
        return t.getAction() == Action.GOTO ? t : Target.of(t.getAction(), null);
    }

    private static void checkTarget(Target t, int index, int size, String where) {
        if (t.getAction() != Action.GOTO) return;
        Integer to = t.getStep();
        if (to == null || to <= index || to >= size) {
            throw new IllegalArgumentException(where + "a branch can only go to a later step of the journey.");
        }
    }
}

package com.econz.crm.campaign;

import com.econz.crm.campaign.JourneyDefinition.Action;
import com.econz.crm.campaign.JourneyDefinition.Step;
import com.econz.crm.campaign.JourneyDefinition.StepType;
import com.econz.crm.campaign.JourneyDefinition.Target;

import java.time.Duration;
import java.time.LocalDateTime;
import java.util.*;

/**
 * How far along a journey is: where its people are standing, how much of their own path they have covered, and by when
 * the last of them can finish.
 *
 * A person stands on the last step they reached. That is the WAIT card while they wait (the engine has already pointed
 * them at the step after it, which they have not reached yet) and the SEND_EMAIL card while their email is queued.
 * Branches have different lengths, so progress is measured against the longest way on from where a person is, and so is
 * the finishing date.
 */
final class JourneyTimeline {

    /** One person still in the journey. {@code step} is the last step they reached; {@code nextRunAt} when they are looked at again. */
    record Standing(int step, LocalDateTime nextRunAt) {}

    /**
     * @param percent          the average share of their own path people have covered, 0 to 1; null with nobody in it
     * @param expectedFinishAt when the last person can finish if no email is held up; null when nobody is on the way
     * @param longestMinutes   the waiting time of the longest way through the journey
     * @param here             people standing on each step
     * @param nextDue          for a WAIT step with people on it, when the first of them moves on
     */
    record Result(Double percent, LocalDateTime expectedFinishAt, long longestMinutes,
                  Map<Integer, Long> here, Map<Integer, LocalDateTime> nextDue) {}

    private JourneyTimeline() {}

    static Result of(List<Step> steps, List<Standing> active, long pending, long finished, LocalDateTime now) {
        int n = steps.size();
        int[] ahead = new int[n];        // steps from here to the end of the longest way on, this one included
        int[] behind = new int[n];       // steps already covered on the way here
        long[] minutes = new long[n];    // waiting time from here to the end of the longest way on
        for (int i = n - 1; i >= 0; i--) {
            int most = 0;
            long longest = 0;
            for (int next : next(steps, i)) {
                most = Math.max(most, ahead[next]);
                longest = Math.max(longest, minutes[next]);
            }
            ahead[i] = weight(steps.get(i)) + most;
            minutes[i] = waitMinutes(steps.get(i)) + longest;
        }
        for (int i = 0; i < n; i++) {
            for (int next : next(steps, i)) behind[next] = Math.max(behind[next], behind[i] + weight(steps.get(i)));
        }
        long whole = n == 0 ? 0 : minutes[0];

        Map<Integer, Long> here = new HashMap<>();
        Map<Integer, LocalDateTime> nextDue = new HashMap<>();
        double covered = finished;
        LocalDateTime last = null;
        for (Standing s : active) {
            if (n == 0) break;
            int at = Math.max(0, Math.min(s.step(), n - 1));
            Step step = steps.get(at);
            here.merge(at, 1L, Long::sum);
            double done = behind[at];
            double all = behind[at] + ahead[at];
            long left = minutes[at];
            if (step.getType() == StepType.WAIT && s.nextRunAt() != null) {
                long total = waitMinutes(step);
                long remaining = Math.max(0, Math.min(total, Duration.between(now, s.nextRunAt()).toMinutes()));
                if (total > 0) done += 1.0 - (double) remaining / total;
                left = remaining + minutes[at] - total;
                nextDue.merge(at, s.nextRunAt(), (a, b) -> a.isBefore(b) ? a : b);
            }
            covered += all > 0 ? done / all : 1;
            LocalDateTime finish = now.plusMinutes(left);
            if (last == null || finish.isAfter(last)) last = finish;
        }
        // People not yet started join a journey that is under way, and have all of it ahead of them.
        if (last != null && pending > 0 && now.plusMinutes(whole).isAfter(last)) last = now.plusMinutes(whole);

        long people = active.size() + pending + finished;
        return new Result(people == 0 ? null : covered / people, last, whole, here, nextDue);
    }

    /** The steps a person can go to from step {@code i}. Journeys only move forward. */
    static List<Integer> next(List<Step> steps, int i) {
        Step step = steps.get(i);
        List<Integer> out = new ArrayList<>(2);
        if (step.getType() == StepType.END) return out;
        if (step.getType() == StepType.CONDITION) {
            for (Target target : new Target[]{step.getOnMatch(), step.getOnNoMatch()}) {
                Integer to = destination(target, i);
                if (to != null && to > i && to < steps.size()) out.add(to);
            }
        } else if (i + 1 < steps.size()) {
            out.add(i + 1);
        }
        return out;
    }

    /** Where a condition's branch leads: the step's position, or null when it ends the journey. */
    static Integer destination(Target target, int from) {
        if (target == null || target.getAction() == null || target.getAction() == Action.CONTINUE) return from + 1;
        return target.getAction() == Action.END ? null : target.getStep();
    }

    private static int weight(Step step) {
        return step.getType() == StepType.END ? 0 : 1;
    }

    private static long waitMinutes(Step step) {
        return step.getType() == StepType.WAIT && step.getWaitMinutes() != null ? step.getWaitMinutes() : 0;
    }
}

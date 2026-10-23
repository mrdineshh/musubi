package com.econz.crm.campaign;

import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * The journey of a campaign: an ordered list of steps every contact walks through.
 *
 * Steps run top to bottom. A CONDITION looks at what the contact did with the last email they were sent and can
 * continue, end the journey for that contact, or jump FORWARD to a later step, so a journey always finishes.
 * It is stored as JSON on the campaign.
 */
@Getter
@Setter
@NoArgsConstructor
public class JourneyDefinition {

    public enum StepType { SEND_EMAIL, WAIT, CONDITION, END }

    public enum Check { OPENED, NOT_OPENED, CLICKED, NOT_CLICKED, REPLIED, NOT_REPLIED }

    public enum Action { CONTINUE, END, GOTO }

    /** What happens to the contact after a condition: carry on with the next step, end, or go to a later step. */
    @Getter
    @Setter
    @NoArgsConstructor
    public static class Target {
        private Action action = Action.CONTINUE;
        /** Zero-based index of the step to go to, for GOTO. */
        private Integer step;

        public static Target of(Action action, Integer step) {
            Target t = new Target();
            t.action = action;
            t.step = step;
            return t;
        }
    }

    @Getter
    @Setter
    @NoArgsConstructor
    public static class Step {
        private StepType type;
        /** SEND_EMAIL: the campaign email to send. */
        private UUID emailId;
        /** WAIT: how long to wait, in minutes. */
        private Integer waitMinutes;
        /** CONDITION: what to look at on the last email sent. */
        private Check check;
        /** CONDITION: where the contact goes when the check is true / false. */
        private Target onMatch;
        private Target onNoMatch;
    }

    /** Contacts who reply leave the journey, so nobody gets a reminder after answering. */
    private boolean stopOnReply = true;

    private List<Step> steps = new ArrayList<>();
}

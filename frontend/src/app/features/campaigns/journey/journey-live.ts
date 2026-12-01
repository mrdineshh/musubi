import { CampaignStatus, JourneyCheck, JourneyDefinition, JourneyProgress, JourneyTarget, StepProgress } from '../models/campaign.model';
import { todayInIndia } from '../ui/campaign-dates';
import { JourneyTree, TreeNode, waitMinutes } from './journey-tree';

/** What the designer shows about a journey that is under way: who is where, how branches split, and when it can finish. */

export function stepAt(progress: JourneyProgress | null, index: number | null): StepProgress | null {
  if (!progress || index === null) return null;
  return progress.steps.find(s => s.index === index) ?? null;
}

/** Positions people have reached: those steps cannot be changed any more. */
export function reachedSteps(progress: JourneyProgress | null): number[] {
  return progress?.steps.filter(s => s.entered > 0).map(s => s.index) ?? [];
}

/** How many went each way at a condition of the saved journey; null when nobody has been checked there. */
export function branchSplit(def: JourneyDefinition | null, progress: JourneyProgress | null, index: number | null): { yes: number; no: number } | null {
  const step = index === null ? undefined : def?.steps[index];
  const checked = stepAt(progress, index)?.entered ?? 0;
  if (!step || step.type !== 'CONDITION' || checked === 0) return null;
  const to = (t: JourneyTarget | null | undefined): number | null =>
    (t?.action ?? 'CONTINUE') === 'CONTINUE' ? index! + 1 : t!.action === 'END' ? null : t!.step ?? null;
  const entered = (i: number | null): number | null => (i === null ? null : stepAt(progress, i)?.entered ?? 0);
  const yes = entered(to(step.onMatch));
  const no = entered(to(step.onNoMatch));
  if (yes === null && no === null) return null;
  // A branch with no step of its own ends the journey: it holds everyone who did not go the other way.
  return { yes: yes ?? Math.max(0, checked - no!), no: no ?? Math.max(0, checked - yes!) };
}

/** The waiting time of the longest way through the journey, in minutes. */
export function longestWaitMinutes(def: JourneyDefinition | null): number {
  const steps = def?.steps ?? [];
  const from = new Array<number>(steps.length).fill(0);
  for (let i = steps.length - 1; i >= 0; i--) {
    const s = steps[i];
    if (s.type === 'END') continue;
    let next: number[] = [i + 1];
    if (s.type === 'CONDITION') {
      next = [s.onMatch, s.onNoMatch]
        .filter(t => t?.action !== 'END')
        .map(t => (t?.action === 'GOTO' ? t.step ?? -1 : i + 1));
    }
    const longest = Math.max(0, ...next.filter(n => n > i && n < steps.length).map(n => from[n]));
    from[i] = (s.type === 'WAIT' ? s.waitMinutes ?? 0 : 0) + longest;
  }
  return from[0] ?? 0;
}

export function lengthText(minutes: number): string {
  const say = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'}`;
  if (minutes >= 1440) return say(Math.ceil(minutes / 1440), 'day');
  if (minutes >= 60) return say(Math.ceil(minutes / 60), 'hour');
  return say(Math.max(1, Math.ceil(minutes)), 'minute');
}

/** "in 2 days", "in 3 hours"; "any moment" for a time that has come. */
export function whenText(at: Date | null, now: Date = new Date()): string {
  if (!at) return 'soon';
  const minutes = (at.getTime() - now.getTime()) / 60000;
  return minutes < 1.5 ? 'any moment' : 'in ' + lengthText(minutes);
}

/** The calendar date (YYYY-MM-DD) of a moment in India, where campaign dates are read. */
export function indiaDay(at: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);
}

/**
 * Before a campaign runs: whether its journey can finish before the end date. A campaign is completed after its end date
 * and nothing more is sent, so a longer journey loses its last emails.
 */
export function designTooLong(def: JourneyDefinition | null, status: CampaignStatus | null, startDate: string | null | undefined,
                              endDate: string | null | undefined, now: Date = new Date()): { needs: string; finish: string } | null {
  if (!endDate || (status !== 'DRAFT' && status !== 'SCHEDULED')) return null;
  const minutes = longestWaitMinutes(def);
  if (minutes <= 0) return null;
  const startsLater = !!startDate && startDate > todayInIndia();
  const start = startsLater ? new Date(`${startDate}T09:00:00+05:30`) : now;
  const finish = indiaDay(new Date(start.getTime() + minutes * 60000));
  return finish > endDate ? { needs: lengthText(minutes), finish } : null;
}

/**
 * Where a step of the journey being designed sits, in words: when its email is sent and what its readers did on the way
 * to it. Told to Gemini when the email is written from the step. The server says the same of saved journeys
 * (CampaignDraftContext.JourneyPlacement).
 */
export function placementOf(tree: JourneyTree, nodeId: string, emailName: (emailId: string | null) => string | null): string | null {
  const find = (chain: TreeNode[], previous: string | null, wait: number, did: string[]): string | null => {
    for (const n of chain) {
      if (n.id === nodeId) {
        if (previous === null) return 'the first email of the journey, sent to everyone in the audience.';
        const when = wait > 0 ? `sent ${exactLength(wait)} after ${previous}` : `sent right after ${previous}`;
        return did.length ? `${when}, only to people who ${did.join(', and who ')}.` : `${when}, to everyone who is still in the journey.`;
      }
      if (n.type === 'SEND_EMAIL') {
        const name = emailName(n.emailId);
        previous = name ? `"${name}"` : 'an earlier email';
        wait = 0;
      } else if (n.type === 'WAIT') {
        wait += waitMinutes(n);
      } else {
        const about = previous ?? 'an earlier email';
        return find(n.yes, previous, wait, [...did, action(n.check, true, about)])
          ?? find(n.no, previous, wait, [...did, action(n.check, false, about)]);
      }
    }
    return null;
  };
  return find(tree.roots, null, 0, []);
}

function action(check: JourneyCheck, matched: boolean, email: string): string {
  const did = matched === !check.startsWith('NOT_');
  if (check.endsWith('OPENED')) return did ? `opened ${email}` : `did not open ${email}`;
  if (check.endsWith('CLICKED')) return did ? `clicked a link in ${email}` : `did not click a link in ${email}`;
  return did ? `replied to ${email}` : `did not reply to ${email}`;
}

function exactLength(minutes: number): string {
  const [n, unit] = minutes % 1440 === 0 ? [minutes / 1440, 'day'] : minutes % 60 === 0 ? [minutes / 60, 'hour'] : [minutes, 'minute'];
  return `${n} ${unit}${n === 1 ? '' : 's'}`;
}

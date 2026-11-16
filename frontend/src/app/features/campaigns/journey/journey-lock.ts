import type { JourneyDefinition, JourneyStep, JourneyTarget } from '../models/campaign.model';

/**
 * What may change in a journey that contacts are already walking through (the same rules as JourneyEdit.java, which
 * enforces them on save; this refuses a change in the designer before it is sent).
 *
 * Contacts are tracked by the position of the step they are on, so a step that anyone has reached must stay where it
 * is and keep doing what it did. Steps nobody has reached can change freely, and the closing END of a chain can be
 * extended. `locked` holds the positions people have reached.
 *
 * @returns a message for the user, or null when the change is fine
 */
export function lockProblem(before: JourneyDefinition | null | undefined, after: JourneyDefinition, locked: readonly number[]): string | null {
  if (!locked.length || !before?.steps) return null;
  const reached = new Set(locked);
  const old = before.steps;
  const now = after.steps;
  for (let i = 0; i < old.length; i++) {
    if (!reached.has(i)) continue;
    const a = old[i];
    const what = `Step ${i + 1} (${name(a)})`;
    if (i >= now.length) return `${what} was reached by people, so it must stay. Removing steps before it would move it.`;
    const b = now[i];
    if (a.type === 'END') continue;
    if (b.type !== a.type) {
      return `${what} was reached by people, so it must stay where it is and do what it did. Adding or removing steps before it would move it.`;
    }
    if (a.type === 'SEND_EMAIL' && (a.emailId ?? null) !== (b.emailId ?? null)) {
      return `${what} was reached by people, so it can't send a different email.`;
    }
    if (a.type === 'WAIT' && (a.waitMinutes ?? null) !== (b.waitMinutes ?? null)) {
      return `${what} was reached by people, so its waiting time can't be changed.`;
    }
    if (a.type === 'CONDITION') {
      if (a.check !== b.check) return `${what} was reached by people, so what it checks can't be changed.`;
      const yes = branchProblem(what, 'Yes', i, a.onMatch, b.onMatch, reached);
      if (yes) return yes;
      const no = branchProblem(what, 'No', i, a.onNoMatch, b.onNoMatch, reached);
      if (no) return no;
    }
  }
  return null;
}

function branchProblem(what: string, branch: string, at: number, a: JourneyTarget | null | undefined,
                       b: JourneyTarget | null | undefined, reached: Set<number>): string | null {
  const from = destination(at, a);
  if (from !== null && reached.has(from) && from !== destination(at, b)) {
    return `${what} was reached by people, so where its ${branch} branch leads can't be changed.`;
  }
  return null;
}

/** The step a branch goes to; null when the contact's journey ends. */
export function destination(at: number, t: JourneyTarget | null | undefined): number | null {
  const action = t?.action ?? 'CONTINUE';
  if (action === 'CONTINUE') return at + 1;
  if (action === 'END') return null;
  return t?.step ?? null;
}

function name(s: JourneyStep): string {
  switch (s.type) {
    case 'SEND_EMAIL': return 'Send email';
    case 'WAIT': return 'Wait';
    case 'CONDITION': return 'Condition';
    default: return 'End';
  }
}

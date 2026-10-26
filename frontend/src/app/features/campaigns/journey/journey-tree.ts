import { JourneyCheck, JourneyDefinition, JourneyStep, JourneyTarget } from '../models/campaign.model';

/**
 * The journey as the designer shows it: a tree. A chain of steps runs top to bottom; a condition ends its chain and
 * fans out into a Yes chain and a No chain. A chain that stops simply ends the journey for that contact.
 *
 * The engine runs a flat list of steps with forward jumps. {@link flatten} and {@link unflatten} convert between the
 * two, so the backend and the engine need no changes:
 *   - Yes chain is written right after its condition, the No chain after that, and every chain that ends is closed
 *     with an END step, so a contact can never fall from one branch into the next.
 *   - A condition's branches point at the first step of their chain (CONTINUE or GOTO a later step) or END if empty.
 */

export type NodeType = 'SEND_EMAIL' | 'WAIT' | 'CONDITION';
export type WaitUnit = 'minutes' | 'hours' | 'days';

export interface TreeNode {
  id: string;
  type: NodeType;
  /** SEND_EMAIL */
  emailId: string | null;
  /** WAIT: shown as a number and a unit */
  waitValue: number;
  waitUnit: WaitUnit;
  /** CONDITION */
  check: JourneyCheck;
  yes: TreeNode[];
  no: TreeNode[];
  /** Position of this step in the saved journey; set on load, used to show progress. */
  index: number | null;
}

export interface JourneyTree {
  stopOnReply: boolean;
  roots: TreeNode[];
}

/** The saved journey has a shape the designer cannot draw as a tree (two branches that rejoin). */
export class UnsupportedJourneyError extends Error {}

export const UNIT_MINUTES: Record<WaitUnit, number> = { minutes: 1, hours: 60, days: 1440 };
export const MAX_WAIT_MINUTES = 365 * 24 * 60;
export const MAX_STEPS = 100;

let counter = 0;
export function newId(): string {
  counter += 1;
  return `n${Date.now().toString(36)}${counter}`;
}

export function newNode(type: NodeType): TreeNode {
  return {
    id: newId(),
    type,
    emailId: null,
    waitValue: type === 'WAIT' ? 3 : 0,
    waitUnit: 'days',
    check: 'OPENED',
    yes: [],
    no: [],
    index: null
  };
}

export function waitMinutes(n: TreeNode): number {
  return Math.round((Number(n.waitValue) || 0) * UNIT_MINUTES[n.waitUnit]);
}

export function splitMinutes(minutes: number): { value: number; unit: WaitUnit } {
  if (minutes > 0 && minutes % 1440 === 0) return { value: minutes / 1440, unit: 'days' };
  if (minutes > 0 && minutes % 60 === 0) return { value: minutes / 60, unit: 'hours' };
  return { value: minutes, unit: 'minutes' };
}

export function emptyTree(): JourneyTree {
  return { stopOnReply: true, roots: [] };
}

// ─── Tree → list ─────────────────────────────────────────────────────────────

export function flatten(tree: JourneyTree): JourneyDefinition {
  const steps: JourneyStep[] = [];
  emitChain(tree.roots, steps);
  return { stopOnReply: tree.stopOnReply, steps };
}

/** @returns the index of the chain's first step, or null for an empty chain */
function emitChain(chain: TreeNode[], out: JourneyStep[]): number | null {
  if (chain.length === 0) return null;
  const start = out.length;
  let endsInCondition = false;
  for (const n of chain) {
    if (n.type === 'SEND_EMAIL') {
      out.push({ type: 'SEND_EMAIL', emailId: n.emailId });
    } else if (n.type === 'WAIT') {
      out.push({ type: 'WAIT', waitMinutes: waitMinutes(n) });
    } else {
      const step: JourneyStep = { type: 'CONDITION', check: n.check };
      const at = out.length;
      out.push(step);
      const yesStart = emitChain(n.yes, out);
      const noStart = emitChain(n.no, out);
      step.onMatch = target(at, yesStart);
      step.onNoMatch = target(at, noStart);
      endsInCondition = true;
      break; // a condition ends its chain: its branches carry on from here
    }
  }
  if (!endsInCondition) out.push({ type: 'END' });
  return start;
}

function target(at: number, start: number | null): JourneyTarget {
  if (start === null) return { action: 'END', step: null };
  if (start === at + 1) return { action: 'CONTINUE', step: null };
  return { action: 'GOTO', step: start };
}

// ─── List → tree ─────────────────────────────────────────────────────────────

export function unflatten(def: JourneyDefinition | null | undefined): JourneyTree {
  const steps = def?.steps ?? [];
  const tree: JourneyTree = { stopOnReply: def?.stopOnReply ?? true, roots: [] };
  if (steps.length === 0) return tree;
  tree.roots = buildChain(0, steps, new Set<number>());
  return tree;
}

function buildChain(start: number, steps: JourneyStep[], placed: Set<number>): TreeNode[] {
  const chain: TreeNode[] = [];
  let i = start;
  while (i < steps.length) {
    if (placed.has(i)) throw new UnsupportedJourneyError('Two branches of this journey rejoin at the same step.');
    placed.add(i);
    const s = steps[i];
    if (s.type === 'END') return chain;
    const node = newNode(s.type === 'CONDITION' ? 'CONDITION' : s.type === 'WAIT' ? 'WAIT' : 'SEND_EMAIL');
    node.index = i;
    if (s.type === 'SEND_EMAIL') {
      node.emailId = s.emailId ?? null;
      chain.push(node);
      i++;
    } else if (s.type === 'WAIT') {
      const w = splitMinutes(s.waitMinutes ?? 0);
      node.waitValue = w.value;
      node.waitUnit = w.unit;
      chain.push(node);
      i++;
    } else {
      node.check = s.check ?? 'OPENED';
      const yesStart = branchStart(s.onMatch, i, steps.length);
      const noStart = branchStart(s.onNoMatch, i, steps.length);
      if (yesStart !== null && yesStart === noStart) {
        throw new UnsupportedJourneyError('Both branches of a condition lead to the same step.');
      }
      node.yes = yesStart === null ? [] : buildChain(yesStart, steps, placed);
      node.no = noStart === null ? [] : buildChain(noStart, steps, placed);
      chain.push(node);
      return chain;
    }
  }
  return chain;
}

function branchStart(t: JourneyTarget | null | undefined, at: number, size: number): number | null {
  const action = t?.action ?? 'CONTINUE';
  if (action === 'END') return null;
  const to = action === 'GOTO' ? (t?.step ?? null) : at + 1;
  return to === null || to >= size ? null : to;
}

// ─── Editing helpers ─────────────────────────────────────────────────────────

export function cloneTree(tree: JourneyTree): JourneyTree {
  return JSON.parse(JSON.stringify(tree)) as JourneyTree;
}

/**
 * A condition ends its chain. If steps were dropped after one, they move into its Yes branch (and the same rule
 * applies there), so the tree always means what it shows.
 */
export function normalize(chain: TreeNode[]): void {
  for (let i = 0; i < chain.length; i++) {
    const n = chain[i];
    if (n.type !== 'CONDITION') continue;
    if (i < chain.length - 1) {
      const trailing = chain.splice(i + 1);
      n.yes.push(...trailing);
    }
    normalize(n.yes);
    normalize(n.no);
    return;
  }
}

/** True when `target` is one of the chains inside `node` (so a node cannot be dropped into itself). */
export function containsChain(node: TreeNode, target: TreeNode[]): boolean {
  return node.yes === target || node.no === target
    || node.yes.some(c => containsChain(c, target)) || node.no.some(c => containsChain(c, target));
}

export function countSteps(chain: TreeNode[]): number {
  return chain.reduce((sum, n) => sum + 1 + countSteps(n.yes) + countSteps(n.no), 0);
}

/** Where a node sits: the chain that holds it and its position in that chain. */
export function locate(chain: TreeNode[], id: string): { chain: TreeNode[]; index: number } | null {
  for (let i = 0; i < chain.length; i++) {
    if (chain[i].id === id) return { chain, index: i };
    const inner = locate(chain[i].yes, id) ?? locate(chain[i].no, id);
    if (inner) return inner;
  }
  return null;
}

/**
 * Moves a node (with everything below it) into `target` at `index`. Refuses to drop a node inside its own branches.
 * @returns false when nothing was moved
 */
export function moveNode(roots: TreeNode[], id: string, target: TreeNode[], index: number): boolean {
  const from = locate(roots, id);
  if (!from) return false;
  const node = from.chain[from.index];
  if (containsChain(node, target)) return false;
  from.chain.splice(from.index, 1);
  target.splice(from.chain === target && from.index < index ? index - 1 : index, 0, node);
  normalize(roots);
  return true;
}

export function findNode(chain: TreeNode[], id: string): TreeNode | null {
  for (const n of chain) {
    if (n.id === id) return n;
    const inner = findNode(n.yes, id) ?? findNode(n.no, id);
    if (inner) return inner;
  }
  return null;
}

// ─── Checking ────────────────────────────────────────────────────────────────

export interface Issue {
  level: 'error' | 'warn';
  message: string;
}

export interface Analysis {
  /** Problems per node id. */
  byNode: Map<string, Issue[]>;
  /** Problems with the journey as a whole. */
  general: Issue[];
  errors: number;
  warnings: number;
  steps: number;
  conditions: number;
  emails: number;
}

export function analyze(tree: JourneyTree): Analysis {
  const byNode = new Map<string, Issue[]>();
  const general: Issue[] = [];
  const usedEmails = new Set<string>();
  let conditions = 0;
  let emails = 0;

  const add = (id: string, issue: Issue) => {
    const list = byNode.get(id) ?? [];
    list.push(issue);
    byNode.set(id, list);
  };

  const walk = (chain: TreeNode[], sent: boolean, waited: number) => {
    for (const n of chain) {
      if (n.type === 'SEND_EMAIL') {
        emails++;
        if (!n.emailId) add(n.id, { level: 'error', message: 'Choose which email to send.' });
        else if (usedEmails.has(n.emailId)) add(n.id, { level: 'error', message: 'This email is already sent by another step.' });
        else usedEmails.add(n.emailId);
        sent = true;
        waited = 0;
      } else if (n.type === 'WAIT') {
        const m = waitMinutes(n);
        if (m < 1 || m > MAX_WAIT_MINUTES) add(n.id, { level: 'error', message: 'Wait between 1 minute and 365 days.' });
        waited += m;
      } else {
        conditions++;
        if (!sent) {
          add(n.id, { level: 'error', message: 'A condition needs an email sent before it.' });
        } else if (waited === 0) {
          add(n.id, { level: 'warn', message: 'No wait before this check, so most people will count as "no". Add a Wait first.' });
        } else if (waited < 60) {
          add(n.id, { level: 'warn', message: 'The wait before this check is under an hour. Mail may still be in transit or unread.' });
        }
        walk(n.yes, sent, waited);
        walk(n.no, sent, waited);
      }
    }
  };

  if (tree.roots.length === 0) {
    general.push({ level: 'warn', message: 'Start by adding a Send email step.' });
  } else if (tree.roots[0].type !== 'SEND_EMAIL') {
    general.push({ level: 'error', message: 'The journey must start by sending an email.' });
  }
  walk(tree.roots, false, 0);

  const steps = countSteps(tree.roots);
  if (flatten(tree).steps.length > MAX_STEPS) {
    general.push({ level: 'error', message: `The journey is too large (more than ${MAX_STEPS} steps once branches are closed).` });
  }

  let errors = general.filter(i => i.level === 'error').length;
  let warnings = general.filter(i => i.level === 'warn').length;
  byNode.forEach(list => list.forEach(i => (i.level === 'error' ? errors++ : warnings++)));
  return { byNode, general, errors, warnings, steps, conditions, emails };
}

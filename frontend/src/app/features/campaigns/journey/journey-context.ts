import { Injectable, signal } from '@angular/core';
import { CampaignEmail, CampaignStatus, JourneyDefinition, JourneyProgress } from '../models/campaign.model';
import {
  Analysis, JourneyTree, NodeType, TreeNode, containsChain, findNode, locate, moveNode, newNode, normalize
} from './journey-tree';

/** What is being dragged: a new step from the palette, or an existing card (with everything below it). */
export type DragPayload = { kind: 'new'; type: NodeType } | { kind: 'move'; id: string };

const NO_ANALYSIS: Analysis = { byNode: new Map(), general: [], errors: 0, warnings: 0, steps: 0, conditions: 0, emails: 0 };

/**
 * State shared by the designer, its branches and its cards. The designer provides one instance and wires
 * {@link tree}, {@link mutate} and {@link update}; everything else only reads signals and calls the editing methods.
 */
@Injectable()
export class JourneyContext {
  readonly editable = signal(false);
  readonly emails = signal<CampaignEmail[]>([]);
  readonly progress = signal<JourneyProgress | null>(null);
  /** The journey as saved: what the progress figures refer to. */
  readonly saved = signal<JourneyDefinition | null>(null);
  readonly status = signal<CampaignStatus | null>(null);
  /** Positions of the steps people have reached in a running campaign: they cannot be edited, moved or removed. */
  readonly locked = signal<ReadonlySet<number>>(new Set());
  readonly analysis = signal<Analysis>(NO_ANALYSIS);
  readonly drag = signal<DragPayload | null>(null);
  /** Key of the connector whose "add a step" menu is open. */
  readonly menuAt = signal<string | null>(null);

  tree: () => JourneyTree = () => ({ stopOnReply: true, roots: [] });
  /** Opens the email editor with Gemini for a step that has no email yet. */
  writeEmail: (node: TreeNode) => void = () => {};
  /** Opens the list of people standing on a step. */
  showPeople: (node: TreeNode) => void = () => {};
  /** Runs a structural change: records undo history, tidies the tree, re-checks it. */
  mutate: (fn: () => void) => void = fn => fn();
  /** Like mutate, for typing in a field: quick successive edits share one undo step. */
  update: (fn: () => void) => void = fn => fn();

  isUsedElsewhere(emailId: string, nodeId: string): boolean {
    const walk = (chain: TreeNode[]): boolean =>
      chain.some(n => (n.id !== nodeId && n.type === 'SEND_EMAIL' && n.emailId === emailId) || walk(n.yes) || walk(n.no));
    return walk(this.tree().roots);
  }

  /** A step cannot be dropped inside its own branches. */
  canDropInto(chain: TreeNode[]): boolean {
    const d = this.drag();
    if (!d) return false;
    if (d.kind === 'new') return true;
    const node = findNode(this.tree().roots, d.id);
    return !!node && !containsChain(node, chain);
  }

  drop(chain: TreeNode[], index: number): void {
    const d = this.drag();
    this.drag.set(null);
    if (!d || !this.canDropIntoPayload(d, chain)) return;
    this.mutate(() => {
      if (d.kind === 'new') {
        chain.splice(index, 0, newNode(d.type));
        return;
      }
      moveNode(this.tree().roots, d.id, chain, index);
    });
  }

  add(type: NodeType, chain: TreeNode[], index: number): void {
    this.mutate(() => chain.splice(index, 0, newNode(type)));
  }

  remove(node: TreeNode): void {
    this.mutate(() => {
      const at = locate(this.tree().roots, node.id);
      if (at) at.chain.splice(at.index, 1);
    });
  }

  private canDropIntoPayload(d: DragPayload, chain: TreeNode[]): boolean {
    if (d.kind === 'new') return true;
    const node = findNode(this.tree().roots, d.id);
    return !!node && !containsChain(node, chain);
  }

  normalizeAll(): void {
    normalize(this.tree().roots);
  }
}

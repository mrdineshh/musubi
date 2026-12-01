import { Component, EventEmitter, HostListener, Input, OnChanges, Output, SimpleChanges, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { CampaignEmail, CampaignStatus, JourneyDefinition, JourneyProgress } from '../models/campaign.model';
import { CrmDatePipe } from '../../../shared/pipes/crm-date.pipe';
import { designTooLong, placementOf, reachedSteps } from './journey-live';
import { lockProblem } from './journey-lock';
import { JourneyContext } from './journey-context';
import { JourneyChainComponent } from './journey-chain.component';
import {
  JourneyTree, NodeType, TreeNode, UnsupportedJourneyError, analyze, emptyTree, findNode, flatten, unflatten
} from './journey-tree';

interface PaletteItem {
  type: NodeType;
  title: string;
  text: string;
}

const ZOOMS = [0.6, 0.75, 0.9, 1, 1.15, 1.3];

/**
 * The journey designer: a canvas where the journey is drawn as a tree of cards. Steps are dragged from the left rail
 * (or added with the + on any connector), moved by dragging a card's header, and a Condition fans out into Yes / No
 * branches. The designer works on a tree and saves it as the flat step list the engine already runs.
 *
 * Once people are on the journey, the cards show it: who has reached each step, a glow on the steps people are standing
 * on, how each condition split them, and the way they came.
 */
@Component({
  selector: 'crm-journey-builder',
  standalone: true,
  imports: [CommonModule, JourneyChainComponent, CrmDatePipe],
  providers: [JourneyContext],
  styleUrls: ['../ui/campaign-theme.css'],
  template: `
    <div class="designer" [class.designer--view]="!editable">
      <div class="bar">
        <div class="bar-left">
          <h3 class="bar-title">{{ editable ? 'Journey designer' : 'Journey' }}</h3>
          <span class="cmp-chip">{{ analysis().steps }} {{ analysis().steps === 1 ? 'step' : 'steps' }}</span>
          <span class="cmp-chip cmp-chip--indigo" *ngIf="analysis().conditions">{{ analysis().conditions }} {{ analysis().conditions === 1 ? 'branch point' : 'branch points' }}</span>
          <span class="cmp-chip cmp-chip--red" *ngIf="editable && analysis().errors" title="Fix these before saving">
            {{ analysis().errors }} to fix
          </span>
          <span class="cmp-chip cmp-chip--amber" *ngIf="editable && !analysis().errors && analysis().warnings">
            {{ analysis().warnings }} {{ analysis().warnings === 1 ? 'tip' : 'tips' }}
          </span>
          <span class="cmp-chip cmp-chip--green" *ngIf="editable && !analysis().errors && !analysis().warnings && analysis().steps">Ready</span>
        </div>

        <div class="bar-right">
          <label class="switch" [class.switch--off]="!editable" title="Contacts who reply leave the journey, so nobody gets a reminder after answering">
            <input type="checkbox" [checked]="tree.stopOnReply" [disabled]="!editable" (change)="setStopOnReply($any($event.target).checked)" />
            <span class="track"><span class="thumb"></span></span>
            <span class="switch-text">End the journey when a contact replies</span>
          </label>

          <div class="seg" *ngIf="editable">
            <button type="button" class="seg-btn" (click)="undo()" [disabled]="!past.length" title="Undo (Ctrl+Z)" aria-label="Undo">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/></svg>
            </button>
            <button type="button" class="seg-btn" (click)="redo()" [disabled]="!future.length" title="Redo (Ctrl+Y)" aria-label="Redo">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 14 5-5-5-5"/><path d="M20 9H10a6 6 0 0 0 0 12h3"/></svg>
            </button>
          </div>

          <div class="seg">
            <button type="button" class="seg-btn" (click)="zoomBy(-1)" [disabled]="zoomIndex() === 0" title="Zoom out" aria-label="Zoom out">−</button>
            <button type="button" class="seg-btn seg-btn--val" (click)="zoomIndex.set(3)" title="Reset zoom">{{ zoomLabel() }}</button>
            <button type="button" class="seg-btn" (click)="zoomBy(1)" [disabled]="zoomIndex() === zooms.length - 1" title="Zoom in" aria-label="Zoom in">+</button>
          </div>

          <ng-container *ngIf="editable">
            <button type="button" class="cmp-btn cmp-btn--sm" (click)="discard()" [disabled]="!dirty || saving">Discard</button>
            <button type="button" class="cmp-btn cmp-btn--sm cmp-btn--primary" (click)="submit()" [disabled]="!canSave()"
                    [title]="saveTitle()">
              <svg *ngIf="saving" class="spin" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M21 12a9 9 0 1 1-6.2-8.55"/></svg>
              {{ saving ? 'Saving…' : 'Save journey' }}
            </button>
          </ng-container>
        </div>
      </div>

      <div class="general" *ngIf="tooLong() as t">
        <div class="general-item general-item--warn" role="alert">
          This journey takes up to {{ t.needs }} and would run until {{ t.finish | crmDate }}, but the campaign ends on {{ endDate | crmDate }}.
          Emails not sent by then are never sent.
        </div>
      </div>

      <div class="general" *ngIf="editable && locked().length">
        <div class="general-item general-item--info">
          <b>People are on this journey.</b> Steps they have reached are locked (marked with a lock) and stay as they are. You can change or add steps they have not reached yet.
        </div>
        <div class="general-item" *ngIf="lockIssue() as issue">{{ issue }}</div>
      </div>

      <div class="general" *ngIf="editable && analysis().general.length">
        <div *ngFor="let g of analysis().general" class="general-item" [class.general-item--warn]="g.level === 'warn'">{{ g.message }}</div>
      </div>

      <div class="main">
        <aside class="palette" *ngIf="editable" aria-label="Journey steps">
          <div class="pal-title">Steps</div>
          <div class="pal-help">Drag onto a connector, or click to add.</div>
          <div *ngFor="let p of palette" class="tile" [attr.data-type]="p.type" draggable="true"
               (dragstart)="onPaletteDrag($event, p.type)" (dragend)="ctx.drag.set(null)" (click)="addToEnd(p.type)" tabindex="0"
               (keydown.enter)="addToEnd(p.type)">
            <span class="tile-ico" [ngSwitch]="p.type">
              <svg *ngSwitchCase="'SEND_EMAIL'" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>
              <svg *ngSwitchCase="'WAIT'" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>
              <svg *ngSwitchCase="'CONDITION'" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3v6a4 4 0 0 0 4 4h4a4 4 0 0 1 4 4v4"/><circle cx="6" cy="3" r="1.5"/></svg>
            </span>
            <span class="tile-text"><b>{{ p.title }}</b><small>{{ p.text }}</small></span>
          </div>
          <div class="pal-tips">
            <p><b>Move</b> a step by dragging its header.</p>
            <p><b>Branch</b> with a Condition: contacts follow Yes or No.</p>
            <p><b>Undo</b> with Ctrl+Z.</p>
          </div>
        </aside>

        <div class="canvas">
          <div class="unsupported" *ngIf="unsupported">
            <b>This journey can't be drawn as a tree.</b>
            <span>{{ unsupported }} It still runs as saved.</span>
            <button type="button" class="cmp-btn cmp-btn--sm" *ngIf="editable" (click)="startOver()">Start a new journey</button>
          </div>

          <div class="tree" [style.zoom]="zoom()" *ngIf="!unsupported">
            <div class="start" title="Every contact in the audience enters here">
              <span class="start-ico">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/></svg>
              </span>
              <span class="start-text"><b>Start</b><small>{{ audienceCount | number }} {{ audienceCount === 1 ? 'contact enters' : 'contacts enter' }} here</small></span>
            </div>
            <crm-journey-chain [nodes]="tree.roots" keyPrefix="root"></crm-journey-chain>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    :host { display: block; }
    .designer { background: var(--c-surface); border: 1px solid var(--c-line); border-radius: var(--c-radius); box-shadow: var(--c-shadow); overflow: hidden; animation: cmpFadeUp 0.45s var(--c-ease) both; }

    .bar { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; padding: 12px 16px; border-bottom: 1px solid var(--c-line-2); background: var(--bg-surface); }
    .bar-left, .bar-right { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .bar-title { margin: 0 6px 0 0; font-size: 14px; font-weight: 800; letter-spacing: -0.01em; }

    .seg { display: inline-flex; border: 1px solid var(--c-line); border-radius: 10px; overflow: hidden; background: var(--bg-surface); }
    .seg-btn { height: 30px; min-width: 32px; padding: 0 9px; border: 0; background: transparent; color: var(--c-ink-2); font: inherit; font-size: 15px; font-weight: 700; cursor: pointer; transition: background 0.15s, color 0.15s; display: inline-flex; align-items: center; justify-content: center; }
    .seg-btn + .seg-btn { border-left: 1px solid var(--c-line-2); }
    .seg-btn:hover:not(:disabled) { background: var(--c-brand-soft); color: var(--c-brand); }
    .seg-btn:disabled { opacity: 0.35; cursor: default; }
    .seg-btn--val { font-size: 12px; min-width: 52px; font-variant-numeric: tabular-nums; }

    .switch { display: inline-flex; align-items: center; gap: 8px; cursor: pointer; font-size: 12px; color: var(--c-ink-2); margin-right: 4px; }
    .switch input { position: absolute; opacity: 0; pointer-events: none; }
    .switch--off { cursor: default; opacity: 0.8; }
    .track { width: 32px; height: 18px; border-radius: 999px; background: var(--bg-surface-subtle); position: relative; transition: background 0.2s; flex-shrink: 0; }
    .thumb { position: absolute; top: 2px; left: 2px; width: 14px; height: 14px; border-radius: 50%; background: var(--bg-surface); box-shadow: 0 1px 3px rgba(0, 0, 0, 0.25); transition: transform 0.22s var(--c-spring); }
    .switch input:checked + .track { background: var(--success); }
    .switch input:checked + .track .thumb { transform: translateX(14px); }
    .switch input:focus-visible + .track { box-shadow: 0 0 0 3px var(--c-brand-ring); }
    .spin { animation: cmpSpin 0.8s linear infinite; }

    .general { padding: 8px 16px 0; display: flex; flex-direction: column; gap: 6px; }
    .general-item { font-size: 12px; padding: 7px 11px; border-radius: 9px; color: var(--c-danger); background: var(--c-danger-soft); animation: cmpFade 0.3s both; }
    .general-item--info { color: var(--c-ink-2); background: var(--c-surface-2); border: 1px solid var(--c-line-2); }
    .general-item--warn { color: var(--c-warn); background: var(--c-warn-soft); }

    .main { display: flex; align-items: stretch; min-height: 520px; }
    .palette { width: 214px; flex-shrink: 0; padding: 14px 12px; border-right: 1px solid var(--c-line-2); background: var(--c-surface-2); display: flex; flex-direction: column; gap: 8px; }
    .pal-title { font-size: 11px; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; color: var(--c-muted); }
    .pal-help { font-size: 11.5px; color: var(--c-muted); margin-bottom: 4px; }
    .tile {
      --accent: var(--c-send); --accent-soft: var(--c-send-soft);
      display: flex; align-items: center; gap: 10px; padding: 9px 10px; border: 1px solid var(--c-line); border-radius: 12px; background: var(--bg-surface); cursor: grab; user-select: none;
      transition: transform 0.2s var(--c-ease), box-shadow 0.2s var(--c-ease), border-color 0.2s;
    }
    .tile[data-type='WAIT'] { --accent: var(--c-wait); --accent-soft: var(--c-wait-soft); }
    .tile[data-type='CONDITION'] { --accent: var(--c-cond); --accent-soft: var(--c-cond-soft); }
    .tile:hover { transform: translateY(-2px); box-shadow: var(--c-shadow-hover); border-color: color-mix(in srgb, var(--accent) 40%, var(--c-line)); }
    .tile:active { cursor: grabbing; }
    .tile:focus-visible { outline: none; box-shadow: 0 0 0 3px var(--c-brand-ring); }
    .tile-ico { width: 34px; height: 34px; border-radius: 10px; background: var(--accent-soft); color: var(--accent); display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; }
    .tile-text b { display: block; font-size: 12.5px; }
    .tile-text small { display: block; font-size: 11px; color: var(--c-muted); line-height: 1.3; }
    .pal-tips { margin-top: auto; padding-top: 12px; border-top: 1px dashed var(--c-line); font-size: 11.5px; color: var(--c-muted); }
    .pal-tips p { margin: 0 0 5px; }
    .pal-tips b { color: var(--c-ink-2); }

    .canvas {
      flex: 1; min-width: 0; overflow: auto; padding: 28px 24px 40px;
      background-color: var(--bg-surface-subtle);
      background-image: radial-gradient(circle, color-mix(in srgb, var(--text-muted) 42%, transparent) 1.3px, transparent 1.7px);
      background-size: 22px 22px;
    }
    .tree { width: max-content; min-width: 100%; margin: 0 auto; display: flex; flex-direction: column; align-items: center; }
    .designer--view .canvas { min-height: 420px; }

    .start { display: inline-flex; align-items: center; gap: 10px; padding: 8px 18px 8px 8px; border-radius: 999px; color: var(--text-on-primary); background: var(--gradient-primary); box-shadow: inset 0 1px 2px rgba(255, 255, 255, 0.2), 0 10px 22px -10px var(--accent); animation: cmpPop 0.4s var(--c-spring) both; }
    .start-ico { width: 30px; height: 30px; border-radius: 50%; background: color-mix(in srgb, var(--bg-surface) 18%, transparent); display: inline-flex; align-items: center; justify-content: center; }
    .start-text b { display: block; font-size: 13px; }
    .start-text small { display: block; font-size: 11.5px; opacity: 0.85; }

    .unsupported { max-width: 460px; margin: 40px auto; display: flex; flex-direction: column; gap: 8px; align-items: flex-start; padding: 16px 18px; border-radius: 12px; background: var(--c-warn-soft); color: var(--c-warn); font-size: 12.5px; }

    @media (max-width: 900px) {
      .main { flex-direction: column; }
      .palette { width: auto; border-right: 0; border-bottom: 1px solid var(--c-line-2); flex-direction: row; flex-wrap: wrap; }
      .pal-tips, .pal-help { display: none; }
    }
  `]
})
export class JourneyBuilderComponent implements OnChanges {
  readonly ctx = inject(JourneyContext);

  @Input() journey: JourneyDefinition | null = null;
  @Input() emails: CampaignEmail[] = [];
  @Input() editable = false;
  @Input() saving = false;
  @Input() progress: JourneyProgress | null = null;
  @Input() audienceCount = 0;
  /** Positions of steps people have reached (a running campaign): they stay as they are. */
  @Input() lockedSteps: number[] = [];
  @Input() status: CampaignStatus | null = null;
  @Input() startDate: string | null | undefined = null;
  @Input() endDate: string | null | undefined = null;
  /** An email is to be written for a step; {@link assignEmail} puts it on the step once saved. */
  @Output() writeEmail = new EventEmitter<{ nodeId: string; placement: string | null }>();
  /** Someone wants to see who is standing on a step. */
  @Output() showPeople = new EventEmitter<{ step: number; title: string; waiting: boolean }>();

  @Output() save = new EventEmitter<JourneyDefinition>();

  readonly zooms = ZOOMS;
  readonly zoomIndex = signal(3);
  readonly palette: PaletteItem[] = [
    { type: 'SEND_EMAIL', title: 'Send email', text: 'Email the contact' },
    { type: 'WAIT', title: 'Wait', text: 'Pause before the next step' },
    { type: 'CONDITION', title: 'Condition', text: 'Branch on what they did' }
  ];

  tree: JourneyTree = emptyTree();
  unsupported: string | null = null;
  dirty = false;
  past: string[] = [];
  future: string[] = [];

  private initialJson = '';
  private lastChangeAt = 0;
  private lastCoalesced = false;

  constructor() {
    this.ctx.tree = () => this.tree;
    this.ctx.mutate = fn => this.change(fn, false);
    this.ctx.update = fn => this.change(fn, true);
    this.ctx.writeEmail = node => this.writeEmail.emit({
      nodeId: node.id,
      placement: placementOf(this.tree, node.id, id => this.ctx.emails().find(e => e.id === id)?.name ?? null)
    });
    this.ctx.showPeople = node => {
      if (node.index === null) return;
      const email = this.ctx.emails().find(e => e.id === node.emailId);
      const unit = node.waitValue === 1 ? node.waitUnit.slice(0, -1) : node.waitUnit;
      this.showPeople.emit({
        step: node.index, waiting: node.type === 'WAIT',
        title: node.type === 'WAIT' ? `Waiting ${node.waitValue} ${unit}` : `Send ${email ? '“' + email.name + '”' : 'email'}`
      });
    };
  }

  ngOnChanges(changes: SimpleChanges): void {
    this.ctx.editable.set(this.editable);
    this.ctx.emails.set(this.emails);
    this.ctx.progress.set(this.progress);
    this.ctx.saved.set(this.journey);
    this.ctx.status.set(this.status);
    // Steps reached since the page was opened are locked too, as the progress figures show them.
    this.ctx.locked.set(new Set([...(this.lockedSteps ?? []), ...reachedSteps(this.progress)]));
    if (changes['journey']) this.load();
  }

  locked(): number[] {
    return [...this.ctx.locked()];
  }

  /** Before the campaign runs: the journey would outlast it. */
  tooLong() {
    const def = this.unsupported || this.tree.roots.length === 0 ? null : flatten(this.tree);
    return designTooLong(def, this.status, this.startDate, this.endDate);
  }

  /** Puts an email on a step, as a change that can be undone and still has to be saved. */
  assignEmail(nodeId: string, emailId: string): boolean {
    const node = findNode(this.tree.roots, nodeId);
    if (!node || !this.editable) return false;
    this.change(() => (node.emailId = emailId), false);
    return true;
  }

  analysis = () => this.ctx.analysis();
  zoom = () => ZOOMS[this.zoomIndex()];
  zoomLabel = () => Math.round(this.zoom() * 100) + '%';

  zoomBy(step: number): void {
    this.zoomIndex.set(Math.max(0, Math.min(ZOOMS.length - 1, this.zoomIndex() + step)));
  }

  canSave(): boolean {
    return this.editable && this.dirty && !this.saving && this.tree.roots.length > 0 && this.analysis().errors === 0 && !this.lockIssue();
  }

  /** A change that would disturb a step people have reached (checked again by the server). */
  lockIssue(): string | null {
    if (!this.editable || !this.locked().length || !this.dirty || this.tree.roots.length === 0) return null;
    return lockProblem(this.journey, flatten(this.tree), this.locked());
  }

  saveTitle(): string {
    if (this.lockIssue()) return 'This change would disturb a step people have reached';
    if (this.analysis().errors > 0) return 'Fix the highlighted problems first';
    if (!this.dirty) return 'No changes to save';
    return 'Save this journey';
  }

  submit(): void {
    if (this.canSave()) this.save.emit(flatten(this.tree));
  }

  discard(): void {
    this.load();
  }

  startOver(): void {
    this.unsupported = null;
    this.tree = emptyTree();
    this.past = [];
    this.future = [];
    this.dirty = true;
    this.refresh();
  }

  setStopOnReply(value: boolean): void {
    this.change(() => (this.tree.stopOnReply = value), false);
  }

  // ─── Palette ───────────────────────────────────────────────────────────

  onPaletteDrag(event: DragEvent, type: NodeType): void {
    event.dataTransfer?.setData('text/plain', 'journey-step');
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'copy';
    setTimeout(() => this.ctx.drag.set({ kind: 'new', type }));
  }

  /** Clicking a tile adds the step to the end of the first run that is still open. */
  addToEnd(type: NodeType): void {
    const chain = this.firstOpenChain(this.tree.roots);
    this.ctx.add(type, chain, chain.length);
  }

  private firstOpenChain(chain: TreeNode[]): TreeNode[] {
    const last = chain[chain.length - 1];
    if (!last || last.type !== 'CONDITION') return chain;
    return this.firstOpenChain(last.yes.length === 0 || last.yes[last.yes.length - 1].type !== 'CONDITION' ? last.yes : last.no);
  }

  // ─── History ───────────────────────────────────────────────────────────

  undo(): void {
    const prev = this.past.pop();
    if (prev === undefined) return;
    this.future.push(this.snapshot());
    this.restore(prev);
  }

  redo(): void {
    const next = this.future.pop();
    if (next === undefined) return;
    this.past.push(this.snapshot());
    this.restore(next);
  }

  @HostListener('document:keydown', ['$event'])
  onKey(event: KeyboardEvent): void {
    if (event.key === 'Escape') this.ctx.menuAt.set(null);
    if (!this.editable || !(event.ctrlKey || event.metaKey)) return;
    const target = event.target as HTMLElement | null;
    const tag = target?.tagName;
    // undo in a text box, or in an editor opened over the journey, belongs to that box
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || target?.isContentEditable || target?.closest?.('[role="dialog"]')) return;
    const key = event.key.toLowerCase();
    if (key === 'z' && !event.shiftKey) { event.preventDefault(); this.undo(); }
    else if (key === 'y' || (key === 'z' && event.shiftKey)) { event.preventDefault(); this.redo(); }
  }

  @HostListener('document:click')
  closeMenu(): void {
    this.ctx.menuAt.set(null);
  }

  @HostListener('document:dragend')
  endDrag(): void {
    this.ctx.drag.set(null);
  }

  // ─── Internals ─────────────────────────────────────────────────────────

  private load(): void {
    this.unsupported = null;
    try {
      this.tree = unflatten(this.journey);
    } catch (e) {
      this.tree = emptyTree();
      this.unsupported = e instanceof UnsupportedJourneyError ? e.message : 'The saved journey could not be read.';
    }
    this.past = [];
    this.future = [];
    this.initialJson = this.snapshot();
    this.dirty = false;
    this.refresh();
  }

  private change(fn: () => void, coalesce: boolean): void {
    const now = Date.now();
    if (!(coalesce && this.lastCoalesced && now - this.lastChangeAt < 800)) {
      this.past.push(this.snapshot());
      if (this.past.length > 60) this.past.shift();
    }
    this.future = [];
    fn();
    this.ctx.normalizeAll();
    this.lastChangeAt = now;
    this.lastCoalesced = coalesce;
    this.afterChange();
  }

  private restore(json: string): void {
    this.tree = JSON.parse(json) as JourneyTree;
    this.lastCoalesced = false;
    this.afterChange();
  }

  private afterChange(): void {
    this.dirty = this.snapshot() !== this.initialJson;
    this.refresh();
  }

  private refresh(): void {
    this.ctx.analysis.set(analyze(this.tree));
  }

  private snapshot(): string {
    return JSON.stringify(this.tree);
  }
}


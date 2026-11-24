import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { ConfirmDialogService } from '../../core/services/confirm-dialog.service';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable } from 'rxjs';
import { ContractApiService, ContractReview, WordingVersion } from '../../core/services/api/contract-api.service';
import { ToastService } from '../../core/services/toast.service';
import { LiveUpdatesService, onLiveChanges } from '../../core/services/live-updates.service';
import { CrmDatePipe } from '../../shared/pipes/crm-date.pipe';
import { AgreementReviewComponent, Done } from '../../shared/components/agreement-review/agreement-review.component';
import { NewComment, NewReply } from '../../shared/components/agreement-review/agreement-review.model';
import { ContractsSubnavComponent } from './components/contracts-subnav.component';
import { ContractStatusPillComponent } from './components/contract-status-pill.component';
import { DiffLine, lineDiff } from './line-diff';

type Tab = 'comments' | 'wording';

/**
 * Contracts > a contract > Review. The agreement as a page with the comment threads beside it: the customer's comments,
 * Econz's replies and internal notes. When the customer sent the contract back, it is answered here and either sent back
 * unchanged or reopened to change it. The Wording tab holds this contract's own version of the agreement text (changed
 * for this customer only), with its versions and a comparison.
 */
@Component({
  selector: 'crm-contract-review-page',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, CrmDatePipe, AgreementReviewComponent, ContractsSubnavComponent, ContractStatusPillComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../campaigns/ui/campaign-theme.css'],
  template: `
    <div class="page" *ngIf="review() as r; else loadingTpl">
      <ctr-subnav />
      <a class="back" [routerLink]="['/contracts', r.contractId]">← {{ r.contractNumber }}</a>

      <header class="head">
        <div>
          <div class="num">{{ r.contractNumber }} · Review with the customer</div>
          <h1 class="title">{{ r.title }}</h1>
          <div class="sub">
            <ctr-status-pill [status]="r.status" />
            <span class="cmp-chip" *ngIf="r.round > 0">Round {{ r.round }}</span>
            <span class="muted">{{ r.openThreads }} open comment{{ r.openThreads === 1 ? '' : 's' }}</span>
          </div>
        </div>
        <div class="actions">
          <button *ngIf="r.canSendBack" class="cmp-btn cmp-btn--primary" [disabled]="busy()" (click)="confirm.set('send')" id="btn-send-back">Send back unchanged</button>
          <button *ngIf="r.canRevise" class="cmp-btn" [disabled]="busy()" (click)="confirm.set('revise')" id="btn-revise">Reopen to change it</button>
          <a class="cmp-btn" [routerLink]="['/contracts', r.contractId]">Contract page</a>
        </div>
      </header>

      <div class="confirm cmp-card" *ngIf="confirm() === 'send'">
        <strong>Send it back to {{ r.customerName }} unchanged?</strong>
        <p class="muted">They get a new link to read your replies, and can sign or comment again. The agreement stays exactly as it is,
          already signed by Econz. Internal notes are never shown to them.</p>
        <p class="warn-line" *ngIf="unanswered() > 0">{{ unanswered() }} of the customer's comments {{ unanswered() === 1 ? 'has' : 'have' }} no reply from Econz yet.</p>
        <div class="row-actions">
          <button class="cmp-btn" (click)="confirm.set(null)">Back</button>
          <button class="cmp-btn cmp-btn--primary" [disabled]="busy()" (click)="sendBack(r)" id="btn-confirm-send-back">Send it back</button>
        </div>
      </div>
      <div class="confirm cmp-card" *ngIf="confirm() === 'revise'">
        <strong>Reopen the contract to change it?</strong>
        <p class="muted">It goes back to Draft. Change its details on the contract page, or its wording on the Wording tab here. Then it is approved
          and signed by Econz again before it goes back to the customer as a revised version. The comments stay.</p>
        <div class="row-actions">
          <button class="cmp-btn" (click)="confirm.set(null)">Back</button>
          <button class="cmp-btn cmp-btn--primary" [disabled]="busy()" (click)="revise(r)" id="btn-confirm-revise">Reopen it</button>
        </div>
      </div>

      <div class="banner cmp-card banner--review" *ngIf="r.status === 'CHANGES_REQUESTED'">
        <strong>The customer sent this back with comments.</strong> Reply to each one, resolve what is settled, and add internal notes for your team.
        Then send it back unchanged, or reopen it to make changes.
      </div>
      <div class="banner cmp-card" *ngIf="r.status === 'DRAFT' && r.round > 0">
        <strong>Being revised after the customer's comments.</strong> Change the details on the
        <a [routerLink]="['/contracts', r.contractId, 'edit']">contract form</a><ng-container *ngIf="r.canEditWording"> or the wording on the
        <button type="button" class="inline-link" (click)="tab.set('wording')">Wording tab</button></ng-container>, then submit it for approval from the contract page.
      </div>

      <nav class="tabs" role="tablist">
        <button type="button" role="tab" [class.on]="tab() === 'comments'" (click)="tab.set('comments')" id="rv-tab-comments">Comments <span class="count">{{ r.threads.length }}</span></button>
        <button type="button" role="tab" [class.on]="tab() === 'wording'" (click)="tab.set('wording')" id="rv-tab-wording">Wording for this contract
          <span class="count" *ngIf="r.ownWording">changed</span></button>
      </nav>

      <crm-agreement-review *ngIf="tab() === 'comments'"
        [parts]="r.parts" [threads]="r.threads" [signatures]="r.signatures ?? []" side="ECONZ" [zoom]="0.8" [offset]="300" [canComment]="r.canComment" [canResolve]="r.canComment"
        [allowInternal]="true" [busy]="busy()"
        (add)="addComment(r, $event)" (reply)="addReply(r, $event)" (resolve)="resolve(r, $event)" (remove)="remove(r, $event)" />

      <!-- ═══ this contract's own wording ═══ -->
      <section class="wording" *ngIf="tab() === 'wording'">
        <div class="cmp-card w-head">
          <div>
            <div class="w-title">{{ r.ownWording ? 'This contract has its own wording' : 'This contract uses its template\\'s wording' }}</div>
            <div class="muted small">Template: {{ r.templateName || 'the default' }}. Changes here apply to this contract only; the template stays as it is.</div>
            <div class="muted small" *ngIf="!r.canEditWording">{{ r.status === 'DRAFT' || r.status === 'REJECTED' ? 'Only RevOps can change a contract\\'s wording.' : 'The wording can be changed while the contract is a draft. Reopen it first.' }}</div>
          </div>
          <div class="w-actions">
            <button class="cmp-btn cmp-btn--sm" (click)="preview(r)" [disabled]="busy()" id="rv-wording-preview">Preview PDF</button>
            <button class="cmp-btn cmp-btn--sm" *ngIf="r.canEditWording && r.ownWording" (click)="resetWording(r)" [disabled]="busy()">Back to the template's wording</button>
          </div>
        </div>

        <div class="w-grid">
          <div class="cmp-card w-editor">
            <textarea class="editor" [(ngModel)]="text" [readOnly]="!r.canEditWording" spellcheck="false" aria-label="This contract's wording" id="rv-wording-text"></textarea>
            <div class="w-save" *ngIf="r.canEditWording">
              <input class="cmp-input" [(ngModel)]="note" maxlength="500" placeholder="What changed, e.g. Clause 4.2: 15 days to pay, as the customer asked" id="rv-wording-note" />
              <button class="cmp-btn" (click)="text = r.wordingText" [disabled]="busy() || !dirty()">Discard</button>
              <button class="cmp-btn cmp-btn--primary" (click)="saveWording(r)" [disabled]="busy() || !dirty() || !text.trim()" id="rv-wording-save">Save wording</button>
            </div>
          </div>

          <aside class="cmp-card w-versions">
            <h3 class="w-h">Versions</h3>
            <p class="muted small" *ngIf="!r.wordingVersions.length">None yet. The first save keeps the template's text as version 1, so changes can be compared.</p>
            <div class="v" *ngFor="let v of r.wordingVersions; let first = first" [class.on]="viewing()?.id === v.id" (click)="viewing.set(v)">
              <div class="v-top"><strong>Version {{ v.version }}</strong><span class="cmp-chip" *ngIf="first">Current</span></div>
              <div class="muted small">{{ v.createdAt | crmDate: 'datetime' }}{{ v.createdBy ? ' · ' + v.createdBy : '' }}</div>
              <div class="v-note" *ngIf="v.note">{{ v.note }}</div>
              <div class="v-note muted" *ngIf="v.backToTemplate">Back to the template's wording</div>
            </div>
          </aside>
        </div>

        <div class="cmp-card w-diff" *ngIf="viewing() as v">
          <div class="w-diff-head">
            <strong>Version {{ v.version }} compared with what is in the editor</strong>
            <span class="muted small">{{ diffSummary() }}</span>
            <button class="cmp-btn cmp-btn--sm" (click)="viewing.set(null)">Close</button>
          </div>
          <div class="diff">
            <div *ngFor="let l of diff()" class="dl" [attr.data-k]="l.kind"><span class="sign">{{ l.kind === 'added' ? '+' : l.kind === 'removed' ? '−' : ' ' }}</span><span>{{ l.text || ' ' }}</span></div>
          </div>
        </div>
      </section>
    </div>
    <ng-template #loadingTpl><div class="page"><ctr-subnav /><p class="muted pad">{{ failed() ? 'This contract could not be loaded.' : 'Loading…' }}</p></div></ng-template>
  `,
  styles: [`
    .page { padding: 0 0 28px; zoom: 0.8; }
    .back { display: inline-block; margin: 6px 0 4px; color: var(--c-brand-3); font-weight: 600; text-decoration: none; }
    .head { display: flex; justify-content: space-between; align-items: flex-end; gap: 16px; margin: 4px 0 12px; flex-wrap: wrap; }
    .num { font-size: 12.5px; font-weight: 700; color: var(--c-muted); letter-spacing: .02em; }
    .title { margin: 2px 0 6px; font-size: 22px; font-weight: 800; letter-spacing: -0.02em; color: var(--c-ink); }
    .sub { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .actions { display: flex; gap: 8px; flex-wrap: wrap; }
    .muted { color: var(--c-muted); } .small { font-size: 12.5px; } .pad { padding: 30px; }
    .confirm { padding: 14px 16px; margin-bottom: 12px; display: flex; flex-direction: column; gap: 6px; }
    .confirm p { margin: 0; }
    .warn-line { color: var(--c-warn); font-weight: 600; }
    .row-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 4px; }
    .banner { padding: 10px 14px; margin-bottom: 12px; font-size: 13px; line-height: 1.5; }
    .banner--review { background: var(--warning-bg); border-color: var(--warning-border); color: var(--danger); }
    .inline-link { border: 0; background: none; padding: 0; font: inherit; color: var(--c-brand-3); text-decoration: underline; cursor: pointer; }
    .tabs { display: flex; gap: 4px; margin: 4px 0 14px; border-bottom: 1px solid var(--c-line); }
    .tabs button { font: inherit; font-weight: 700; font-size: 13.5px; color: var(--c-muted); background: none; border: 0; border-bottom: 2px solid transparent;
      padding: 9px 14px; margin-bottom: -1px; cursor: pointer; display: inline-flex; gap: 6px; align-items: center; }
    .tabs button.on { color: var(--c-brand-3); border-bottom-color: var(--c-brand-3); }
    .count { font-size: 11px; padding: 0 7px; border-radius: 99px; background: var(--c-surface-2); color: var(--c-muted); }
    .wording { display: flex; flex-direction: column; gap: 12px; }
    .w-head { padding: 12px 16px; display: flex; justify-content: space-between; gap: 12px; align-items: flex-start; flex-wrap: wrap; }
    .w-title { font-weight: 800; color: var(--c-ink); margin-bottom: 2px; }
    .w-actions { display: flex; gap: 6px; flex-wrap: wrap; }
    .w-grid { display: grid; grid-template-columns: minmax(0, 1fr) 300px; gap: 12px; align-items: start; }
    .w-editor { padding: 0; overflow: hidden; }
    .editor { width: 100%; box-sizing: border-box; height: 640px; resize: vertical; border: 0; outline: none; padding: 16px 18px;
      font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 12.8px; line-height: 1.65; color: var(--c-ink); background: var(--c-surface); }
    .editor[readonly] { background: var(--c-surface-2); }
    .w-save { display: flex; gap: 8px; padding: 10px 12px; border-top: 1px solid var(--c-line-2); }
    .w-save .cmp-input { flex: 1; min-width: 0; }
    .w-versions { padding: 10px; max-height: 700px; overflow-y: auto; }
    .w-h { margin: 2px 4px 8px; font-size: 13.5px; color: var(--c-ink); }
    .v { padding: 8px 10px; border-radius: 10px; cursor: pointer; display: flex; flex-direction: column; gap: 2px; }
    .v:hover { background: var(--c-surface-2); } .v.on { background: var(--c-brand-soft); }
    .v-top { display: flex; gap: 6px; align-items: center; color: var(--c-ink); }
    .v-note { font-size: 12.5px; color: var(--c-ink-2); }
    .w-diff { padding: 12px 14px; }
    .w-diff-head { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; margin-bottom: 8px; color: var(--c-ink); }
    .w-diff-head .cmp-btn { margin-left: auto; }
    .diff { max-height: 520px; overflow: auto; font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 12.3px; line-height: 1.6;
      white-space: pre-wrap; word-break: break-word; background: var(--c-surface-2); border-radius: 10px; padding: 6px 0; color: var(--c-ink); }
    .dl { display: grid; grid-template-columns: 22px 1fr; padding: 0 10px; }
    .dl .sign { color: var(--c-muted); user-select: none; }
    .dl[data-k='added'] { background: color-mix(in srgb, var(--c-send) 16%, transparent); }
    .dl[data-k='removed'] { background: color-mix(in srgb, var(--c-danger) 14%, transparent); text-decoration: line-through; }
    @media (max-width: 1100px) { .w-grid { grid-template-columns: 1fr; } }
  `]
})
export class ContractReviewPageComponent implements OnInit {
  private readonly confirmDialog = inject(ConfirmDialogService);
  private api = inject(ContractApiService);
  private toast = inject(ToastService);
  private route = inject(ActivatedRoute);
  private destroyRef = inject(DestroyRef);
  private cdr = inject(ChangeDetectorRef);
  private live = inject(LiveUpdatesService);

  readonly review = signal<ContractReview | null>(null);
  readonly failed = signal(false);
  readonly busy = signal(false);
  readonly tab = signal<Tab>('comments');
  readonly confirm = signal<'send' | 'revise' | null>(null);
  readonly viewing = signal<WordingVersion | null>(null);
  private readonly textSig = signal('');

  note = '';
  private id = '';

  get text(): string { return this.textSig(); }
  set text(v: string) { this.textSig.set(v); }

  readonly dirty = computed(() => this.textSig() !== (this.review()?.wordingText ?? ''));

  /** Customer threads Econz has not answered yet (no Econz reply after the customer's last word). */
  readonly unanswered = computed(() => (this.review()?.threads ?? []).filter(t => {
    if (t.status === 'RESOLVED' || t.internal) return false;
    const last = [t, ...t.replies.filter(r => !r.internal)].pop()!;
    return last.side === 'CUSTOMER';
  }).length);

  readonly diff = computed<DiffLine[]>(() => {
    const v = this.viewing();
    if (!v) return [];
    const base = v.body ?? (this.review()?.wordingVersions.find(x => x.version === 1)?.body ?? '');
    return lineDiff(base, this.textSig());
  });

  readonly diffSummary = computed(() => {
    const d = this.diff();
    const added = d.filter(l => l.kind === 'added').length;
    const removed = d.filter(l => l.kind === 'removed').length;
    return added || removed ? `${added} line${added === 1 ? '' : 's'} added, ${removed} removed` : 'No differences';
  });

  constructor() {
    // The customer sent it back, a colleague replied or resolved: show it without a refresh
    onLiveChanges(this.live.watch(c => c.type === 'CONTRACT' && c.recordId === this.id), () => this.load(true));
  }

  ngOnInit(): void {
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(p => {
      this.id = p.get('id') ?? '';
      if (this.id) this.load(false);
    });
  }

  private load(quiet: boolean): void {
    this.api.review(this.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: res => {
        const r = res.data;
        const before = this.review();
        // keep what is being typed in the wording editor when someone else changes something
        if (!before || !this.dirty()) this.textSig.set(r.wordingText);
        this.review.set(r);
        this.cdr.markForCheck();
      },
      error: err => { if (!quiet) { this.failed.set(true); this.toast.error(err, 'Could not load the review'); } this.cdr.markForCheck(); }
    });
  }

  addComment(r: ContractReview, e: NewComment & { done: Done }): void {
    this.call(this.api.addComment(r.contractId, { anchorKey: e.key, anchorLabel: e.label, quote: e.quote, body: e.body, internal: e.internal }), e.done, 'Comment added');
  }

  addReply(r: ContractReview, e: NewReply & { done: Done }): void {
    this.call(this.api.replyComment(r.contractId, e.threadId, e.body, e.internal), e.done, 'Reply added');
  }

  resolve(r: ContractReview, e: { id: string; resolved: boolean; done: Done }): void {
    this.call(this.api.resolveComment(r.contractId, e.id, e.resolved), e.done, e.resolved ? 'Resolved' : 'Reopened');
  }

  remove(r: ContractReview, e: { id: string; done: Done }): void {
    this.call(this.api.deleteComment(r.contractId, e.id), e.done, 'Comment deleted');
  }

  sendBack(r: ContractReview): void {
    this.call(this.api.sendBack(r.contractId), ok => { if (ok) this.confirm.set(null); }, 'Sent back to the customer');
  }

  revise(r: ContractReview): void {
    this.call(this.api.reopen(r.contractId), ok => {
      if (ok) {
        this.confirm.set(null);
        this.toast.success('Reopened. Make the changes, then submit it for approval.');
      }
    }, null);
  }

  saveWording(r: ContractReview): void {
    this.call(this.api.saveWording(r.contractId, this.text, this.note.trim() || null), ok => { if (ok) { this.note = ''; this.viewing.set(null); } }, 'Wording saved');
  }

  async resetWording(r: ContractReview): Promise<void> {
    if (!(await this.confirmDialog.confirm({ title: 'Use the template wording', message: 'Go back to the template\'s wording? This contract\'s own wording stays in its versions.', confirmText: 'Go back', confirmTheme: 'warning', icon: 'warning' }))) return;
    this.call(this.api.resetWording(r.contractId), ok => { if (ok) { this.textSig.set(''); this.review.set({ ...r, wordingText: '' }); } }, 'Back to the template\'s wording');
  }

  preview(r: ContractReview): void {
    this.busy.set(true);
    this.api.previewWording(r.contractId, r.canEditWording ? this.text : null).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: blob => {
        this.busy.set(false);
        const url = URL.createObjectURL(blob);
        window.open(url, '_blank', 'noopener');
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
        this.cdr.markForCheck();
      },
      error: err => { this.busy.set(false); this.toast.error(err, 'Could not make the preview'); this.cdr.markForCheck(); }
    });
  }

  /** Runs a change, reloads the review, and tells the component whether it worked. */
  private call(obs: Observable<unknown>, done: Done, message: string | null): void {
    this.busy.set(true);
    obs.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.busy.set(false);
        if (message) this.toast.success(message);
        done(true);
        this.load(true);
      },
      error: err => {
        this.busy.set(false);
        this.toast.error(err, 'That did not work');
        done(false);
        this.cdr.markForCheck();
      }
    });
  }
}

import { Component, EventEmitter, Input, OnChanges, Output, SimpleChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  CampaignEmail,
  JourneyAction,
  JourneyCheck,
  JourneyDefinition,
  JourneyProgress,
  JourneyStep,
  JourneyStepType,
  JourneyTarget
} from '../../models/campaign.model';

type WaitUnit = 'minutes' | 'hours' | 'days';

/** A step as edited: the wait is split into a number and a unit. */
interface EditableStep {
  type: JourneyStepType;
  emailId: string | null;
  waitValue: number;
  waitUnit: WaitUnit;
  check: JourneyCheck;
  onMatch: JourneyTarget;
  onNoMatch: JourneyTarget;
}

const UNIT_MINUTES: Record<WaitUnit, number> = { minutes: 1, hours: 60, days: 1440 };

const CHECK_LABELS: Record<JourneyCheck, string> = {
  OPENED: 'opened the email',
  NOT_OPENED: 'did not open the email',
  CLICKED: 'clicked a link',
  NOT_CLICKED: 'did not click a link',
  REPLIED: 'replied',
  NOT_REPLIED: 'did not reply'
};

/**
 * Builds and shows a campaign's journey as a vertical flow. Steps run top to bottom; a condition looks at the last
 * email the contact was sent and can continue, end the journey, or jump forward to a later step.
 */
@Component({
  selector: 'crm-campaign-journey-editor',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="journey-toolbar">
      <label class="stop-reply">
        <input type="checkbox" [(ngModel)]="stopOnReply" [disabled]="!editable" (ngModelChange)="dirty = true" />
        End the journey for a contact when they reply
      </label>
      <div class="journey-actions" *ngIf="editable">
        <button class="btn btn-secondary btn-xs" (click)="add('SEND_EMAIL')">+ Send email</button>
        <button class="btn btn-secondary btn-xs" (click)="add('WAIT')">+ Wait</button>
        <button class="btn btn-secondary btn-xs" (click)="add('CONDITION')">+ Condition</button>
        <button class="btn btn-secondary btn-xs" (click)="add('END')">+ End</button>
        <button class="btn btn-primary btn-xs" [disabled]="!dirty || saving || steps.length === 0" (click)="submit()">
          {{ saving ? 'Saving…' : 'Save journey' }}
        </button>
      </div>
    </div>

    <div *ngIf="steps.length === 0" class="journey-empty">
      <p>No journey yet. Start with <strong>Send email</strong>, then add waits and conditions.</p>
      <p class="muted" *ngIf="!editable">The journey can only be built while the campaign is a draft.</p>
    </div>

    <div class="flow">
      <ng-container *ngFor="let s of steps; let i = index">
        <div class="step" [ngClass]="'step--' + s.type.toLowerCase()">
          <div class="step-head">
            <span class="step-num">{{ i + 1 }}</span>
            <span class="step-type">{{ typeLabel(s.type) }}</span>
            <span class="step-progress" *ngIf="progressFor(i) as p" [title]="p.entered + ' contacts reached this step; ' + p.here + ' are on it now'">
              {{ p.entered }} reached<ng-container *ngIf="p.here"> · {{ p.here }} here</ng-container>
            </span>
            <span class="step-tools" *ngIf="editable">
              <button class="icon-btn" (click)="move(i, -1)" [disabled]="i === 0" title="Move up">↑</button>
              <button class="icon-btn" (click)="move(i, 1)" [disabled]="i === steps.length - 1" title="Move down">↓</button>
              <button class="icon-btn icon-btn--del" (click)="remove(i)" title="Remove step">✕</button>
            </span>
          </div>

          <div class="step-body" [ngSwitch]="s.type">
            <ng-container *ngSwitchCase="'SEND_EMAIL'">
              <ng-container *ngIf="editable; else sendRead">
                <select class="input" [(ngModel)]="s.emailId" (ngModelChange)="dirty = true">
                  <option [ngValue]="null">Choose an email…</option>
                  <option *ngFor="let e of emails" [ngValue]="e.id" [disabled]="usedElsewhere(e.id, i)">{{ e.name }} — {{ e.subject }}</option>
                </select>
              </ng-container>
              <ng-template #sendRead>Send <strong>{{ emailName(s.emailId) }}</strong></ng-template>
            </ng-container>

            <ng-container *ngSwitchCase="'WAIT'">
              <ng-container *ngIf="editable; else waitRead">
                Wait
                <input class="input num" type="number" min="1" [(ngModel)]="s.waitValue" (ngModelChange)="dirty = true" />
                <select class="input unit" [(ngModel)]="s.waitUnit" (ngModelChange)="dirty = true">
                  <option value="minutes">minutes</option>
                  <option value="hours">hours</option>
                  <option value="days">days</option>
                </select>
              </ng-container>
              <ng-template #waitRead>Wait <strong>{{ waitText(s) }}</strong></ng-template>
            </ng-container>

            <ng-container *ngSwitchCase="'CONDITION'">
              <div class="cond-line">
                Did the contact
                <select *ngIf="editable" class="input" [(ngModel)]="s.check" (ngModelChange)="dirty = true">
                  <option *ngFor="let c of checks" [ngValue]="c">{{ checkLabels[c] }}</option>
                </select>
                <strong *ngIf="!editable">{{ checkLabels[s.check] }}</strong>
                <span class="muted"> (last email sent)</span>?
              </div>
              <div class="short-wait" *ngIf="shortWaitBefore(i)">
                The wait before this check is under an hour. Mail can still be in transit or unread, so people may be treated as "not opened".
              </div>
              <div class="branch branch--yes">
                <span class="branch-label">Yes</span>
                <ng-container *ngIf="editable; else yesRead">
                  <select class="input" [(ngModel)]="s.onMatch.action" (ngModelChange)="targetChanged(s.onMatch, i)">
                    <option value="CONTINUE">continue to the next step</option>
                    <option value="END">end the journey</option>
                    <option value="GOTO" [disabled]="i >= steps.length - 1">go to step…</option>
                  </select>
                  <select *ngIf="s.onMatch.action === 'GOTO'" class="input num" [(ngModel)]="s.onMatch.step" (ngModelChange)="dirty = true">
                    <option *ngFor="let n of laterSteps(i)" [ngValue]="n">{{ n + 1 }}</option>
                  </select>
                </ng-container>
                <ng-template #yesRead>{{ targetText(s.onMatch) }}</ng-template>
              </div>
              <div class="branch branch--no">
                <span class="branch-label">No</span>
                <ng-container *ngIf="editable; else noRead">
                  <select class="input" [(ngModel)]="s.onNoMatch.action" (ngModelChange)="targetChanged(s.onNoMatch, i)">
                    <option value="CONTINUE">continue to the next step</option>
                    <option value="END">end the journey</option>
                    <option value="GOTO" [disabled]="i >= steps.length - 1">go to step…</option>
                  </select>
                  <select *ngIf="s.onNoMatch.action === 'GOTO'" class="input num" [(ngModel)]="s.onNoMatch.step" (ngModelChange)="dirty = true">
                    <option *ngFor="let n of laterSteps(i)" [ngValue]="n">{{ n + 1 }}</option>
                  </select>
                </ng-container>
                <ng-template #noRead>{{ targetText(s.onNoMatch) }}</ng-template>
              </div>
            </ng-container>

            <ng-container *ngSwitchCase="'END'">The journey ends for the contact.</ng-container>
          </div>
        </div>
        <div class="connector" *ngIf="i < steps.length - 1" aria-hidden="true">↓</div>
      </ng-container>
    </div>

    <p class="muted hint" *ngIf="editable && steps.length">
      A branch can only jump forward, so every journey finishes. Waiting before a condition (for example 3 days) gives the contact time to respond.
    </p>
  `,
  styles: [`
    :host { display: block; }
    .journey-toolbar { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; margin-bottom: 10px; }
    .stop-reply { font-size: 11px; display: flex; align-items: center; gap: 6px; }
    .journey-actions { display: flex; gap: 4px; flex-wrap: wrap; }
    .journey-empty { background: #fff; border: 1px dashed var(--border, #cbd5e1); border-radius: 6px; padding: 18px; font-size: 11.5px; }
    .flow { display: flex; flex-direction: column; align-items: stretch; max-width: 680px; }
    .step { background: #fff; border: 1px solid var(--border, #e2e8f0); border-left: 3px solid #94a3b8; border-radius: 6px; padding: 8px 12px; }
    .step--send_email { border-left-color: #1e593a; }
    .step--wait { border-left-color: #d97706; }
    .step--condition { border-left-color: #2563eb; }
    .step--end { border-left-color: #64748b; }
    .step-head { display: flex; align-items: center; gap: 8px; margin-bottom: 6px; }
    .step-num { width: 18px; height: 18px; border-radius: 50%; background: #f1f5f9; font-size: 10px; font-weight: 700; display: inline-flex; align-items: center; justify-content: center; }
    .step-type { font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: .04em; color: var(--text-muted, #64748b); }
    .step-progress { font-size: 9.5px; background: #f0fdf4; color: #15803d; border-radius: 8px; padding: 1px 7px; }
    .step-tools { margin-left: auto; display: flex; gap: 2px; }
    .icon-btn { background: none; border: 1px solid transparent; border-radius: 3px; cursor: pointer; font-size: 11px; padding: 1px 6px; color: #475569; }
    .icon-btn:hover:not(:disabled) { background: #f1f5f9; }
    .icon-btn:disabled { opacity: .3; cursor: default; }
    .icon-btn--del:hover:not(:disabled) { color: #dc2626; }
    .step-body { font-size: 11.5px; display: flex; flex-direction: column; gap: 6px; }
    .step-body .input { font-size: 11px; padding: 3px 6px; max-width: 100%; }
    .step-body .num { width: 64px; }
    .step-body .unit { width: 90px; }
    .cond-line { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
    .branch { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; padding-left: 14px; }
    .branch-label { font-size: 9.5px; font-weight: 700; border-radius: 8px; padding: 1px 8px; }
    .branch--yes .branch-label { background: #f0fdf4; color: #15803d; }
    .branch--no .branch-label { background: #fef2f2; color: #b91c1c; }
    .short-wait { font-size: 10px; background: #fffbeb; color: #b45309; border-radius: 4px; padding: 4px 8px; }
    .connector { text-align: center; color: #94a3b8; font-size: 14px; line-height: 18px; }
    .muted { color: var(--text-muted, #94a3b8); font-size: 10px; }
    .hint { margin-top: 10px; }
  `]
})
export class CampaignJourneyEditorComponent implements OnChanges {
  @Input() journey: JourneyDefinition | null = null;
  @Input() emails: CampaignEmail[] = [];
  @Input() editable = false;
  @Input() saving = false;
  @Input() progress: JourneyProgress | null = null;

  @Output() save = new EventEmitter<JourneyDefinition>();

  steps: EditableStep[] = [];
  stopOnReply = true;
  dirty = false;

  readonly checks = Object.keys(CHECK_LABELS) as JourneyCheck[];
  readonly checkLabels = CHECK_LABELS;

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['journey']) {
      this.steps = (this.journey?.steps ?? []).map(s => this.toEditable(s));
      this.stopOnReply = this.journey?.stopOnReply ?? true;
      this.dirty = false;
    }
  }

  typeLabel(type: JourneyStepType): string {
    return { SEND_EMAIL: 'Send email', WAIT: 'Wait', CONDITION: 'Condition', END: 'End' }[type];
  }

  progressFor(index: number) {
    return this.progress?.steps.find(p => p.index === index) ?? null;
  }

  emailName(id: string | null): string {
    return this.emails.find(e => e.id === id)?.name ?? 'an email';
  }

  usedElsewhere(emailId: string, index: number): boolean {
    return this.steps.some((s, i) => i !== index && s.type === 'SEND_EMAIL' && s.emailId === emailId);
  }

  /** True when a condition on opens, clicks or replies follows a wait of under an hour since the last email. */
  shortWaitBefore(index: number): boolean {
    const wait = this.waitMinutesBefore(index);
    return wait !== null && wait < 60 && this.steps[index].check !== undefined;
  }

  private waitMinutesBefore(index: number): number | null {
    let total: number | null = null;
    for (let i = index - 1; i >= 0; i--) {
      const s = this.steps[i];
      if (s.type === 'SEND_EMAIL') break;
      if (s.type === 'WAIT') total = (total ?? 0) + (Number(s.waitValue) || 0) * UNIT_MINUTES[s.waitUnit];
    }
    return total;
  }

  laterSteps(index: number): number[] {
    return this.steps.map((_, i) => i).filter(i => i > index);
  }

  waitText(s: EditableStep): string {
    return `${s.waitValue} ${s.waitValue === 1 ? s.waitUnit.slice(0, -1) : s.waitUnit}`;
  }

  targetText(t: JourneyTarget): string {
    if (t.action === 'END') return 'end the journey';
    if (t.action === 'GOTO' && t.step !== null) return `go to step ${t.step + 1}`;
    return 'continue to the next step';
  }

  targetChanged(target: JourneyTarget, index: number): void {
    target.step = target.action === 'GOTO' ? (this.laterSteps(index)[0] ?? null) : null;
    this.dirty = true;
  }

  add(type: JourneyStepType): void {
    this.steps = [...this.steps, {
      type,
      emailId: null,
      waitValue: 3,
      waitUnit: 'days',
      check: 'NOT_OPENED',
      onMatch: { action: 'CONTINUE', step: null },
      onNoMatch: { action: 'END', step: null }
    }];
    this.dirty = true;
  }

  remove(index: number): void {
    this.steps = this.steps.filter((_, i) => i !== index);
    this.fixTargets();
    this.dirty = true;
  }

  move(index: number, by: number): void {
    const to = index + by;
    if (to < 0 || to >= this.steps.length) return;
    const next = [...this.steps];
    [next[index], next[to]] = [next[to], next[index]];
    this.steps = next;
    this.fixTargets();
    this.dirty = true;
  }

  /** Steps move around, so a jump that no longer points forward falls back to "continue". */
  private fixTargets(): void {
    this.steps.forEach((s, i) => {
      for (const t of [s.onMatch, s.onNoMatch]) {
        if (t.action === 'GOTO' && (t.step === null || t.step <= i || t.step >= this.steps.length)) {
          t.action = 'CONTINUE';
          t.step = null;
        }
      }
    });
  }

  submit(): void {
    this.save.emit({
      stopOnReply: this.stopOnReply,
      steps: this.steps.map(s => this.toStep(s))
    });
  }

  private toStep(s: EditableStep): JourneyStep {
    switch (s.type) {
      case 'SEND_EMAIL':
        return { type: s.type, emailId: s.emailId };
      case 'WAIT':
        return { type: s.type, waitMinutes: Math.round((Number(s.waitValue) || 0) * UNIT_MINUTES[s.waitUnit]) };
      case 'CONDITION':
        return { type: s.type, check: s.check, onMatch: { ...s.onMatch }, onNoMatch: { ...s.onNoMatch } };
      default:
        return { type: s.type };
    }
  }

  private toEditable(s: JourneyStep): EditableStep {
    const minutes = s.waitMinutes ?? 0;
    const unit: WaitUnit = minutes > 0 && minutes % 1440 === 0 ? 'days' : minutes > 0 && minutes % 60 === 0 ? 'hours' : 'minutes';
    const action = (t: JourneyTarget | null | undefined, fallback: JourneyAction): JourneyTarget =>
      t ? { action: t.action, step: t.step ?? null } : { action: fallback, step: null };
    return {
      type: s.type,
      emailId: s.emailId ?? null,
      waitValue: minutes > 0 ? minutes / UNIT_MINUTES[unit] : 3,
      waitUnit: minutes > 0 ? unit : 'days',
      check: s.check ?? 'NOT_OPENED',
      onMatch: action(s.onMatch, 'CONTINUE'),
      onNoMatch: action(s.onNoMatch, 'CONTINUE')
    };
  }
}

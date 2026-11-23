import { Component, Input, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { JourneyCheck } from '../models/campaign.model';
import { JourneyContext } from './journey-context';
import { Issue, TreeNode, WaitUnit, waitMinutes } from './journey-tree';

export const CHECK_LABELS: Record<JourneyCheck, string> = {
  OPENED: 'open the email',
  NOT_OPENED: 'not open the email',
  CLICKED: 'click a link',
  NOT_CLICKED: 'not click a link',
  REPLIED: 'reply',
  NOT_REPLIED: 'not reply'
};

const TYPE_LABELS: Record<TreeNode['type'], string> = {
  SEND_EMAIL: 'Send email',
  WAIT: 'Wait',
  CONDITION: 'Condition'
};

/** One step of the journey as a card: header to drag by, the step's settings, problems, and live progress. */
@Component({
  selector: 'crm-journey-card',
  standalone: true,
  imports: [CommonModule, FormsModule],
  styleUrls: ['../ui/campaign-theme.css'],
  template: `
    <div class="card" [attr.data-type]="node.type" [class.card--error]="hasError()" [class.card--readonly]="!ctx.editable()"
         [class.card--source]="isSource()">
      <div class="head" [attr.draggable]="ctx.editable() && !isLocked() ? 'true' : null" (dragstart)="onDragStart($event)" (dragend)="onDragEnd()"
           [title]="isLocked() ? 'People have reached this step, so it stays as it is' : (ctx.editable() ? 'Drag to move this step' : '')">
        <svg *ngIf="ctx.editable() && !isLocked()" class="grip" width="10" height="14" viewBox="0 0 10 14" fill="currentColor" aria-hidden="true">
          <circle cx="2" cy="2" r="1.2"/><circle cx="8" cy="2" r="1.2"/><circle cx="2" cy="7" r="1.2"/>
          <circle cx="8" cy="7" r="1.2"/><circle cx="2" cy="12" r="1.2"/><circle cx="8" cy="12" r="1.2"/>
        </svg>
        <span class="ico" aria-hidden="true" [ngSwitch]="node.type">
          <svg *ngSwitchCase="'SEND_EMAIL'" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>
          <svg *ngSwitchCase="'WAIT'" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>
          <svg *ngSwitchCase="'CONDITION'" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3v6a4 4 0 0 0 4 4h4a4 4 0 0 1 4 4v4"/><path d="m15 20 3 3 3-3"/><circle cx="6" cy="3" r="1.5"/></svg>
        </span>
        <span class="type">{{ label }}</span>
        <span class="spacer"></span>
        <span class="lock" *ngIf="isLocked()" title="People have reached this step, so it stays as it is">
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>
          Reached
        </span>
        <span class="reach" *ngIf="reach() as r" [title]="r.entered + ' contacts reached this step; ' + r.here + ' are on it now'">
          <b>{{ r.entered }}</b> reached<ng-container *ngIf="r.here"> · <i class="live"></i>{{ r.here }} here</ng-container>
        </span>
        <button *ngIf="ctx.editable() && !isLocked()" type="button" class="x" (click)="ctx.remove(node)" title="Remove this step" aria-label="Remove step">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
        </button>
      </div>

      <div class="body" [ngSwitch]="node.type">
        <ng-container *ngSwitchCase="'SEND_EMAIL'">
          <ng-container *ngIf="ctx.editable() && !isLocked(); else sendRead">
            <select class="cmp-select field" [ngModel]="node.emailId" (ngModelChange)="ctx.update(setEmail($event))" aria-label="Email to send">
              <option [ngValue]="null">Choose an email…</option>
              <option *ngFor="let e of ctx.emails()" [ngValue]="e.id" [disabled]="ctx.isUsedElsewhere(e.id, node.id)">
                {{ e.name }}{{ ctx.isUsedElsewhere(e.id, node.id) ? ' (used)' : '' }}
              </option>
            </select>
            <p class="hint" *ngIf="ctx.emails().length === 0">No emails yet. Create them in the Emails tab first.</p>
          </ng-container>
          <ng-template #sendRead><strong class="value">{{ email()?.name || 'An email' }}</strong></ng-template>
          <p class="sub" *ngIf="email() as e">{{ e.subject }}</p>
        </ng-container>

        <ng-container *ngSwitchCase="'WAIT'">
          <div class="row" *ngIf="ctx.editable() && !isLocked(); else waitRead">
            <input class="cmp-input num" type="number" min="1" [ngModel]="node.waitValue" (ngModelChange)="ctx.update(setWaitValue($event))" aria-label="Wait amount" />
            <select class="cmp-select unit" [ngModel]="node.waitUnit" (ngModelChange)="ctx.update(setWaitUnit($event))" aria-label="Wait unit">
              <option value="minutes">minutes</option>
              <option value="hours">hours</option>
              <option value="days">days</option>
            </select>
          </div>
          <ng-template #waitRead><span class="value">Wait <strong>{{ waitText }}</strong></span></ng-template>
        </ng-container>

        <ng-container *ngSwitchCase="'CONDITION'">
          <span class="lead">Did the contact…</span>
          <select *ngIf="ctx.editable() && !isLocked(); else condRead" class="cmp-select field" [ngModel]="node.check" (ngModelChange)="ctx.update(setCheck($event))" aria-label="What to check">
            <option *ngFor="let c of checks" [ngValue]="c">{{ labels[c] }}</option>
          </select>
          <ng-template #condRead><strong class="value">{{ labels[node.check] }}?</strong></ng-template>
          <p class="sub">about the last email they were sent</p>
        </ng-container>
      </div>

      <ul class="issues" *ngIf="issues().length">
        <li *ngFor="let i of issues()" [class.issue--warn]="i.level === 'warn'">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/></svg>
          {{ i.message }}
        </li>
      </ul>
    </div>
  `,
  styles: [`
    :host { display: block; }
    .card {
      --accent: var(--c-send); --accent-soft: var(--c-send-soft);
      width: 296px; text-align: left; background: var(--c-surface); border: 1px solid var(--c-line);
      border-radius: 14px; box-shadow: var(--c-shadow); overflow: hidden;
      animation: cmpPop 0.35s var(--c-spring) both;
      transition: box-shadow 0.25s var(--c-ease), border-color 0.25s var(--c-ease), transform 0.25s var(--c-ease), opacity 0.2s;
    }
    .card[data-type='WAIT'] { --accent: var(--c-wait); --accent-soft: var(--c-wait-soft); }
    .card[data-type='CONDITION'] { --accent: var(--c-cond); --accent-soft: var(--c-cond-soft); }
    .card:hover { box-shadow: var(--c-shadow-hover); border-color: color-mix(in srgb, var(--accent) 35%, var(--c-line)); }
    .card--error { border-color: var(--danger); box-shadow: 0 0 0 3px rgba(220, 38, 38, 0.08), var(--c-shadow); }
    .card--source { opacity: 0.4; transform: scale(0.98); }

    .head {
      display: flex; align-items: center; gap: 8px; padding: 9px 10px 9px 12px; background: var(--accent-soft); color: var(--accent);
      border-bottom: 1px solid color-mix(in srgb, var(--accent) 14%, transparent);
    }
    .head[draggable='true'] { cursor: grab; }
    .head[draggable='true']:active { cursor: grabbing; }
    .grip { opacity: 0.45; flex-shrink: 0; }
    .head:hover .grip { opacity: 0.9; }
    .ico {
      width: 26px; height: 26px; border-radius: 8px; display: inline-flex; align-items: center; justify-content: center;
      background: var(--bg-surface); box-shadow: 0 1px 2px rgba(10, 14, 35, 0.12); flex-shrink: 0;
    }
    .type { font-size: 11px; font-weight: 800; letter-spacing: 0.07em; text-transform: uppercase; }
    .spacer { flex: 1; }
    .lock { display: inline-flex; align-items: center; gap: 4px; font-size: 10.5px; font-weight: 700; padding: 2px 7px; border-radius: 999px; background: color-mix(in srgb, var(--text-muted) 14%, transparent); color: var(--c-ink-2); }
    .reach {
      font-size: 11px; font-weight: 600; color: var(--accent); background: var(--bg-surface); border-radius: 999px; padding: 2px 8px;
      white-space: nowrap; box-shadow: 0 1px 2px rgba(10, 14, 35, 0.1);
    }
    .reach b { font-weight: 800; }
    .live { display: inline-block; width: 6px; height: 6px; border-radius: 50%; background: var(--c-send); margin-right: 3px; vertical-align: 1px; animation: cmpPulse 1.8s ease-out infinite; }
    .x {
      display: inline-flex; align-items: center; justify-content: center; width: 24px; height: 24px; border: 0; border-radius: 7px;
      background: transparent; color: inherit; cursor: pointer; opacity: 0; transition: opacity 0.15s, background 0.15s, color 0.15s;
    }
    .card:hover .x, .x:focus-visible { opacity: 0.8; }
    .x:hover { opacity: 1; background: var(--bg-surface); color: var(--c-danger); }

    .body { padding: 12px 14px 13px; display: flex; flex-direction: column; gap: 6px; }
    .field { width: 100%; }
    .row { display: flex; align-items: center; gap: 8px; }
    .num { width: 76px; }
    .unit { flex: 1; }
    .lead { font-size: 12px; color: var(--c-muted); }
    .value { font-size: 13.5px; color: var(--c-ink); }
    .sub { margin: 0; font-size: 12px; color: var(--c-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .hint { margin: 0; font-size: 11.5px; color: var(--c-muted); }

    .issues { list-style: none; margin: 0; padding: 0 12px 11px; display: flex; flex-direction: column; gap: 5px; }
    .issues li {
      display: flex; gap: 6px; align-items: flex-start; font-size: 11.5px; line-height: 1.35; padding: 6px 8px; border-radius: 8px;
      color: var(--c-danger); background: var(--c-danger-soft);
    }
    .issues li svg { flex-shrink: 0; margin-top: 1px; }
    .issues li.issue--warn { color: var(--c-warn); background: var(--c-warn-soft); }
  `]
})
export class JourneyCardComponent {
  readonly ctx = inject(JourneyContext);

  @Input({ required: true }) node!: TreeNode;

  readonly checks = Object.keys(CHECK_LABELS) as JourneyCheck[];
  readonly labels = CHECK_LABELS;

  get label(): string {
    return TYPE_LABELS[this.node.type];
  }

  get waitText(): string {
    const n = this.node;
    return `${n.waitValue} ${n.waitValue === 1 ? n.waitUnit.slice(0, -1) : n.waitUnit}`;
  }

  email() {
    return this.ctx.emails().find(e => e.id === this.node.emailId) ?? null;
  }

  issues(): Issue[] {
    return this.ctx.analysis().byNode.get(this.node.id) ?? [];
  }

  hasError(): boolean {
    return this.issues().some(i => i.level === 'error');
  }

  /** Someone has reached this step in a running campaign. */
  isLocked(): boolean {
    return this.node.index !== null && this.ctx.locked().has(this.node.index);
  }

  isSource(): boolean {
    const d = this.ctx.drag();
    return !!d && d.kind === 'move' && d.id === this.node.id;
  }

  /** Contacts that reached this step and how many are on it now (only for a saved step). */
  reach() {
    const idx = this.node.index;
    const p = this.ctx.progress();
    if (idx === null || !p || this.ctx.editable()) return null;
    return p.steps.find(s => s.index === idx) ?? null;
  }

  setEmail(v: string | null) { return () => { this.node.emailId = v; }; }
  setWaitValue(v: number) { return () => { this.node.waitValue = v; }; }
  setWaitUnit(v: WaitUnit) { return () => { this.node.waitUnit = v; }; }
  setCheck(v: JourneyCheck) { return () => { this.node.check = v; }; }

  onDragStart(event: DragEvent): void {
    if (!this.ctx.editable() || this.isLocked()) return;
    event.stopPropagation();
    event.dataTransfer?.setData('text/plain', 'journey-step');
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
    const card = (event.currentTarget as HTMLElement).closest('.card');
    if (card && event.dataTransfer) event.dataTransfer.setDragImage(card, 24, 20);
    // Set after the browser has taken the drag image, so the card is not dimmed in it.
    setTimeout(() => this.ctx.drag.set({ kind: 'move', id: this.node.id }));
  }

  onDragEnd(): void {
    this.ctx.drag.set(null);
  }

  get minutes(): number {
    return waitMinutes(this.node);
  }
}
